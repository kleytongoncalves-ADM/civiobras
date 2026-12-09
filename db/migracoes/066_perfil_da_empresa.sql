-- 066: perfil da empresa.
--
-- setor: público (órgão, prefeitura, empresa pública) ou privado. As exigências da Lei 14.133/2021 só valem no público:
--   limites de acréscimo e supressão dos aditivos (art. 125) e ordem de serviço, ART e fiscal para iniciar a execução.
--   Empenho, liquidação e ordem bancária no pagamento só aparecem no público.
-- papel: contratante (paga as empresas) ou executora (recebe do cliente). A executora vê "Recebimentos".
-- Nada muda para quem já usa o sistema: todo órgão existente fica público e contratante, salvo empresa privada.

alter table orgao add column if not exists setor text;
update orgao set setor = case when esfera = 'empresa_privada' then 'privado' else 'publico' end where setor is null;
alter table orgao alter column setor set default 'publico';
alter table orgao alter column setor set not null;
alter table orgao drop constraint if exists orgao_setor_check;
alter table orgao add constraint orgao_setor_check check (setor in ('publico', 'privado'));

alter table orgao add column if not exists papel text not null default 'contratante';
alter table orgao drop constraint if exists orgao_papel_check;
alter table orgao add constraint orgao_papel_check check (papel in ('contratante', 'executora'));

comment on column orgao.setor is 'publico: vale a Lei 14.133/2021 (limites de aditivo, OS, ART e fiscal para iniciar). privado: o contrato manda.';
comment on column orgao.papel is 'contratante: registra pagamentos às empresas. executora: registra recebimentos do cliente.';

create or replace function setor_publico(p_orgao uuid) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select coalesce((select setor = 'publico' from orgao where id = p_orgao), true)
$$;

-- As duas funções abaixo mudam só na condição; o restante do texto fica como está.
do $$
declare
  d text;
  antes text;
begin
  -- Limites do art. 125 só no setor público.
  d := pg_get_functiondef('proteger_aditivo'::regproc);
  antes := d;
  d := replace(d, 'if acr_total + acr > limite_acr then', 'if acr_total + acr > limite_acr and setor_publico(k.orgao_id) then');
  d := replace(d, 'if sup_total + sup > round(base * 0.25, 2) then', 'if sup_total + sup > round(base * 0.25, 2) and setor_publico(k.orgao_id) then');
  if d = antes then raise exception '066: limites do aditivo não encontrados em proteger_aditivo'; end if;
  execute d;

  -- Ordem de serviço, ART e fiscal para iniciar a execução só no setor público.
  d := pg_get_functiondef('mudar_situacao_obra'::regproc);
  antes := d;
  d := replace(d, 'if coalesce(btrim(o.ordem_servico_numero), '''') = '''' or o.ordem_servico_data is null then',
                  'if setor_publico(o.orgao_id) and (coalesce(btrim(o.ordem_servico_numero), '''') = '''' or o.ordem_servico_data is null) then');
  d := replace(d, 'if coalesce(btrim(o.art_numero), '''') = '''' then',
                  'if setor_publico(o.orgao_id) and coalesce(btrim(o.art_numero), '''') = '''' then');
  d := replace(d, 'if not exists (
      select 1 from vinculo_obra v
      where v.obra_id = o.id and v.papel = ''fiscal''',
                  'if setor_publico(o.orgao_id) and not exists (
      select 1 from vinculo_obra v
      where v.obra_id = o.id and v.papel = ''fiscal''');
  if (length(d) - length(antes)) < 3 * length('setor_publico(o.orgao_id) and ') then
    raise exception '066: condições de início da execução não encontradas em mudar_situacao_obra';
  end if;
  execute d;
end $$;
