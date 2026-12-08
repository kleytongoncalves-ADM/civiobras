alter table orcamento alter column obra_id drop not null, add column tipo_construcao text;
create unique index orcamento_livre_numero_versao
  on orcamento(orgao_id, numero, versao) where obra_id is null;

create or replace function evento_orcamento() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare rotulo_n text := lpad(new.numero::text, 3, '0') || ' v' || new.versao;
begin
  if new.obra_id is null then return new; end if;
  if tg_op = 'INSERT' then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'orcamento', 'Orçamento ' || rotulo_n || ' criado: ' || new.nome || '.', ctx_usuario(), 'orcamento', new.id);
  elsif old.obra_id is null then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'orcamento', 'Orçamento ' || rotulo_n || ' vinculado à obra: ' || new.nome || '.', ctx_usuario(), 'orcamento', new.id);
  elsif new.situacao is distinct from old.situacao then
    insert into obra_evento (orgao_id, obra_id, tipo, resumo, usuario_id, registro_tipo, registro_id)
    values (new.orgao_id, new.obra_id, 'orcamento',
            'Orçamento ' || rotulo_n || ' ' || case new.situacao when 'aprovado' then 'aprovado' when 'substituido' then 'substituído por nova versão'
              when 'cancelado' then 'cancelado' else 'alterado' end || '.', ctx_usuario(), 'orcamento', new.id);
  end if;
  return new;
end $$;
