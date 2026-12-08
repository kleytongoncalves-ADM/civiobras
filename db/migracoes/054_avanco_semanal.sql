-- Avanço no diário de obra com quantidade, unidade e justificativa, e anexos de evidência.
--
-- O serviço lançado no diário passa a guardar a quantidade executada (na unidade do item do
-- contrato) e a justificativa, obrigatória quando o avanço informado é menor que o anterior ou
-- difere do percentual sugerido pela quantidade. O diário também passa a aceitar anexos que não
-- são foto (boletim em PDF, planilha de medição física), usados como evidência do registro.
-- O avanço acumulado só diminui com justificativa (recuo), que fica marcada no histórico.

alter table diario_servico
  add column quantidade numeric(16,4) check (quantidade is null or quantidade > 0),
  add column unidade text check (unidade is null or btrim(unidade) <> ''),
  add column justificativa text check (justificativa is null or length(btrim(justificativa)) >= 10),
  add constraint diario_servico_quantidade_na_atividade check (quantidade is null or atividade_id is not null),
  add constraint diario_servico_unidade_com_quantidade check ((quantidade is null) = (unidade is null));

create table diario_anexo (
  id uuid primary key default gen_random_uuid(),
  orgao_id uuid not null references orgao(id),
  diario_id uuid not null references diario(id),
  -- Preenchido quando o arquivo é evidência de um serviço lançado; sai junto se o serviço for retirado do rascunho.
  servico_id uuid references diario_servico(id) on delete cascade,
  nome_arquivo text not null check (btrim(nome_arquivo) <> ''),
  descricao text,
  mime text not null,
  tamanho int not null check (tamanho > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  conteudo bytea,
  arquivo text,
  enviado_por uuid references usuario(id),
  enviado_em timestamptz not null default now(),
  check ((conteudo is null) <> (arquivo is null))
);
create index diario_anexo_por_diario on diario_anexo (diario_id, enviado_em);

alter table diario_anexo enable row level security;
alter table diario_anexo force row level security;
create policy diario_anexo_por_orgao on diario_anexo using (orgao_id = ctx_orgao()) with check (orgao_id = ctx_orgao());

-- Como as fotos, o anexo entra a qualquer momento (a evidência pode chegar depois da assinatura),
-- mas não se altera, e só sai enquanto o diário está em elaboração.
create function proteger_diario_anexo() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Anexo do diário não se altera.' using errcode = 'P0001';
  end if;
  if exists (select 1 from diario where id = old.diario_id and situacao = 'assinado') then
    raise exception 'Diário assinado não se altera. Registre um complemento.' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger diario_anexo_protegido before update or delete on diario_anexo for each row execute function proteger_diario_anexo();

-- Recuo justificado: o avanço acumulado de uma atividade só diminui com justificativa. O registro
-- fica marcado como recuo, passa a valer como avanço atual a partir da data e continua no histórico.
alter table avanco
  add column recuo boolean not null default false,
  add constraint avanco_recuo_justificado check (not recuo or length(btrim(coalesce(justificativa, ''))) >= 10);

create or replace function validar_avanco() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  s situacao_cronograma;
  ini date;
  anterior numeric;
  posterior numeric;
begin
  select c.situacao, c.inicio into s, ini from atividade a join cronograma c on c.id = a.cronograma_id where a.id = new.atividade_id;
  if s is distinct from 'linha_base' then
    raise exception 'O avanço é registrado na linha de base em vigor.' using errcode = 'P0001';
  end if;
  if new.data < ini then
    raise exception 'A data do avanço é anterior ao início do cronograma.' using errcode = 'P0001';
  end if;
  if new.data > current_date + 1 and coalesce(current_setting('app.copiando_avanco', true), '') <> 'sim' then
    raise exception 'A data do avanço não pode ser futura.' using errcode = 'P0001';
  end if;
  select percentual into anterior from avanco where atividade_id = new.atividade_id and data <= new.data order by data desc, criado_em desc limit 1;
  select percentual into posterior from avanco where atividade_id = new.atividade_id and data > new.data order by data, criado_em limit 1;
  if new.percentual < coalesce(anterior, 0) and not new.recuo then
    raise exception 'O avanço acumulado não pode ser menor que o registrado antes (% %%) sem justificativa.', replace(trim_scale(anterior)::text, '.', ',') using errcode = 'P0001';
  end if;
  if new.recuo and new.percentual >= coalesce(anterior, 0) then
    raise exception 'Só é recuo o avanço menor que o registrado antes (% %%).', replace(trim_scale(coalesce(anterior, 0))::text, '.', ',') using errcode = 'P0001';
  end if;
  if posterior is not null and new.percentual > posterior then
    raise exception 'Já existe avanço menor registrado em data posterior (% %%).', replace(trim_scale(posterior)::text, '.', ',') using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Assinatura do diário: o avanço maior entra como antes; o menor entra como recuo quando o serviço traz a justificativa.
create or replace function evento_diario() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  s record;
  anterior numeric;
begin
  if new.situacao = 'assinado' and old.situacao = 'rascunho' then
    for s in select x.atividade_id, max(x.avanco_pct) as pct, min(x.justificativa) filter (where x.justificativa is not null) as justificativa
               from diario_servico x
               join atividade a on a.id = x.atividade_id join cronograma c on c.id = a.cronograma_id
              where x.diario_id = new.id and x.avanco_pct is not null and c.situacao = 'linha_base' and c.inicio <= new.data
              group by x.atividade_id loop
      select percentual into anterior from avanco where atividade_id = s.atividade_id and data <= new.data order by data desc, criado_em desc limit 1;
      if s.pct > coalesce(anterior, 0)
         and not exists (select 1 from avanco where atividade_id = s.atividade_id and data > new.data and percentual < s.pct) then
        insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa)
        values (new.orgao_id, s.atividade_id, new.data, s.pct, 'diario', 'Diário nº ' || new.numero);
      elsif s.pct < coalesce(anterior, 0) and s.justificativa is not null
         and not exists (select 1 from avanco where atividade_id = s.atividade_id and data > new.data) then
        insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa, recuo)
        values (new.orgao_id, s.atividade_id, new.data, s.pct, 'diario', 'Diário nº ' || new.numero || ': ' || s.justificativa, true);
      end if;
    end loop;
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'diario', 'Diário nº ' || new.numero || ' de ' || to_char(new.data, 'DD/MM/YYYY') || ' assinado.', ctx_usuario(), 'diario', new.id);
  end if;
  return new;
end $$;
