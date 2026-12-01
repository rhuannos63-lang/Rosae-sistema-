-- Recebíveis editáveis (ajuste da negociação sem perder histórico) e central de avisos.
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
create or replace function pg_temp.contrato(p_proposta text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.contratos_recebimentos()) x where x->>'proposta_id' = p_proposta
$$;
create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Orçamento de 20.000 (fictício), 50% + 50%, aceito pelo cliente.
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
with x as (insert into public.proposta (pessoa_id, titulo) values ('10000000-0000-0000-0000-000000000001', 'Reforço de laje (fictício)') returning id) insert into t select 'p', id::text from x;
insert into t select 'v', public.nova_versao_proposta((select v::uuid from t where k = 'p'))::text;
update public.proposta_versao set valor_total = 20000, conteudo = jsonb_build_object('validade_dias', 15,
  'ambientes', jsonb_build_array(jsonb_build_object('nome', 'Laje', 'itens', jsonb_build_array(jsonb_build_object('id', 'l1', 'titulo', 'Reforço', 'unidade', 'vb', 'quantidade', 1, 'total', 20000)))),
  'pagamento', jsonb_build_object('parcelas', jsonb_build_array(jsonb_build_object('valor', 10000), jsonb_build_object('valor', 10000))))
where id = (select v::uuid from t where k = 'v');
select public.emitir_versao((select v::uuid from t where k = 'v'));
insert into t select 'tok', public.criar_link_proposta((select v::uuid from t where k = 'v'), 30);
select pg_temp.como(null);
select public.proposta_responder((select v from t where k = 'tok'), 'aceitar', 'Cliente Fictício', null, null, null);
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
insert into t select 'o', pg_temp.contrato((select v from t where k = 'p'))->>'obra_id';
insert into t select 'r1', public.registrar_recebimento_contrato(null, (select v::uuid from t where k = 'o'), null, 3000, current_date - 3, 'PIX', 'aj-1')::text;
select pg_temp.igual((public.recebiveis_da_obra((select v::uuid from t where k = 'o'))->>'recebido')::numeric, 3000.00, 'situação: 3.000 recebidos');

-- Recusas: total que não fecha, parcela sem data, diminuir o recebido, campo sem financeiro.
select pg_temp.deve_falhar($$select public.ajustar_recebiveis_obra((select v::uuid from t where k = 'o'), '{"total": 15000, "parcelas": [{"valor": 1000, "vencimento": "2027-01-10"}]}')$$, 'total não fecha');
select pg_temp.deve_falhar($$select public.ajustar_recebiveis_obra((select v::uuid from t where k = 'o'), '{"parcelas": [{"valor": 1000}]}')$$, 'parcela sem data');
select pg_temp.deve_falhar($$select public.ajustar_recebiveis_obra((select v::uuid from t where k = 'o'), '{"ja_recebido": 1000, "parcelas": []}')$$, 'diminuir recebido');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.deve_falhar($$select public.ajustar_recebiveis_obra((select v::uuid from t where k = 'o'), '{"parcelas": []}')$$, 'campo ajustando');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
insert into t values ('mov0', (select count(*) from public.movimento)::text);

-- A negociação mudou: total 18.000, já recebeu 6.000 (3.000 ainda não registrados) e faltam 3 × 4.000.
insert into t select 'aj', public.ajustar_recebiveis_obra((select v::uuid from t where k = 'o'), jsonb_build_object(
  'total', 18000, 'ja_recebido', 6000, 'data_recebido', current_date - 1, 'motivo', 'Cliente pediu desconto e prazo', 'chave', 'aj-2',
  'parcelas', jsonb_build_array(
    jsonb_build_object('valor', 4000, 'vencimento', current_date + 10),
    jsonb_build_object('valor', 4000, 'vencimento', current_date + 40),
    jsonb_build_object('valor', 4000, 'vencimento', current_date + 70))))::text;
select pg_temp.igual((pg_temp.contrato((select v from t where k = 'p'))->>'fechado')::numeric, 18000.00, 'fechado = total combinado');
select pg_temp.igual((pg_temp.contrato((select v from t where k = 'p'))->>'recebido')::numeric, 6000.00, 'recebido 6.000');
select pg_temp.igual((pg_temp.contrato((select v from t where k = 'p'))->>'falta_receber')::numeric, 12000.00, 'falta 12.000');
select pg_temp.igual((pg_temp.contrato((select v from t where k = 'p'))->>'previsto_aberto')::numeric, 12000.00, 'previsão = novas parcelas');
select pg_temp.igual((select count(*) from public.v_parcela where obra_id = (select v::uuid from t where k = 'o') and tipo = 'receber' and not cancelado and saldo > 0), 3::bigint, 'três parcelas em aberto');
select pg_temp.igual((select count(*) from public.movimento)::int, (select v::int + 1 from t where k = 'mov0'), 'só o recebido que faltava virou movimento');
select pg_temp.igual((select sum(valor) from public.movimento where chave_idempotencia like 'aj-%'), 6000.00, 'movimentos somam 6.000');
select pg_temp.igual((select count(*) from public.recebivel_ajuste where obra_id = (select v::uuid from t where k = 'o')), 1::bigint, 'previsão anterior guardada');
select pg_temp.igual((select jsonb_array_length(antes) > 0 from public.recebivel_ajuste where obra_id = (select v::uuid from t where k = 'o')), true, 'snapshot do antes');
-- O recebimento continua intacto: estorno ainda funciona e a parcela parcial não desce abaixo do recebido fora do ajuste.
select pg_temp.deve_falhar($$update public.parcela set valor = 1 where id = (select id from public.v_parcela where obra_id = (select v::uuid from t where k = 'o') and pago > 0 limit 1)$$, 'parcela com recebimento fora do ajuste');

-- Segundo ajuste: muda só as datas/quantidade (2 × 6.000), sem mexer no recebido.
select public.ajustar_recebiveis_obra((select v::uuid from t where k = 'o'), jsonb_build_object('parcelas', jsonb_build_array(
  jsonb_build_object('valor', 6000, 'vencimento', current_date + 3), jsonb_build_object('valor', 6000, 'vencimento', current_date + 33))));
select pg_temp.igual((pg_temp.contrato((select v from t where k = 'p'))->>'fechado')::numeric, 18000.00, 'fechado mantido');
select pg_temp.igual((select count(*) from public.lancamento where obra_id = (select v::uuid from t where k = 'o') and tipo = 'receber' and cancelado), 1::bigint, 'previsão anterior cancelada, não apagada');

-- Central de avisos: a parcela que vence em 3 dias vira aviso (uma vez), visível para a equipe.
reset role;
update public.agenda_config set resumo_hora = 0;
select public.avisos_gerar(((current_date + 1) + time '12:00') at time zone 'America/Sao_Paulo' - interval '1 day');
select pg_temp.igual((select count(*) from public.aviso where tipo = 'receber' and titulo like 'Recebimento em 3 dia(s)%'), 1::bigint, 'aviso de recebimento antes do vencimento');
select pg_temp.igual((select count(*) >= 1 from public.aviso where tipo = 'aceite' and corpo like '%Reforço de laje%'), true, 'aviso do aceite');
select public.avisos_gerar(((current_date + 1) + time '12:00') at time zone 'America/Sao_Paulo' - interval '1 day');
select pg_temp.igual((select count(*) from public.aviso where tipo = 'receber' and titulo like 'Recebimento em 3 dia(s)%'), 1::bigint, 'não repete');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select count(*) > 0 from public.aviso), true, 'equipe vê os avisos');
select pg_temp.igual(public.avisos_marcar_lidos(null) > 0, true, 'marca como lidos');
select pg_temp.deve_falhar($$select public.avisos_gerar()$$, 'tela não chama o gerador direto');
select pg_temp.como(null);
select pg_temp.deve_falhar($$select count(*) from public.aviso$$, 'visitante não vê avisos');
reset role;
