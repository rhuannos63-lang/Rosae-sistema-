-- Aceita × não aceita, nome das propostas, escritório sem etapas e entrega sem bloqueio (2026-12-07).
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
grant all on t to anon, authenticated, service_role;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- Bairro, cliente e serviço abreviado.
select pg_temp.igual(public.bairro_de('Rua Roma, 469 · Piratininga, Niterói'), 'Piratininga', 'bairro depois do ponto');
select pg_temp.igual(public.bairro_de('Rua Professor Gabizo, 320 · Maracanã, Rio de Janeiro - RJ'), 'Maracanã', 'bairro com cidade');
select pg_temp.igual(public.bairro_de('Manilha, Itaboraí - RJ'), 'Manilha', 'bairro primeiro');
select pg_temp.igual(public.bairro_de('Rua das Flores, 12, Icaraí, Niterói'), 'Icaraí', 'pula rua e número');
select pg_temp.igual(public.bairro_de('Ingá '), 'Ingá', 'só o bairro');
select pg_temp.igual(public.bairro_de(''), null::text, 'sem local');
select pg_temp.igual(public.nome_curto('Ana Paula Samora'), 'Ana Paula', 'dois nomes');
select pg_temp.igual(public.nome_curto('Maria de Souza Lima'), 'Maria Souza', 'sem partícula');
select pg_temp.igual(public.abrev_servico('projeto_estrutural'), 'Proj. Estrutural', 'abrevia projeto');
select pg_temp.igual(public.abrev_servico('gestao', 'Responsabilidade técnica · cobertura'), 'Resp. Técnica', 'RT');
select pg_temp.igual(public.abrev_servico('reforco', 'Projeto de reforço estrutural'), 'Proj. Reforço', 'projeto de reforço');
select pg_temp.igual(public.modo_do_servico('projeto_estrutural'), 'escritorio', 'projeto é escritório');
select pg_temp.igual(public.modo_do_servico('Diagnóstico'), 'escritorio', 'diagnóstico é escritório');
select pg_temp.igual(public.modo_do_servico('Reforço estrutural', 'Projeto de reforço estrutural'), 'escritorio', 'projeto de reforço é escritório');
select pg_temp.igual(public.modo_do_servico('Reforço estrutural', 'Reforço estrutural'), 'obra', 'reforço executado é obra');
select pg_temp.igual(public.modo_do_servico('reforma'), 'obra', 'reforma é obra');

-- Proposta de projeto estrutural, com negócio e link.
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
with x as (insert into public.pessoa (nome, eh_cliente) values ('Lúcia Maria de Andrade (fictícia)', true) returning id) insert into t select 'cli', id::text from x;
with x as (insert into public.oportunidade (pessoa_id, titulo, estado_id, tipo_servico, local_obra, proxima_acao, proxima_acao_data)
           values ((select v::uuid from t where k = 'cli'), 'Projeto casa', public.estado_funil_id('Proposta em preparação'), 'Projeto estrutural', 'Icaraí', 'Retornar contato', current_date - 5) returning id)
  insert into t select 'op', id::text from x;
with x as (insert into public.proposta (pessoa_id, oportunidade_id, titulo) values ((select v::uuid from t where k = 'cli'), (select v::uuid from t where k = 'op'), 'Projeto estrutural da casa') returning id) insert into t select 'p', id::text from x;
insert into t select 'v', public.nova_versao_proposta((select v::uuid from t where k = 'p'))::text;
update public.proposta_versao set valor_total = 3000, conteudo = jsonb_build_object('validade_dias', 15, 'prazo_total_dias', 10, 'tipo_servico', 'projeto_estrutural',
  'local', 'Rua Mem de Sá, 10 · Icaraí, Niterói',
  'ambientes', jsonb_build_array(jsonb_build_object('nome', 'Geral', 'itens', jsonb_build_array(jsonb_build_object('id', 'i1', 'titulo', 'Projeto', 'unidade', 'vb', 'quantidade', 1, 'total', 3000,
    'etapas', jsonb_build_array(jsonb_build_object('nome', 'Cálculo', 'duracao_dias', 6, 'percentual', 50), jsonb_build_object('nome', 'Detalhamento', 'duracao_dias', 4, 'percentual', 50)))))))
where id = (select v::uuid from t where k = 'v');
select pg_temp.igual((select nome from public.proposta where id = (select v::uuid from t where k = 'p')),
  (select codigo from public.proposta where id = (select v::uuid from t where k = 'p')) || ' · Proj. Estrutural · Lúcia Maria · Icaraí', 'nome da proposta');
select public.emitir_versao((select v::uuid from t where k = 'v'));

-- Emitida e não enviada: pede para enviar; o negócio ainda lembra a próxima ação.
select pg_temp.igual((select count(*) from public.central_pendencias() where chave = 'proposta_enviar:' || (select v from t where k = 'v')), 1::bigint, 'falta enviar');
select pg_temp.igual((select count(*) from public.central_pendencias() where chave = 'oportunidade:' || (select v from t where k = 'op')), 0::bigint, 'proposta emitida: o negócio não repete o lembrete');
select public.registrar_envio_proposta((select v::uuid from t where k = 'v'), 'whatsapp', '21999990000');
insert into t select 'tok', public.criar_link_proposta((select v::uuid from t where k = 'v'), 30);
select pg_temp.igual((select count(*) from public.central_pendencias() where chave like 'proposta%' and link = '/propostas/' || (select v from t where k = 'p')), 0::bigint, 'enviada hoje: ainda não cobra');
-- Envio há 4 dias: lembra.
reset role;
update public.proposta_evento set em = now() - interval '4 days' where versao_id = (select v::uuid from t where k = 'v') and tipo = 'enviada_whatsapp';
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((select titulo from public.central_pendencias() where chave = 'proposta:' || (select v from t where k = 'v')), 'Sem resposta há 4 dias', 'lembra depois de 3 dias');

-- Não aceita: arquiva, desativa o link, negócio perdido, sem lembretes.
select pg_temp.deve_falhar($$select public.marcar_proposta_nao_aceita((select v::uuid from t where k = 'p'), '')$$, 'sem motivo');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.deve_falhar($$select public.marcar_proposta_nao_aceita((select v::uuid from t where k = 'p'), 'Preço acima do esperado')$$, 'campo encerrando proposta');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select public.marcar_proposta_nao_aceita((select v::uuid from t where k = 'p'), 'Preço acima do esperado', 'Achou caro, vai esperar o ano que vem');
select pg_temp.igual((select estado from public.proposta where id = (select v::uuid from t where k = 'p')), 'recusada', 'não aceita');
select pg_temp.igual((select nao_aceita_motivo from public.proposta where id = (select v::uuid from t where k = 'p')), 'Preço acima do esperado', 'motivo guardado');
select pg_temp.igual((select encerrada_em is not null from public.proposta where id = (select v::uuid from t where k = 'p')), true, 'data do encerramento');
select pg_temp.igual((select count(*) from public.proposta_link l join public.proposta_versao v on v.id = l.versao_id where v.proposta_id = (select v::uuid from t where k = 'p') and l.revogado_em is null), 0::bigint, 'link desativado');
select pg_temp.igual((select e.tipo::text from public.oportunidade o join public.estado_funil e on e.id = o.estado_id where o.id = (select v::uuid from t where k = 'op')), 'perdido', 'negócio perdido');
select pg_temp.igual((select proxima_acao_data from public.oportunidade where id = (select v::uuid from t where k = 'op')), null::date, 'sem próxima ação');
select pg_temp.igual((select count(*) from public.central_pendencias() where link in ('/propostas/' || (select v from t where k = 'p'), '/comercial/' || (select v from t where k = 'op'))), 0::bigint, 'nada pendente depois de não aceita');
select pg_temp.como(null);
select pg_temp.igual(public.proposta_publica((select v from t where k = 'tok'))->>'erro' is not null, true, 'cliente não abre mais o link');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');

-- Reabrir e registrar o aceite à mão: vira obra de escritório, sem etapas de obra.
select pg_temp.igual(public.reabrir_proposta((select v::uuid from t where k = 'p')), 'enviada', 'reaberta');
select public.registrar_aceite_proposta((select v::uuid from t where k = 'p'), 'pelo WhatsApp');
select pg_temp.igual((select estado from public.proposta where id = (select v::uuid from t where k = 'p')), 'aprovada', 'aceite registrado');
select pg_temp.igual((select count(*) from public.proposta_evento where proposta_id = (select v::uuid from t where k = 'p') and tipo = 'aceite_registrado'), 1::bigint, 'evento do aceite');
insert into t select 'o', id::text from public.obra where proposta_versao_id = (select v::uuid from t where k = 'v');
select pg_temp.igual((select modo from public.obra where id = (select v::uuid from t where k = 'o')), 'escritorio', 'obra de escritório');
select pg_temp.igual((select tipo_servico from public.obra where id = (select v::uuid from t where k = 'o')), 'Projeto estrutural', 'tipo do serviço vem da proposta');
select pg_temp.igual((select count(*) from public.etapa where obra_id = (select v::uuid from t where k = 'o') and estado <> 'cancelado'), 0::bigint, 'sem etapas de obra');
select pg_temp.igual((select data_previsao_fim is not null from public.obra where id = (select v::uuid from t where k = 'o')), true, 'prazo guardado na obra');
select pg_temp.deve_falhar($$select public.marcar_proposta_nao_aceita((select v::uuid from t where k = 'p'), 'Outro motivo')$$, 'aceita não vira não aceita');

-- Entregar direto, sem iniciar, mesmo com o início previsto mais à frente.
reset role;
update public.obra set data_inicio = current_date + 10 where id = (select v::uuid from t where k = 'o');
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
select pg_temp.igual((public.entregar_obra((select v::uuid from t where k = 'o'), current_date, true)->>'status'), 'concluida_fisicamente', 'entregue sem iniciar');
select pg_temp.igual((select data_inicio from public.obra where id = (select v::uuid from t where k = 'o')), current_date, 'início acompanha a entrega');

-- Trocar o modo pela tela.
select pg_temp.igual(public.definir_modo_obra((select v::uuid from t where k = 'o'), 'obra'), 0, 'vira obra');
select pg_temp.igual((select modo from public.obra where id = (select v::uuid from t where k = 'o')), 'obra', 'modo obra');
select pg_temp.como('00000000-0000-0000-0000-00000000000d');
select pg_temp.deve_falhar($$select public.definir_modo_obra((select v::uuid from t where k = 'o'), 'escritorio')$$, 'campo trocando modo');
reset role;

-- Emitida e não enviada = em preparação; o primeiro envio tira de lá.
select pg_temp.como('00000000-0000-0000-0000-00000000000a');
with x as (insert into public.proposta (pessoa_id, titulo) values ((select v::uuid from t where k = 'cli'), 'Laudo da laje') returning id) insert into t select 'p2', id::text from x;
insert into t select 'v2', public.nova_versao_proposta((select v::uuid from t where k = 'p2'))::text;
update public.proposta_versao set valor_total = 900, conteudo = jsonb_build_object('validade_dias', 15, 'tipo_servico', 'laudo', 'ambientes', jsonb_build_array(jsonb_build_object('nome', 'Geral', 'itens', jsonb_build_array(jsonb_build_object('id', 'i1', 'titulo', 'Laudo', 'unidade', 'vb', 'quantidade', 1, 'total', 900))))) where id = (select v::uuid from t where k = 'v2');
select public.emitir_versao((select v::uuid from t where k = 'v2'));
select pg_temp.igual((select public.situacao_proposta(p) from public.proposta p where id = (select v::uuid from t where k = 'p2')), 'rascunho', 'emitida sem envio = em preparação');
select public.registrar_envio_proposta((select v::uuid from t where k = 'v2'), 'manual', null);
select pg_temp.igual((select public.situacao_proposta(p) from public.proposta p where id = (select v::uuid from t where k = 'p2')), 'aguardando', 'enviada por fora = aguardando');
select pg_temp.igual((select enviada_em is not null from public.proposta where id = (select v::uuid from t where k = 'p2')), true, 'data do envio');
reset role;
