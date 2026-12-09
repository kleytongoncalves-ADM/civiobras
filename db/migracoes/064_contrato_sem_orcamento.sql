-- 064: contrato registrado como ele é.
--
-- Até aqui todo contrato nascia de um orçamento aprovado da obra. Agora o contrato também pode ser
-- cadastrado já existente (origem 'cadastro'): com ou sem obra, com ou sem orçamento, e a planilha
-- é opcional. Sem planilha, o contrato é acompanhado por etapas ou pelo valor global.
-- Uma obra pode ter vários contratos (obra, projeto, fornecimento, serviço); cada um soma uma vez.

alter table contrato alter column obra_id drop not null;
alter table contrato alter column orcamento_id drop not null;

alter table contrato add column if not exists tipo text not null default 'obra'
  check (tipo in ('obra', 'projeto', 'fornecimento', 'servico', 'outro'));
alter table contrato add column if not exists acompanhamento text not null default 'itens'
  check (acompanhamento in ('itens', 'etapas', 'global'));
alter table contrato add column if not exists gestor_nome text;
alter table contrato add column if not exists fiscal_nome text;
alter table contrato add column if not exists observacao text;

alter table contrato drop constraint if exists contrato_origem_check;
alter table contrato add constraint contrato_origem_check
  check (origem in ('orcamento', 'selecao', 'direta', 'externo', 'cadastro'));
alter table contrato drop constraint if exists contrato_origem_com_proposta;
alter table contrato add constraint contrato_origem_com_proposta
  check ((origem in ('orcamento', 'cadastro')) = (contratacao_id is null) and (contratacao_id is null) = (proposta_id is null));
-- Só o contrato cadastrado dispensa o orçamento.
alter table contrato drop constraint if exists contrato_orcamento_ou_cadastro;
alter table contrato add constraint contrato_orcamento_ou_cadastro check (orcamento_id is not null or origem = 'cadastro');

-- Orçamento, quando houver, é da mesma obra. Só o contrato que nasce do orçamento exige que ele esteja aprovado.
create or replace function validar_contrato() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare o orcamento%rowtype;
begin
  if new.orcamento_id is not null then
    select * into o from orcamento where id = new.orcamento_id;
    if new.origem = 'cadastro' then
      if o.obra_id is not null and new.obra_id is not null and o.obra_id <> new.obra_id then
        raise exception 'O orçamento não é desta obra.' using errcode = 'P0001';
      end if;
    else
      if o.obra_id is distinct from new.obra_id then
        raise exception 'O orçamento não é desta obra.' using errcode = 'P0001';
      end if;
      if tg_op = 'INSERT' and o.situacao <> 'aprovado' then
        raise exception 'O contrato precisa de um orçamento aprovado.' using errcode = 'P0001';
      end if;
    end if;
  end if;
  if new.situacao = 'vigente' and (tg_op = 'INSERT' or old.situacao = 'rascunho') then
    if new.data_assinatura is null or new.vigencia_fim is null or (new.prazo_execucao_dias is null and new.origem <> 'cadastro') then
      raise exception 'Para assinar, informe data de assinatura, prazo de execução e fim da vigência.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from item_servico where contrato_id = new.id) then
      raise exception 'A planilha contratual está vazia.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

-- Assinado, o contrato ainda pode ser ligado a uma obra (uma vez) e ter os nomes de gestor e fiscal atualizados.
create or replace function proteger_contrato() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare livres text[] := array['situacao', 'gestor_id', 'fiscal_id', 'gestor_nome', 'fiscal_nome', 'observacao', 'alterado_por', 'alterado_em'];
begin
  if old.situacao = 'rascunho' then
    if new.situacao not in ('rascunho', 'vigente') then
      raise exception 'Contrato em elaboração só pode ser assinado.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if old.obra_id is not null and new.obra_id is distinct from old.obra_id then
    raise exception 'O contrato já está ligado a uma obra.' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - livres - 'obra_id') is distinct from (to_jsonb(old) - livres - 'obra_id') then
    raise exception 'Contrato assinado não pode ser alterado. A mudança é feita por aditivo ou apostilamento.' using errcode = 'P0001';
  end if;
  if new.situacao is distinct from old.situacao and not (old.situacao = 'vigente' and new.situacao in ('encerrado', 'rescindido')) then
    raise exception 'Mudança de situação do contrato não permitida.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Contrato sem obra não tem linha do tempo de obra: os eventos ligados a ele são ignorados ali.
-- (A auditoria continua gravando tudo.)
create or replace function evento_sem_obra_ignorado() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.obra_id is null then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists obra_evento_sem_obra on obra_evento;
create trigger obra_evento_sem_obra before insert on obra_evento for each row execute function evento_sem_obra_ignorado();

-- Ao ligar o contrato a uma obra, a linha do tempo da obra registra.
create or replace function evento_contrato() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare rotulo_c text := case when new.regime = 'direta' then 'Execução direta ' else 'Contrato ' end || new.numero;
begin
  if tg_op = 'INSERT' then
    -- O contrato já existente nasce e vira vigente na mesma transação: o evento sai uma vez, na passagem a vigente.
    if new.origem <> 'cadastro' then
      insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
      values (new.orgao_id, new.obra_id, 'contrato', rotulo_c || ' cadastrado.', ctx_usuario(), 'contrato', new.id);
    end if;
  elsif new.origem = 'cadastro' and new.situacao = 'vigente' and old.situacao = 'rascunho' then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'contrato',
            rotulo_c || ' registrado, assinado em ' || to_char(new.data_assinatura, 'DD/MM/YYYY') || '.', ctx_usuario(), 'contrato', new.id);
  elsif new.obra_id is not null and old.obra_id is null then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'contrato', rotulo_c || ' ligado a esta obra.', ctx_usuario(), 'contrato', new.id);
  elsif new.situacao is distinct from old.situacao then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'contrato',
            rotulo_c || ' ' || case new.situacao when 'vigente' then 'assinado' when 'encerrado' then 'encerrado'
              when 'rescindido' then 'rescindido' else 'alterado' end || '.', ctx_usuario(), 'contrato', new.id);
  end if;
  return new;
end $$;

-- Encerramento: o recebimento definitivo só é exigido do contrato de obra ligado a uma obra.
create or replace function validar_encerramento_contrato() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare k contrato%rowtype;
begin
  select * into k from contrato where id = new.contrato_id for update;
  if k.situacao is distinct from 'vigente' then
    raise exception 'Só contrato vigente pode ser encerrado.' using errcode = 'P0001';
  end if;
  if new.data < k.data_assinatura then
    raise exception 'O encerramento não pode ser anterior à assinatura do contrato.' using errcode = 'P0001';
  end if;
  if new.data > hoje_local() then
    raise exception 'A data do encerramento não pode ser futura.' using errcode = 'P0001';
  end if;
  if k.obra_id is not null and k.tipo = 'obra'
     and (select o.situacao from obra o where o.id = k.obra_id) is distinct from 'recebida_definitivamente' then
    raise exception 'O contrato só é encerrado depois do recebimento definitivo da obra.' using errcode = 'P0001';
  end if;
  if exists (select 1 from medicao m where m.contrato_id = k.id and m.situacao in ('rascunho', 'atestada')) then
    raise exception 'Há medição em andamento neste contrato. Aprove ou cancele antes de encerrar.' using errcode = 'P0001';
  end if;
  if k.regime <> 'direta' then
    if exists (select 1 from medicao m where m.contrato_id = k.id and m.situacao = 'aprovada'
                 and m.valor_liquido > coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0) + 0.004) then
      raise exception 'Há medição aprovada com saldo a pagar. Registre o pagamento antes de encerrar.' using errcode = 'P0001';
    end if;
    if exists (select 1 from retencao r join medicao m on m.id = r.medicao_id
                where m.contrato_id = k.id and m.situacao = 'aprovada' and r.tipo <> 'caucao'
                  and not exists (select 1 from recolhimento x where x.retencao_id = r.id)) then
      raise exception 'Há tributo retido sem recolhimento registrado. Registre o recolhimento antes de encerrar.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create index if not exists contrato_por_tipo on contrato (orgao_id, tipo);

-- Um orçamento continua com um contrato por proposta; o contrato registrado pode citar o mesmo orçamento de outro.
drop index if exists contrato_um_por_orcamento;
create unique index contrato_um_por_orcamento on contrato (orcamento_id, coalesce(proposta_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where situacao in ('rascunho', 'vigente') and origem <> 'cadastro';
