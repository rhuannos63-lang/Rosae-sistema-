-- Relatórios financeiros: permissão, período e números batendo com o painel.
create or replace function pg_temp.como(p_usuario uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_usuario::text, ''), false);
  if p_usuario is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;
create or replace function pg_temp.deve_falhar(p_sql text, p_motivo text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then return; end;
  raise exception 'FALHOU: deveria ter sido recusado: %', p_motivo;
end $$;
create or replace function pg_temp.igual(p_obtido anyelement, p_esperado anyelement, p_motivo text) returns void language plpgsql as $$
begin
  if p_obtido is distinct from p_esperado then
    raise exception 'FALHOU: % (obtido %, esperado %)', p_motivo, p_obtido, p_esperado;
  end if;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select pg_temp.como('00000000-0000-0000-0000-00000000000b');
select pg_temp.deve_falhar($$select public.relatorio_financeiro(current_date - 30, current_date)$$, 'sem acesso ao financeiro');
select pg_temp.como(null);
select pg_temp.deve_falhar($$select public.relatorio_financeiro(current_date - 30, current_date)$$, 'anônimo');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.deve_falhar($$select public.relatorio_financeiro(current_date, current_date - 1)$$, 'período invertido');
select pg_temp.deve_falhar($$select public.relatorio_financeiro(current_date - 2000, current_date)$$, 'período longo demais');

-- Os números batem com o painel no mesmo período.
create temp table r as select public.relatorio_financeiro(date_trunc('year', current_date)::date - 365, current_date) j,
  public.painel_indicadores(date_trunc('year', current_date)::date - 365, current_date) p;
select pg_temp.igual((select sum((m->>'receitas')::numeric) from r, jsonb_array_elements(j->'meses') m), (select (p->>'recebido')::numeric from r), 'receitas = recebido do painel');
select pg_temp.igual((select sum((m->>'custos_obra')::numeric) from r, jsonb_array_elements(j->'meses') m), (select (p->>'pago_obras')::numeric from r), 'custos de obra = pago em obras');
select pg_temp.igual((select (j->'idade'->'receber'->>'a_vencer')::numeric + (j->'idade'->'receber'->>'d1_30')::numeric + (j->'idade'->'receber'->>'d31_60')::numeric
  + (j->'idade'->'receber'->>'d61_90')::numeric + (j->'idade'->'receber'->>'d90')::numeric from r), (select (p->>'a_receber')::numeric from r), 'idade soma o a receber');
select pg_temp.igual((select jsonb_array_length(j->'meses') >= 13 from r), true, 'um item por mês');
reset role;
