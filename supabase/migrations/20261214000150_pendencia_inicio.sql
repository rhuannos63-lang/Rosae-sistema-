-- Auditoria semanal, rodada 2 (2026-12-14): a central de pendências passa a lembrar serviço/obra
-- aceito cujo início previsto já passou (ou aceito há 7+ dias sem data) e que não foi iniciado.
-- Só troca a função (mesmo resultado de antes + 1 tipo de item); nenhum dado muda.

create or replace function public.central_pendencias_base()
returns table (chave text, tipo text, prioridade int, titulo text, detalhe text, link text, data date, obra text)
language sql stable set search_path = public as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  ultima as (
    select p.id, p.estado, p.tipo, coalesce(p.nome, p.codigo || ' · ' || p.titulo) as nome, v.id as versao_id, v.numero, v.validade,
           (v.emitida_em at time zone 'America/Sao_Paulo')::date as emitida,
           (select max(e.em) from proposta_evento e where e.versao_id = v.id and e.tipo in ('enviada_email', 'enviada_whatsapp')) as enviada_em,
           (select max(e.em) from proposta_evento e where e.proposta_id = p.id and e.tipo in ('enviada_email', 'enviada_whatsapp')) as alguma_vez
    from proposta p
    join lateral (select * from proposta_versao x where x.proposta_id = p.id and x.emitida order by x.numero desc limit 1) v on true
    where p.estado in ('enviada', 'em_negociacao')
      -- Negócio marcado como perdido ou arquivado no funil também encerra os lembretes.
      and not exists (select 1 from oportunidade o join estado_funil ef on ef.id = o.estado_id
                      where o.id = p.oportunidade_id and (o.arquivado or ef.tipo in ('perdido', 'arquivado')))
  ),
  itens (chave, tipo, prioridade, titulo, detalhe, link, data, obra) as (
    -- Proposta emitida que não saiu daqui
    select 'proposta_enviar:' || u.versao_id, 'proposta', 2,
           case when u.numero > 1 and u.alguma_vez is not null then 'Nova versão pronta: falta enviar' else 'Proposta pronta: falta enviar' end,
           u.nome || ' · v' || u.numero, '/propostas/' || u.id, u.emitida, null::text
    from ultima u where u.enviada_em is null and u.estado = 'enviada'
    union all
    -- Cliente pediu ajuste
    select 'proposta_ajuste:' || u.versao_id, 'proposta', 1, 'Cliente pediu ajuste na proposta', u.nome, '/propostas/' || u.id,
           (select (max(e.em) at time zone 'America/Sao_Paulo')::date from proposta_evento e where e.proposta_id = u.id and e.tipo = 'ajuste_pedido'), null
    from ultima u where u.estado = 'em_negociacao'
    union all
    -- Enviada e sem resposta: lembra a partir do 3º dia, até você marcar aceita ou não aceita
    select 'proposta:' || u.versao_id, 'proposta',
           case when u.validade < (select d from hoje) then 1 else 2 end,
           case when u.validade < (select d from hoje) then 'Proposta vencida sem resposta'
                else 'Sem resposta há ' || ((select d from hoje) - (u.enviada_em at time zone 'America/Sao_Paulo')::date) || ' dias' end,
           u.nome || ' · aceita ou não aceita?', '/propostas/' || u.id, (u.enviada_em at time zone 'America/Sao_Paulo')::date, null
    from ultima u
    where u.estado = 'enviada' and u.enviada_em is not null
      and (u.enviada_em < now() - interval '3 days' or u.validade < (select d from hoje))
    union all
    -- Negócio com próxima ação vencida (enquanto ainda não há proposta enviada, aceita ou encerrada)
    select 'oportunidade:' || o.id, 'comercial', case when o.proxima_acao_data < (select d from hoje) then 1 else 2 end,
           'Próxima ação comercial', coalesce(o.proxima_acao, 'Ação') || ' · ' || o.titulo, '/comercial/' || o.id, o.proxima_acao_data, null
    from oportunidade o join estado_funil ef on ef.id = o.estado_id
    where not o.arquivado and ef.tipo = 'aberto' and o.proxima_acao_data <= (select d from hoje) + 1
      and not exists (select 1 from proposta p where p.oportunidade_id = o.id and p.tipo = 'proposta'
                      and p.estado in ('enviada', 'em_negociacao', 'aprovada', 'recusada'))
    union all
    select 'nota:' || n.id, 'nota', 2, 'Nota sem classificação', coalesce(n.emitente_nome, 'Nota') || ' nº ' || coalesce(n.numero, '?'),
           '/notas/' || n.id, n.data_emissao, null
    from nota_fiscal n where n.estado = 'rascunho'
    union all
    select 'parcela:' || v.id, case when v.tipo = 'pagar' then 'pagamento' else 'recebimento' end,
           case when v.situacao = 'vencida' then 1 else 2 end,
           case when v.tipo = 'pagar' then (case when v.situacao = 'vencida' then 'Pagamento vencido' else 'Pagamento vencendo' end)
                else 'Recebimento vencido' end,
           v.codigo || ' · ' || v.descricao, '/financeiro/' || v.lancamento_id, v.vencimento, v.obra_nome
    from v_parcela v
    where not v.cancelado and v.saldo > 0
      and ((v.tipo = 'pagar' and v.vencimento <= (select d from hoje) + 7) or (v.tipo = 'receber' and v.situacao = 'vencida'))
    union all
    select 'material:' || a.material_id || ':' || a.etapa_id, 'material', 1, 'Material para etapa próxima',
           a.material || ' · ' || a.etapa_nome, '/obras/' || a.obra_id || '?aba=materiais', a.inicio, a.obra_nome
    from alertas_materiais(null) a
    union all
    select 'sem_atualizacao:' || e.id, 'obra', 2, 'Etapa sem atualização há mais de 7 dias', e.nome, '/obras/' || e.obra_id || '?aba=cronograma',
           (e.atualizado_em at time zone 'America/Sao_Paulo')::date, o.nome
    from etapa e join obra o on o.id = e.obra_id
    where e.estado = 'em_execucao' and e.atualizado_em < now() - interval '7 days' and coalesce(o.modo, 'obra') = 'obra'
      and o.status not in ('concluida_fisicamente', 'encerrada_financeiramente', 'cancelada')
      and not exists (select 1 from registro r where r.etapa_id = e.id and r.criado_em > now() - interval '7 days')
    union all
    -- Serviço aceito que não começou: a data prevista de início passou (ou, sem data, aceito há 7+ dias).
    select 'inicio:' || o.id, 'obra', 2,
           case when coalesce(o.modo, 'obra') = 'escritorio' then 'Serviço aceito ainda não iniciado' else 'Obra aceita ainda não iniciada' end,
           case when o.data_inicio is not null then 'Início previsto em ' || to_char(o.data_inicio, 'DD/MM/YYYY') || '. Toque em Iniciar ou ajuste a data.'
                else 'Aceita há ' || ((select d from hoje) - (o.criado_em at time zone 'America/Sao_Paulo')::date) || ' dias. Toque em Iniciar ou ajuste a data.' end,
           '/obras/' || o.id, coalesce(o.data_inicio, (o.criado_em at time zone 'America/Sao_Paulo')::date), o.nome
    from obra o
    where not o.arquivado and o.status in ('aprovada', 'contratada')
      and (o.data_inicio < (select d from hoje) or (o.data_inicio is null and o.criado_em < now() - interval '7 days'))
    union all
    select 'pendencia:' || p.id, case when p.tipo = 'decisao_cliente' then 'decisao' else 'pendencia' end,
           case when p.prioridade = 'alta' or p.prazo < (select d from hoje) then 1 when p.tipo = 'decisao_cliente' then 2 else 3 end,
           case when p.tipo = 'decisao_cliente' then 'Decisão aguardando cliente' else 'Pendência de obra' end,
           p.titulo, '/obras/' || p.obra_id || '?aba=diario', p.prazo, o.nome
    from pendencia p join obra o on o.id = p.obra_id where p.estado = 'aberta'
    union all
    select 'portal:' || c.id, 'portal', 2, 'Mensagem do cliente sem resposta', left(c.texto, 90), '/obras/' || c.obra_id || '?aba=portal',
           (c.criado_em at time zone 'America/Sao_Paulo')::date, o.nome
    from portal_comentario c join obra o on o.id = c.obra_id where c.estado = 'aberto'
    union all
    select 'contrato:' || k.id, 'documento', 2, 'Contrato em rascunho', k.codigo || coalesce(' · faltam ' || jsonb_array_length(k.conteudo->'faltando') || ' dados', ''),
           '/obras/' || k.obra_id || '?aba=contrato', (k.criado_em at time zone 'America/Sao_Paulo')::date, o.nome
    from contrato k join obra o on o.id = k.obra_id where k.estado = 'rascunho' and o.status <> 'cancelada'
    union all
    select 'ficha:' || f.id, 'documento', 3, 'Ficha de execução aguardando liberação', s.nome || ' · revisão ' || f.revisao,
           '/obras/' || f.obra_id || '?aba=fichas', (f.criado_em at time zone 'America/Sao_Paulo')::date, o.nome
    from ficha f join servico s on s.id = f.servico_id join obra o on o.id = f.obra_id where f.estado = 'rascunho'
    union all
    select 'empresa:registro', 'documento', 3, 'Conferir o registro profissional', coalesce(e.registro_profissional, 'CREA') || ' ainda não conferido',
           '/configuracoes', null::date, null
    from empresa e where not e.registro_conferido and eh_admin()
    union all
    select 'empresa:cnpj', 'documento', 3, 'Completar CNPJ e endereço da empresa', 'Aparecem como “[a definir]” em contratos', '/configuracoes', null::date, null
    from empresa e where (e.cnpj is null or e.endereco is null) and eh_admin()
  )
  select i.* from itens i
  where not exists (select 1 from aviso_dispensado a where a.usuario_id = auth.uid() and a.chave = i.chave
                    and (a.ate is null or a.ate >= (select d from hoje)))
  order by i.prioridade, i.data nulls last
$$;
