-- 026: início da execução com base conferida e aditivo com data de eficácia.
--
-- 1. A obra só passa para "Em execução" com o que sustenta a execução:
--    orçamento aprovado; e, quando há contratada, contrato vigente com cronograma em linha de base.
-- 2. O aditivo pode ter uma data a partir da qual passa a valer. Sem ela, vale desde a assinatura, como sempre.
--    Com ela, o acréscimo só libera medição cujo período termina a partir desse dia.

-- ---------------------------------------------------------------------------
-- 1. Mudança de situação da obra
create or replace function mudar_situacao_obra(p_obra uuid, p_para situacao_obra, p_documento text, p_justificativa text default null)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  o obra%rowtype;
begin
  select * into o from obra where id = p_obra for update;
  if not found then
    raise exception 'Obra não encontrada.' using errcode = 'P0001';
  end if;
  if not transicao_permitida(o.situacao, p_para, o.forma_execucao) then
    raise exception 'A obra não pode passar de "%" para "%".', rotulo(o.situacao), rotulo(p_para) using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_documento), '') = '' then
    raise exception 'Informe o documento que justifica a mudança de situação.' using errcode = 'P0001';
  end if;
  if p_para in ('paralisada', 'cancelada') and coalesce(btrim(p_justificativa), '') = '' then
    raise exception 'Informe o motivo da paralisação ou do cancelamento.' using errcode = 'P0001';
  end if;
  if p_para = 'em_execucao' then
    if coalesce(btrim(o.ordem_servico_numero), '') = '' or o.ordem_servico_data is null then
      raise exception 'Para iniciar a execução, registre o número e a data da ordem de serviço.' using errcode = 'P0001';
    end if;
    if coalesce(btrim(o.art_numero), '') = '' then
      raise exception 'Para iniciar a execução, registre a ART ou RRT da obra.' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from vinculo_obra v
      where v.obra_id = o.id and v.papel = 'fiscal' and (v.fim is null or v.fim >= hoje_local())
    ) then
      raise exception 'Para iniciar a execução, a obra precisa de um fiscal vinculado.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from orcamento r where r.obra_id = o.id and r.situacao = 'aprovado') then
      raise exception 'Para iniciar a execução, a obra precisa de um orçamento aprovado.' using errcode = 'P0001';
    end if;
    if o.forma_execucao = 'contratada' then
      if not exists (select 1 from contrato k where k.obra_id = o.id and k.situacao = 'vigente') then
        raise exception 'Para iniciar a execução, a obra precisa de um contrato vigente.' using errcode = 'P0001';
      end if;
      if not exists (
        select 1 from cronograma c join contrato k on k.id = c.contrato_id
        where c.obra_id = o.id and k.situacao = 'vigente' and c.situacao = 'linha_base'
      ) then
        raise exception 'Para iniciar a execução, aprove a linha de base do cronograma do contrato.' using errcode = 'P0001';
      end if;
    end if;
  end if;

  perform set_config('app.mudando_situacao', 'sim', true);
  update obra set situacao = p_para where id = o.id;
  perform set_config('app.mudando_situacao', '', true);

  insert into obra_mudanca_situacao (orgao_id, obra_id, de, para, documento, justificativa, usuario_id)
  values (o.orgao_id, o.id, o.situacao, p_para, btrim(p_documento), nullif(btrim(p_justificativa), ''), ctx_usuario());

  insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id)
  values (o.orgao_id, o.id, 'situacao',
          'Situação alterada de "' || rotulo(o.situacao) || '" para "' || rotulo(p_para) || '". Documento: ' || btrim(p_documento),
          ctx_usuario());
end $$;

-- ---------------------------------------------------------------------------
-- 2. Data de eficácia do aditivo
alter table aditivo add column if not exists data_eficacia date;
alter table aditivo drop constraint if exists aditivo_eficacia_check;
alter table aditivo add constraint aditivo_eficacia_check
  check (data_eficacia is null or data_assinatura is null or data_eficacia >= data_assinatura);
comment on column aditivo.data_eficacia is 'Dia em que o aditivo passa a valer. Vazio: vale desde a assinatura.';

-- Quantidade contratada do item em um dia: a inicial mais os aditivos assinados que já valem nesse dia
-- (sem data de eficácia, o aditivo assinado vale sempre).
create or replace function quantidade_vigente_em(item uuid, dia date) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select i.quantidade + coalesce((select sum(ai.quantidade) from aditivo_item ai join aditivo a on a.id = ai.aditivo_id
                                   where ai.item_servico_id = i.id and a.situacao = 'assinado'
                                     and (a.data_eficacia is null or a.data_eficacia <= dia)), 0)
    from item_servico i where i.id = item
$$;

-- Item incluído por aditivo só existe para a medição depois da eficácia.
create or replace function item_vigente_em(item uuid, dia date) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select i.aditivo_id is null or exists (select 1 from aditivo a where a.id = i.aditivo_id and a.situacao = 'assinado'
                                           and (a.data_eficacia is null or a.data_eficacia <= dia))
    from item_servico i where i.id = item
$$;

-- O limite do item medido passa a olhar a data: vale o que estava em vigor no fim do período da medição.
-- A soma das outras medições deixa de contar a própria linha quando o boletim é salvo de novo (antes, aumentar
-- a quantidade perto do limite era recusado por contar a linha antiga duas vezes).
create or replace function validar_item_medido()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  m medicao%rowtype;
  i item_servico%rowtype;
  acumulado numeric;
  vigente numeric;
  nc int;
begin
  select * into m from medicao where id = coalesce(new.medicao_id, old.medicao_id);
  if m.situacao <> 'rascunho' then
    raise exception 'O boletim só muda com a medição em elaboração.' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  select * into i from item_servico where id = new.item_servico_id for update;
  if i.contrato_id is distinct from m.contrato_id then
    raise exception 'O item não pertence ao contrato da medição.' using errcode = 'P0001';
  end if;
  if new.quantidade < 0 and not m.ajuste then
    raise exception 'Quantidade negativa só em medição de ajuste.' using errcode = 'P0001';
  end if;
  if new.preco_unitario <> i.preco_unitario then
    raise exception 'O preço do item medido é o preço do contrato.' using errcode = 'P0001';
  end if;
  if new.quantidade > 0 then
    select numero into nc from nao_conformidade
     where item_servico_id = i.id and impeditiva and situacao in ('aberta', 'corrigida') order by numero limit 1;
    if nc is not null then
      raise exception 'Item %: não conformidade nº % impeditiva em aberto.', i.numero, nc using errcode = 'P0001';
    end if;
  end if;
  if not item_vigente_em(i.id, m.periodo_fim) then
    raise exception 'Item %: incluído por aditivo que ainda não vale no período desta medição.', i.numero using errcode = 'P0001';
  end if;
  vigente := quantidade_vigente_em(i.id, m.periodo_fim);
  select coalesce(sum(x.quantidade), 0) into acumulado
    from item_medido x join medicao y on y.id = x.medicao_id
   where x.item_servico_id = new.item_servico_id and y.situacao <> 'cancelada' and x.medicao_id <> new.medicao_id;
  acumulado := acumulado + new.quantidade;
  if acumulado > vigente then
    raise exception 'Item %: a quantidade acumulada (%) passa da contratada (%).', i.numero,
      replace(trim_scale(acumulado)::text, '.', ','), replace(trim_scale(vigente)::text, '.', ',') using errcode = 'P0001';
  end if;
  if acumulado < 0 then
    raise exception 'Item %: a quantidade acumulada ficaria negativa.', i.numero using errcode = 'P0001';
  end if;
  return new;
end $$

;

-- ---------------------------------------------------------------------------
-- 3. Recolhimento das retenções
-- A retenção nasce na medição. O recolhimento (guia paga, ou a devolução da caução) é registrado depois,
-- sem mexer na medição aprovada. Assim dá para separar o retido, o recolhido e o que falta recolher.
create table if not exists recolhimento (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  retencao_id uuid not null unique references retencao(id),
  data date not null,
  documento text not null check (btrim(documento) <> ''),
  criado_por uuid references usuario(id),
  criado_em timestamptz not null default now()
);
alter table recolhimento enable row level security;
alter table recolhimento force row level security;
drop policy if exists recolhimento_por_orgao on recolhimento;
create policy recolhimento_por_orgao on recolhimento using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());
drop trigger if exists recolhimento_carimbo on recolhimento;
create trigger recolhimento_carimbo before insert on recolhimento for each row execute function carimbar();
drop trigger if exists recolhimento_auditoria on recolhimento;
create trigger recolhimento_auditoria after insert on recolhimento for each row execute function auditar();
drop trigger if exists recolhimento_sem_exclusao on recolhimento;
create trigger recolhimento_sem_exclusao before delete on recolhimento for each row execute function proibir_exclusao();
drop trigger if exists recolhimento_sem_alteracao on recolhimento;
create trigger recolhimento_sem_alteracao before update on recolhimento for each row execute function proibir_alteracao();

create or replace function validar_recolhimento() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare m medicao%rowtype;
begin
  select y.* into m from retencao r join medicao y on y.id = r.medicao_id where r.id = new.retencao_id;
  if m.situacao is distinct from 'aprovada' then
    raise exception 'Só retenção de medição aprovada pode ser recolhida.' using errcode = 'P0001';
  end if;
  if new.data < (m.aprovada_em at time zone 'America/Sao_Paulo')::date then
    raise exception 'O recolhimento não pode ser anterior à aprovação da medição.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists recolhimento_valida on recolhimento;
create trigger recolhimento_valida before insert on recolhimento for each row execute function validar_recolhimento();
