-- Uso por tela, erros do navegador e resumo da auditoria semanal (2026-12-08).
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
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

select pg_temp.igual(public.rota_normalizada('/obras/0b6f1c2e-1111-2222-3333-444455556666/financeiro'), '/obras/:id/financeiro', 'tira uuid');
select pg_temp.igual(public.rota_normalizada('/p/AbCdEfGhIjKlMnOpQrStUv'), '/p/:token', 'tira token');
select pg_temp.igual(public.rota_normalizada('/d/comercial'), '/d/comercial', 'mantém rota simples');

-- Quem não entrou não conta uso; erro do portal público é aceito.
select pg_temp.como(null);
select pg_temp.deve_falhar($$select public.registrar_uso('/')$$, 'anônimo não registra uso');
select public.registrar_erro('/p/AbCdEfGhIjKlMnOpQrStUv', 'TypeError: x is undefined', 'at a.js:1', 'teste');
reset role;
select pg_temp.igual((select count(*) from public.uso_diario), 0::bigint, 'anônimo não conta uso');
select pg_temp.igual((select rota from public.erro_cliente), '/p/:token', 'erro público guardado sem token');

-- Admin conta uso agrupado por dia e rota.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000a0d1', 'adm-uso@teste') on conflict do nothing;
insert into public.usuario (id, nome, email, papel) values ('00000000-0000-0000-0000-00000000a0d1', 'Adm', 'adm-uso@teste', 'administrador') on conflict (id) do nothing;
select pg_temp.como('00000000-0000-0000-0000-00000000a0d1');
select public.registrar_uso('/obras/0b6f1c2e-1111-2222-3333-444455556666');
select public.registrar_uso('/obras/9b6f1c2e-1111-2222-3333-444455556666');
select public.registrar_erro('/', 'Falha', null, null);
select public.registrar_erro('/', 'Falha', null, null);
select pg_temp.deve_falhar($$insert into public.uso_diario (usuario_id, rota) values (auth.uid(), '/x')$$, 'gravar direto');
reset role;
select pg_temp.igual((select visitas from public.uso_diario where rota = '/obras/:id'), 2, 'duas visitas agrupadas');
select pg_temp.igual((select vezes from public.erro_cliente where mensagem = 'Falha'), 2, 'erro repetido soma');

-- O resumo roda sem cron/net (testes) e traz as chaves principais.
\o /dev/null
\ir ../auditoria/resumo.sql
\o
select pg_temp.igual((pg_temp.auditoria_resumo(7) -> 'uso_telas' -> 0 ->> 'rota'), '/obras/:id', 'resumo com uso');
select pg_temp.igual((pg_temp.auditoria_resumo(7) ? 'cron_falhas'), true, 'resumo com cron');
select pg_temp.igual(jsonb_typeof(pg_temp.auditoria_resumo(7) -> 'propostas_por_estado'), 'array', 'propostas por estado');
select pg_temp.igual((pg_temp.auditoria_resumo(7) -> 'oportunidades_sem_proxima_acao') is not null and (pg_temp.auditoria_resumo(7) ->> 'oportunidades_sem_proxima_acao') <> 'null', true, 'conta oportunidades');
select pg_temp.igual((pg_temp.auditoria_resumo(7) ->> 'parcelas_vencidas') is not null, true, 'conta parcelas');
select pg_temp.igual((pg_temp.auditoria_resumo(7) ->> 'pendencias_abertas') is not null, true, 'conta pendencias');
delete from public.uso_diario; delete from public.erro_cliente;
