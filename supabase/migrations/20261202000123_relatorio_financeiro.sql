-- Relatórios financeiros num só lugar (somente leitura, nada é alterado ou apagado).
-- relatorio_financeiro(inicio, fim) devolve, por regime de caixa:
--   meses: entradas e saídas de cada mês por grupo (receita, custo de obra, despesa, retirada);
--   categorias: total de cada categoria no período;
--   obras: recebido, pago, resultado, a receber e a pagar de cada obra;
--   idade: a receber e a pagar em aberto pela idade do vencimento (a vencer, 1-30, 31-60, 61-90, +90);
--   clientes: quem mais deve (a receber em aberto por cliente).

create or replace function public.relatorio_financeiro(p_inicio date, p_fim date)
returns jsonb language plpgsql stable set search_path = public as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not tem_financeiro() then raise exception 'Sem permissão.'; end if;
  if p_inicio is null or p_fim is null or p_fim < p_inicio then raise exception 'Período inválido.'; end if;
  if p_fim - p_inicio > 1100 then raise exception 'Escolha um período de até 3 anos.'; end if;

  return jsonb_build_object(
    'periodo', jsonb_build_object('inicio', p_inicio, 'fim', p_fim, 'hoje', v_hoje),
    'meses', coalesce((
      select jsonb_agg(x order by x->>'mes') from (
        select jsonb_build_object(
          'mes', to_char(m.mes, 'YYYY-MM-DD'),
          'receitas', coalesce(sum(v.valor_assinado) filter (where v.categoria_natureza in ('receita_servico', 'reembolso_cliente')), 0),
          'outras_entradas', coalesce(sum(v.valor_assinado) filter (where v.categoria_natureza in ('rendimento', 'aporte', 'outras_entradas')), 0),
          'custos_obra', coalesce(-sum(v.valor_assinado) filter (where v.categoria_natureza in ('custo_material', 'custo_mao_obra', 'custo_outros')), 0),
          'despesas', coalesce(-sum(v.valor_assinado) filter (where v.categoria_natureza in ('despesa_empresa', 'tributo', 'outras_saidas')), 0),
          'retiradas', coalesce(-sum(v.valor_assinado) filter (where v.categoria_natureza in ('pro_labore', 'retirada')), 0)
        ) x
        from generate_series(date_trunc('month', p_inicio)::date, date_trunc('month', p_fim)::date, interval '1 month') m(mes)
        left join v_movimento v on date_trunc('month', v.data) = m.mes and v.data between p_inicio and p_fim
          and v.categoria_natureza <> 'transferencia'
        group by m.mes
      ) s), '[]'::jsonb),
    'categorias', coalesce((
      select jsonb_agg(jsonb_build_object('categoria', categoria_nome, 'natureza', categoria_natureza, 'total', total) order by abs(total) desc)
      from (select categoria_nome, categoria_natureza, sum(valor_assinado) total from v_movimento
            where data between p_inicio and p_fim and categoria_natureza <> 'transferencia'
            group by 1, 2 having sum(valor_assinado) <> 0) c), '[]'::jsonb),
    'obras', coalesce((
      select jsonb_agg(jsonb_build_object('obra_id', o.id, 'codigo', o.codigo, 'nome', o.nome, 'status', o.status,
               'recebido', coalesce(mv.recebido, 0), 'pago', coalesce(mv.pago, 0),
               'resultado', coalesce(mv.recebido, 0) - coalesce(mv.pago, 0),
               'a_receber', coalesce(pa.a_receber, 0), 'a_pagar', coalesce(pa.a_pagar, 0))
             order by coalesce(mv.recebido, 0) desc, o.codigo)
      from obra o
      left join (select obra_id,
                        sum(valor_assinado) filter (where valor_assinado > 0) recebido,
                        -sum(valor_assinado) filter (where valor_assinado < 0) pago
                 from v_movimento where data between p_inicio and p_fim and obra_id is not null and categoria_natureza <> 'transferencia'
                 group by obra_id) mv on mv.obra_id = o.id
      left join (select obra_id,
                        sum(saldo) filter (where tipo = 'receber') a_receber,
                        sum(saldo) filter (where tipo = 'pagar') a_pagar
                 from v_parcela where obra_id is not null and situacao in ('aberta', 'parcial', 'vencida') and not cancelado
                 group by obra_id) pa on pa.obra_id = o.id
      where mv.obra_id is not null or pa.obra_id is not null), '[]'::jsonb),
    'idade', (
      select jsonb_object_agg(tipo, faixas) from (
        select tipo::text, jsonb_build_object(
          'a_vencer', coalesce(sum(saldo) filter (where vencimento >= v_hoje), 0),
          'd1_30', coalesce(sum(saldo) filter (where v_hoje - vencimento between 1 and 30), 0),
          'd31_60', coalesce(sum(saldo) filter (where v_hoje - vencimento between 31 and 60), 0),
          'd61_90', coalesce(sum(saldo) filter (where v_hoje - vencimento between 61 and 90), 0),
          'd90', coalesce(sum(saldo) filter (where v_hoje - vencimento > 90), 0)) faixas
        from v_parcela where situacao in ('aberta', 'parcial', 'vencida') and not cancelado
        group by tipo) i),
    'clientes', coalesce((
      select jsonb_agg(jsonb_build_object('pessoa_id', pessoa_id, 'nome', nome, 'aberto', aberto, 'vencido', vencido) order by aberto desc)
      from (select pessoa_id, coalesce(pessoa_nome, 'Sem cliente') nome, sum(saldo) aberto,
                   coalesce(sum(saldo) filter (where vencimento < v_hoje), 0) vencido
            from v_parcela where tipo = 'receber' and situacao in ('aberta', 'parcial', 'vencida') and not cancelado
            group by 1, 2 order by 3 desc limit 15) c), '[]'::jsonb)
  );
end $$;
revoke execute on function public.relatorio_financeiro(date, date) from public, anon;
grant execute on function public.relatorio_financeiro(date, date) to authenticated;
