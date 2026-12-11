-- Resumo da auditoria semanal do sistema (revisão contínua, 2026-12-08).
-- Só leitura: cria funções temporárias (pg_temp, somem ao fim da conexão) e devolve um JSON
-- com números e códigos, sem nomes, telefones nem valores. Rodado pelo workflow auditoria.yml
-- pela API do Supabase; o resultado sai criptografado (o repositório é público).

-- Contagem segura de uma consulta qualquer (devolve null se a tabela/coluna não existir).
create or replace function pg_temp.auditoria_contar(p_sql text)
returns bigint language plpgsql set search_path = public as $$
declare v bigint;
begin
  execute p_sql into v;
  return v;
exception when others then return null;
end $$;

create or replace function pg_temp.auditoria_json(p_sql text)
returns jsonb language plpgsql set search_path = public as $$
declare v jsonb;
begin
  execute 'select coalesce(jsonb_agg(x), ''[]''::jsonb) from (' || p_sql || ') x' into v;
  return v;
exception when others then return jsonb_build_object('erro', sqlerrm);
end $$;

-- Resumo para a revisão semanal: números e códigos, sem nomes, telefones nem valores.
create or replace function pg_temp.auditoria_resumo(p_dias integer default 7)
returns jsonb language plpgsql set search_path = public as $$
declare
  d integer := greatest(coalesce(p_dias, 7), 1);
  desde timestamptz := now() - make_interval(days => greatest(coalesce(p_dias, 7), 1));
begin
  return jsonb_build_object(
    'gerado_em', now(),
    'dias', d,
    'uso_telas', pg_temp.auditoria_json(format(
      'select rota, sum(visitas)::int visitas, count(distinct dia)::int dias from uso_diario where dia >= %L group by rota order by 2 desc limit 40', desde::date)),
    'uso_por_dia', pg_temp.auditoria_json(format(
      'select dia, sum(visitas)::int visitas from uso_diario where dia >= %L group by dia order by dia', desde::date)),
    'erros_navegador', pg_temp.auditoria_json(format(
      'select rota, mensagem, sum(vezes)::int vezes, max(ultimo_em) ultimo, max(left(pilha, 300)) pilha from erro_cliente where dia >= %L group by rota, mensagem order by 3 desc limit 30', desde::date)),
    'gravacoes', pg_temp.auditoria_json(format(
      'select tabela, acao, count(*)::int n from auditoria where em >= %L group by tabela, acao order by 3 desc limit 40', desde)),
    'propostas_por_estado', pg_temp.auditoria_json('select estado, count(*)::int n from proposta group by estado order by 2 desc'),
    'rascunhos_parados', pg_temp.auditoria_json(
      'select codigo, tipo, (now()::date - atualizado_em::date) dias_parado from proposta where estado = ''rascunho'' and atualizado_em < now() - interval ''7 days'' order by atualizado_em limit 20'),
    'enviadas_sem_resposta', pg_temp.auditoria_json(
      'select codigo, (now()::date - atualizado_em::date) dias from proposta where estado = ''enviada'' and atualizado_em < now() - interval ''7 days'' order by atualizado_em limit 20'),
    'oportunidades_sem_proxima_acao', pg_temp.auditoria_contar(
      'select count(*) from oportunidade o join estado_funil e on e.id = o.estado_id where not o.arquivado and e.tipo = ''aberto'' and o.proxima_acao_data is null'),
    'oportunidades_acao_atrasada', pg_temp.auditoria_contar(
      'select count(*) from oportunidade o join estado_funil e on e.id = o.estado_id where not o.arquivado and e.tipo = ''aberto'' and o.proxima_acao_data < now()::date'),
    'obras_por_status', pg_temp.auditoria_json('select status, coalesce(modo, ''?'') modo, count(*)::int n from obra where not arquivado group by 1, 2 order by 3 desc'),
    'obras_atrasadas', pg_temp.auditoria_contar(
      'select count(*) from obra where not arquivado and data_conclusao is null and entregue_em is null and data_previsao_fim < now()::date'),
    'parcelas_vencidas', pg_temp.auditoria_contar(
      'select count(*) from parcela x join v_parcela_interna p on p.id = x.id join lancamento l on l.id = x.lancamento_id where not l.cancelado and x.vencimento < now()::date and p.pago < x.valor'),
    'pendencias_abertas', pg_temp.auditoria_contar('select count(*) from pendencia where estado = ''aberta'''),
    -- Pontos da auditoria de 2026-12-11 (o que travava uso real), para ver se voltaram:
    'empresa_pronta_para_contrato', pg_temp.auditoria_json(
      'select length(regexp_replace(coalesce(cnpj, ''''), ''\D'', '''', ''g'')) in (11, 14) tem_documento, length(trim(coalesce(endereco, ''''))) >= 8 tem_endereco, coalesce(registro_conferido, false) crea_conferido, provisao_impostos_pct is not null tem_provisao, reserva_minima is not null tem_reserva, pro_labore_planejado is not null tem_pro_labore from empresa limit 1'),
    'obras_campo_sem_custo', pg_temp.auditoria_contar(
      'select count(*) from obra o where not o.arquivado and o.status in (''contratada'', ''em_execucao'', ''concluida_fisicamente'') and coalesce(o.modo, ''obra'') <> ''escritorio'' and not exists (select 1 from lancamento l where l.obra_id = o.id and l.tipo = ''pagar'' and not l.cancelado) and not exists (select 1 from contratacao c where c.obra_id = o.id and c.estado <> ''cancelada'')'),
    'parcelas_centavos_quebrados', pg_temp.auditoria_contar(
      'select count(*) from parcela x join v_parcela_interna p on p.id = x.id join lancamento l on l.id = x.lancamento_id where not l.cancelado and l.tipo = ''receber'' and p.pago < x.valor and x.valor <> trunc(x.valor)'),
    'clientes_sem_documento', pg_temp.auditoria_contar(
      'select count(*) from pessoa where eh_cliente and not arquivado and length(regexp_replace(coalesce(documento, ''''), ''\D'', '''', ''g'')) not in (11, 14)'),
    'contratos_por_estado', pg_temp.auditoria_json('select estado, count(*)::int n from contrato group by estado order by 2 desc'),
    'obras_em_execucao_sem_avanco', pg_temp.auditoria_contar(
      'select count(*) from obra o where o.status = ''em_execucao'' and not o.arquivado and not exists (select 1 from etapa e where e.obra_id = o.id and e.estado in (''em_execucao'', ''executado'', ''conferido''))'),
    'documentos_obra', pg_temp.auditoria_json('select natureza, count(*)::int n from arquivo where obra_id is not null group by natureza order by 2 desc'),
    'tarefas_atrasadas', pg_temp.auditoria_contar('select count(*) from tarefa where not concluida and repetir = ''nao'' and coalesce(data_fim, data) < now()::date'),
    'emails_com_erro', pg_temp.auditoria_json(format(
      'select estado, left(coalesce(erro, ''''), 200) erro, count(*)::int n from envio_email where criado_em >= %L and estado not in (''enviado'', ''entregue'', ''aberto'') group by 1, 2 order by 3 desc limit 10', desde)),
    'cron_falhas', pg_temp.auditoria_json(format(
      'select j.jobname, d.status, left(coalesce(d.return_message, ''''), 200) msg, count(*)::int n from cron.job_run_details d join cron.job j on j.jobid = d.jobid where d.start_time >= %L and d.status <> ''succeeded'' group by 1, 2, 3 order by 4 desc limit 15', desde)),
    'http_falhas', pg_temp.auditoria_json(format(
      'select status_code, left(coalesce(error_msg, content::text, ''''), 200) msg, count(*)::int n from net._http_response where created >= %L and (status_code is null or status_code >= 400) group by 1, 2 order by 3 desc limit 10', desde)),
    'backup_ultimo', pg_temp.auditoria_json('select em, tipo, destino, ok, left(detalhe, 200) detalhe from backup_registro order by em desc limit 3'),
    'banco_mb', pg_temp.auditoria_contar('select pg_database_size(current_database()) / 1048576'),
    'maiores_tabelas', pg_temp.auditoria_json(
      'select relname tabela, (pg_total_relation_size(relid) / 1024)::int kb, n_live_tup::int linhas from pg_stat_user_tables where schemaname = ''public'' order by pg_total_relation_size(relid) desc limit 12')
  );
end $$;

select pg_temp.auditoria_resumo(7) as resumo;
