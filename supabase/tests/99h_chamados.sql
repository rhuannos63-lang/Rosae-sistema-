-- Chamados de obra: próxima ação, o que foi feito, resolveu ou não, e aviso no sino.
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
create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

select pg_temp.como('00000000-0000-0000-0000-00000000000a');
with x as (insert into public.obra (nome) values ('Obra dos chamados (fictícia)') returning id) insert into t select 'o', id::text from x;
with x as (insert into public.pendencia (obra_id, titulo, prazo, acao) values ((select v::uuid from t where k = 'o'), 'Infiltração no banheiro', current_date - 1, 'Ver a manta') returning id) insert into t select 'p', id::text from x;

-- Validações.
select pg_temp.deve_falhar($$select public.chamado_registrar((select v::uuid from t where k = 'p'), '  ', false)$$, 'sem o que foi feito');
select pg_temp.como(null);
select pg_temp.deve_falhar($$select public.chamado_registrar((select v::uuid from t where k = 'p'), 'x', true)$$, 'anônimo');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');

-- Tentou e não resolveu: continua aberto com a nova ação e o novo prazo.
select public.chamado_registrar((select v::uuid from t where k = 'p'), 'Trocamos o rejunte', false, 'Refazer a manta do box', current_date + 3);
select pg_temp.igual((select estado from public.pendencia where id = (select v::uuid from t where k = 'p')), 'aberta', 'continua aberto');
select pg_temp.igual((select acao from public.pendencia where id = (select v::uuid from t where k = 'p')), 'Refazer a manta do box', 'nova ação');
select pg_temp.igual((select prazo from public.pendencia where id = (select v::uuid from t where k = 'p')), current_date + 3, 'novo prazo');

-- Resolveu: fecha com o que foi feito como resolução; o histórico guarda as duas tentativas.
select public.chamado_registrar((select v::uuid from t where k = 'p'), 'Manta refeita e teste de estanqueidade ok', true);
select pg_temp.igual((select estado from public.pendencia where id = (select v::uuid from t where k = 'p')), 'resolvida', 'resolvido');
select pg_temp.igual((select resolucao from public.pendencia where id = (select v::uuid from t where k = 'p')), 'Manta refeita e teste de estanqueidade ok', 'resolução registrada');
select pg_temp.igual((select count(*) from public.pendencia_andamento where pendencia_id = (select v::uuid from t where k = 'p'))::int, 2, 'duas tentativas no histórico');
select pg_temp.deve_falhar($$select public.chamado_registrar((select v::uuid from t where k = 'p'), 'mais', false)$$, 'registrar em chamado encerrado');

-- Aviso no sino: chamado atrasado gera um aviso por dia, sem repetir.
with x as (insert into public.pendencia (obra_id, titulo, prazo) values ((select v::uuid from t where k = 'o'), 'Decidir o piso', current_date - 2) returning id) insert into t select 'p2', id::text from x;
reset role;
select public.avisos_chamados(now());
select public.avisos_chamados(now());
select pg_temp.igual((select count(*) from public.aviso where chave like 'chamado:' || (select v from t where k = 'p2') || ':%')::int, 1, 'um aviso por chamado por dia');
select pg_temp.igual((select count(*) from public.aviso where chave like 'chamado:' || (select v from t where k = 'p') || ':%')::int, 0, 'resolvido não avisa');
-- A geração geral continua funcionando com os chamados somados.
select public.avisos_gerar(now());
