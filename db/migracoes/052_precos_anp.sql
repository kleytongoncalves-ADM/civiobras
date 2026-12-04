create table anp_gasolina (
  cnpj char(14) not null,
  coleta date not null,
  uf char(2) not null,
  municipio text not null,
  municipio_busca text not null,
  posto text not null,
  endereco text not null,
  preco numeric(8,3) not null check (preco > 0),
  fonte text not null,
  primary key (cnpj, coleta)
);
create index anp_gasolina_municipio on anp_gasolina (uf, municipio_busca, coleta desc);
