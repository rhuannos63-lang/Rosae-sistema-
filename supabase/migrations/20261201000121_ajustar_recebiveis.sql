-- Recebíveis editáveis: quando a negociação muda, o Rhuann ajusta o contrato num passo só:
-- valor total combinado, quanto já recebeu (o que faltar registrar entra como recebimento) e
-- as parcelas que ainda vão entrar (quantas, valores e datas).
--
-- Nada é apagado: a previsão anterior fica guardada em recebivel_ajuste (antes e depois),
-- lançamentos sem nada recebido são cancelados com o motivo (continuam no histórico) e os
-- recebimentos já registrados nunca mudam. Parcelas pagas em parte só podem descer até o
-- que já foi recebido.

alter table public.obra_financeiro add column if not exists fechado_ajustado numeric(14,2) check (fechado_ajustado is null or fechado_ajustado >= 0);
alter table public.obra_financeiro add column if not exists fechado_ajustado_em timestamptz;

create table if not exists public.recebivel_ajuste (
  id uuid primary key default gen_random_uuid(),
  obra_id uuid not null references public.obra (id) on delete cascade,
  motivo text,
  total_antes numeric(14,2),
  total_depois numeric(14,2) not null,
  recebido numeric(14,2) not null,
  antes jsonb not null default '[]',
  depois jsonb not null default '[]',
  lancamento_id uuid references public.lancamento (id),
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
create index if not exists recebivel_ajuste_obra on public.recebivel_ajuste (obra_id, criado_em desc);
alter table public.recebivel_ajuste enable row level security;
drop policy if exists recebivel_ajuste_ver on public.recebivel_ajuste;
create policy recebivel_ajuste_ver on public.recebivel_ajuste for select to authenticated using (tem_financeiro());
revoke all on public.recebivel_ajuste from anon, authenticated;
grant select on public.recebivel_ajuste to authenticated;

-- Parcela com recebimento: no ajuste (e só nele) pode descer até o que já foi recebido.
create or replace function public.parcela_protegida()
returns trigger language plpgsql as $$
begin
  if exists (select 1 from movimento where parcela_id = old.id) then
    if tg_op = 'UPDATE' and current_setting('rosae.ajustando_receber', true) = '1'
       and new.lancamento_id = old.lancamento_id and new.valor <= old.valor
       and new.valor >= (select pago from v_parcela_interna where id = old.id) then
      return new;
    end if;
    if tg_op = 'DELETE' or new.valor <> old.valor or new.lancamento_id <> old.lancamento_id then
      raise exception 'Parcela com pagamento/recebimento registrado não pode mudar de valor nem ser removida.';
    end if;
  end if;
  return coalesce(new, old);
end $$;

create or replace function public.lancamento_validar()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_tipo_cat public.tipo_conta;
begin
  select tipo into v_tipo_cat from categoria where id = new.categoria_id;
  if v_tipo_cat is distinct from new.tipo then
    raise exception 'A categoria escolhida não é do tipo %.', new.tipo;
  end if;
  if new.servico_id is not null
     and (select obra_id from servico where id = new.servico_id) is distinct from new.obra_id then
    raise exception 'O serviço precisa ser da obra escolhida.';
  end if;
  if tg_op = 'INSERT' then
    if new.codigo is null then
      new.codigo := case new.tipo when 'receber' then 'CR-' else 'CP-' end
                    || lpad(proximo_numero('lancamento-' || new.tipo)::text, 6, '0');
    end if;
  else
    if new.tipo <> old.tipo then
      raise exception 'Não é possível trocar entre a receber e a pagar. Cancele e crie outro.';
    end if;
    if old.cancelado and new.cancelado is false then
      raise exception 'Lançamento cancelado não pode ser reaberto. Crie um novo.';
    end if;
    if new.cancelado and not old.cancelado then
      if exists (select 1 from v_parcela_interna where lancamento_id = new.id and pago <> 0) then
        raise exception 'Há valores pagos/recebidos neste lançamento. Estorne os movimentos antes de cancelar.';
      end if;
      new.cancelado_em := now();
    end if;
    if new.valor_total <> old.valor_total
       and exists (select 1 from movimento m join parcela p on p.id = m.parcela_id where p.lancamento_id = new.id)
       and not (current_setting('rosae.ajustando_receber', true) = '1' and new.valor_total < old.valor_total
                and new.valor_total >= (select coalesce(sum(pago), 0) from v_parcela_interna where lancamento_id = new.id)) then
      raise exception 'O valor não pode mudar depois de haver pagamento/recebimento. Estorne ou crie um lançamento complementar.';
    end if;
  end if;
  return new;
end $$;

-- Situação atual do que a obra tem a receber (para abrir a janela de ajuste já preenchida).
create or replace function public.recebiveis_da_obra(p_obra uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not tem_financeiro() then raise exception 'Sem permissão para o financeiro.'; end if;
  return jsonb_build_object(
    'recebido', (select coalesce(sum(i.pago), 0) from parcela pa join lancamento l on l.id = pa.lancamento_id join v_parcela_interna i on i.id = pa.id
                 where l.obra_id = p_obra and l.tipo = 'receber' and not l.cancelado),
    'abertas', coalesce((select jsonb_agg(jsonb_build_object('id', pa.id, 'valor', pa.valor - coalesce(i.pago, 0), 'vencimento', pa.vencimento, 'descricao', l.descricao) order by pa.vencimento, pa.numero)
                 from parcela pa join lancamento l on l.id = pa.lancamento_id left join v_parcela_interna i on i.id = pa.id
                 where l.obra_id = p_obra and l.tipo = 'receber' and not l.cancelado and pa.valor - coalesce(i.pago, 0) > 0), '[]'),
    'ajustes', coalesce((select jsonb_agg(jsonb_build_object('em', a.criado_em, 'motivo', a.motivo, 'antes', a.total_antes, 'depois', a.total_depois) order by a.criado_em desc)
                 from recebivel_ajuste a where a.obra_id = p_obra), '[]'));
end $$;
revoke execute on function public.recebiveis_da_obra(uuid) from public, anon;
grant execute on function public.recebiveis_da_obra(uuid) to authenticated;

-- Ajuste num passo. p = { total, ja_recebido, data_recebido, conta_id, parcelas: [{valor, vencimento}], motivo, chave }.
create or replace function public.ajustar_recebiveis_obra(p_obra uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o obra; v_recebido numeric(14,2); v_ja numeric(14,2) := nullif(p->>'ja_recebido', '')::numeric; v_novas numeric(14,2);
  v_total numeric(14,2) := nullif(p->>'total', '')::numeric; v_antes jsonb; v_total_antes numeric(14,2);
  v_ajuste uuid; v_lanc uuid; v_cat uuid; lr record; pr record; v_n int := 0; e jsonb; v_soma numeric(14,2); v_fator numeric;
  v_motivo text := nullif(trim(coalesce(p->>'motivo', '')), ''); v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not tem_financeiro() then raise exception 'Sem permissão para o financeiro.'; end if;
  select * into o from obra where id = p_obra for update;
  if o.id is null then raise exception 'Obra não encontrada.'; end if;
  if jsonb_typeof(coalesce(p->'parcelas', '[]')) <> 'array' then raise exception 'Parcelas inválidas.'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'parcelas', '[]')) x
             where coalesce(nullif(x->>'valor', '')::numeric, 0) <= 0 or nullif(x->>'vencimento', '') is null) then
    raise exception 'Cada parcela precisa de valor maior que zero e data.';
  end if;
  select coalesce(sum(round((x->>'valor')::numeric, 2)), 0) into v_novas from jsonb_array_elements(coalesce(p->'parcelas', '[]')) x;

  -- 1. Já recebido: o que faltar registrar entra agora como recebimento (abate a previsão antiga).
  select coalesce(sum(i.pago), 0) into v_recebido from parcela pa join lancamento l on l.id = pa.lancamento_id
    join v_parcela_interna i on i.id = pa.id where l.obra_id = p_obra and l.tipo = 'receber' and not l.cancelado;
  if v_ja is not null and v_ja < v_recebido - 0.005 then
    raise exception 'Já há % registrado como recebido nesta obra. Para diminuir, estorne o recebimento em Financeiro (o histórico do caixa não é apagado).', brl(v_recebido);
  end if;
  if v_ja is not null and v_ja > v_recebido + 0.005 then
    perform registrar_recebimento_contrato(null, p_obra, nullif(p->>'conta_id', '')::uuid, v_ja - v_recebido,
      coalesce(nullif(p->>'data_recebido', '')::date, v_hoje), coalesce(nullif(trim(p->>'descricao_recebido'), ''), 'Recebido (ajuste da negociação)'),
      coalesce(nullif(p->>'chave', ''), gen_random_uuid()::text));
    v_recebido := v_ja;
  end if;
  if v_total is not null and abs(v_total - (v_recebido + v_novas)) > 0.01 then
    raise exception 'O total combinado (%) precisa ser igual ao já recebido (%) mais as parcelas que faltam (%).', brl(v_total), brl(v_recebido), brl(v_novas);
  end if;

  -- 2. Guarda como estava.
  select coalesce(jsonb_agg(jsonb_build_object('lancamento', l2.codigo, 'parcela', pa2.numero, 'valor', pa2.valor, 'recebido', coalesce(i2.pago, 0), 'vencimento', pa2.vencimento) order by pa2.vencimento), '[]'),
         coalesce(sum(pa2.valor - coalesce(i2.pago, 0)), 0)
    into v_antes, v_total_antes
  from parcela pa2 join lancamento l2 on l2.id = pa2.lancamento_id left join v_parcela_interna i2 on i2.id = pa2.id
  where l2.obra_id = p_obra and l2.tipo = 'receber' and not l2.cancelado and pa2.valor - coalesce(i2.pago, 0) > 0;
  insert into recebivel_ajuste (obra_id, motivo, total_antes, total_depois, recebido, antes, depois)
  values (p_obra, v_motivo, v_recebido + v_total_antes, v_recebido + v_novas, v_recebido, v_antes, coalesce(p->'parcelas', '[]'))
  returning id into v_ajuste;

  -- 3. A previsão antiga sai: sem nada recebido, o lançamento é cancelado (fica no histórico);
  --    com recebimento, fica só o que já entrou.
  perform set_config('rosae.ajustando_receber', '1', true);
  for lr in select * from lancamento where obra_id = p_obra and tipo = 'receber' and not cancelado loop
    select coalesce(sum(pago), 0) into v_soma from v_parcela_interna where lancamento_id = lr.id;
    if v_soma <= 0 then
      if (select coalesce(sum(valor), 0) from parcela where lancamento_id = lr.id) > 0 then
        update lancamento set cancelado = true, cancelado_motivo = 'Negociação ajustada em ' || to_char(v_hoje, 'DD/MM/YYYY') || coalesce(': ' || v_motivo, '') where id = lr.id;
      end if;
      continue;
    end if;
    if v_soma >= lr.valor_total then continue; end if;
    v_cat := coalesce(v_cat, lr.categoria_id);
    for pr in select x.id, x.valor, coalesce(i.pago, 0) as pago from parcela x left join v_parcela_interna i on i.id = x.id where x.lancamento_id = lr.id loop
      if pr.pago <= 0 and not exists (select 1 from movimento where parcela_id = pr.id) then
        delete from parcela where id = pr.id;
      elsif pr.pago < pr.valor then
        update parcela set valor = pr.pago where id = pr.id;
      end if;
    end loop;
    -- Rateio entre obras (raro em recebíveis): acompanha o novo total na mesma proporção.
    if exists (select 1 from lancamento_rateio where lancamento_id = lr.id) then
      v_fator := v_soma / lr.valor_total;
      update lancamento_rateio set valor = round(valor * v_fator, 2) where lancamento_id = lr.id;
      update lancamento_rateio set valor = valor + (v_soma - (select sum(valor) from lancamento_rateio where lancamento_id = lr.id))
      where id = (select id from lancamento_rateio where lancamento_id = lr.id order by valor desc limit 1);
    end if;
    update lancamento set valor_total = v_soma,
      observacoes = coalesce(observacoes || E'\n', '') || 'Ajuste de ' || to_char(v_hoje, 'DD/MM/YYYY') || ': ficou só o já recebido; o restante passou para a nova previsão.'
    where id = lr.id;
  end loop;
  perform set_config('rosae.ajustando_receber', '', true);

  -- 4. A nova previsão: um lançamento com as parcelas combinadas.
  if v_novas > 0 then
    if v_cat is null then
      select l.categoria_id into v_cat from lancamento l where l.obra_id = p_obra and l.tipo = 'receber' order by l.criado_em limit 1;
    end if;
    if v_cat is null then select id into v_cat from categoria where tipo = 'receber' and natureza = 'receita_servico' and ativo order by ordem limit 1; end if;
    if v_cat is null then raise exception 'Falta uma categoria de receita ativa.'; end if;
    insert into lancamento (tipo, descricao, pessoa_id, categoria_id, escopo, obra_id, valor_total, data_competencia, documento_ref, observacoes)
    values ('receber', coalesce(o.codigo || ' · ', '') || o.nome || ' · parcelas combinadas', o.cliente_id, v_cat, 'obra', p_obra, v_novas, v_hoje,
            'ajuste:' || v_ajuste, 'Previsão refeita em ' || to_char(v_hoje, 'DD/MM/YYYY') || coalesce(': ' || v_motivo, '') || '.')
    returning id into v_lanc;
    for e in select * from jsonb_array_elements(p->'parcelas') loop
      v_n := v_n + 1;
      insert into parcela (lancamento_id, numero, valor, vencimento) values (v_lanc, v_n, round((e->>'valor')::numeric, 2), (e->>'vencimento')::date);
    end loop;
    update recebivel_ajuste set lancamento_id = v_lanc where id = v_ajuste;
  end if;

  -- 5. O total fechado passa a ser o combinado.
  insert into obra_financeiro (obra_id, modelo_contratacao, valor_contratado, fechado_ajustado, fechado_ajustado_em)
  values (p_obra, 'preco_fechado', v_recebido + v_novas, v_recebido + v_novas, now())
  on conflict (obra_id) do update set fechado_ajustado = excluded.fechado_ajustado, fechado_ajustado_em = excluded.fechado_ajustado_em;

  insert into registro (obra_id, tipo, titulo, texto)
  values (p_obra, 'sistema', 'Recebimentos ajustados',
          'Total combinado ' || brl(v_recebido + v_novas) || ' · já recebido ' || brl(v_recebido) || ' · ' || v_n || ' parcela(s) a receber'
          || coalesce('. Motivo: ' || v_motivo, '') || '. A previsão anterior ficou guardada.');

  return jsonb_build_object('ajuste_id', v_ajuste, 'recebido', v_recebido, 'a_receber', v_novas, 'parcelas', v_n, 'lancamento_id', v_lanc);
end $$;
revoke execute on function public.ajustar_recebiveis_obra(uuid, jsonb) from public, anon;
grant execute on function public.ajustar_recebiveis_obra(uuid, jsonb) to authenticated;

-- Contratos: o fechado passa a respeitar o total combinado no ajuste (mais aditivos aceitos depois dele).
create or replace function public.contratos_recebimentos()
returns jsonb language plpgsql stable set search_path = public as $$
begin
  if not tem_financeiro() then raise exception 'Sem permissão para o financeiro.'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'data_fechamento') desc nulls last, x->>'codigo') from (
    select jsonb_build_object(
      'proposta_id', p.id, 'codigo', p.codigo, 'titulo', p.titulo, 'cliente', pe.nome,
      'obra_id', ob.id, 'obra_codigo', o.codigo, 'obra_nome', o.nome,
      'data_fechamento', (p.aprovada_em at time zone 'America/Sao_Paulo')::date,
      'valor_orcamento', v.valor_total,
      'aditivos', coalesce(ad.total, 0),
      'fechado', coalesce(aj.valor + coalesce(ad.depois, 0), v.valor_total + coalesce(ad.total, 0)),
      'ajustado', aj.valor is not null,
      'recebido', coalesce(r.recebido, 0),
      'falta_receber', greatest(coalesce(aj.valor + coalesce(ad.depois, 0), v.valor_total + coalesce(ad.total, 0)) - coalesce(r.recebido, 0), 0),
      'previsto_aberto', coalesce(r.saldo, 0),
      'previsto_vencido', coalesce(r.vencido, 0),
      'ultimo_recebimento', r.ultimo) as x
    from proposta p
    join proposta_versao v on v.id = p.versao_aprovada_id
    left join pessoa pe on pe.id = p.pessoa_id
    left join lateral (select obra_da_proposta(p.id) as id) ob on true
    left join obra o on o.id = ob.id
    left join obra_financeiro f on f.obra_id = ob.id
    left join lateral (
      select sum(va.valor_total) as total, sum(va.valor_total) filter (where a.aprovada_em > f.fechado_ajustado_em) as depois
      from proposta a join proposta_versao va on va.id = a.versao_aprovada_id
      where a.estado = 'aprovada' and a.tipo = 'aditivo' and (a.proposta_origem_id = p.id)) ad on true
    left join lateral (select f.fechado_ajustado as valor where f.fechado_ajustado is not null) aj on true
    left join lateral (
      select sum(pago) as recebido, sum(saldo) as saldo, sum(saldo) filter (where situacao = 'vencida') as vencido, max(ultima_liquidacao) as ultimo
      from v_parcela where ob.id is not null and obra_id = ob.id and tipo = 'receber' and not cancelado) r on true
    where p.tipo = 'proposta' and p.estado = 'aprovada' and (o.id is null or o.status <> 'cancelada')
    union all
    select jsonb_build_object(
      'proposta_id', null, 'codigo', o.codigo, 'titulo', o.nome, 'cliente', pe.nome,
      'obra_id', o.id, 'obra_codigo', o.codigo, 'obra_nome', o.nome,
      'data_fechamento', f.data_contratacao,
      'valor_orcamento', f.valor_contratado,
      'aditivos', coalesce(ad.total, 0),
      'fechado', coalesce(f.fechado_ajustado + coalesce(ad.depois, 0), coalesce(f.valor_contratado, 0) + coalesce(ad.total, 0)),
      'ajustado', f.fechado_ajustado is not null,
      'recebido', coalesce(r.recebido, 0),
      'falta_receber', greatest(coalesce(f.fechado_ajustado + coalesce(ad.depois, 0), coalesce(f.valor_contratado, 0) + coalesce(ad.total, 0)) - coalesce(r.recebido, 0), 0),
      'previsto_aberto', coalesce(r.saldo, 0),
      'previsto_vencido', coalesce(r.vencido, 0),
      'ultimo_recebimento', r.ultimo)
    from obra o
    join obra_financeiro f on f.obra_id = o.id
    left join pessoa pe on pe.id = o.cliente_id
    left join lateral (
      select sum(va.valor_total) as total, sum(va.valor_total) filter (where a.aprovada_em > f.fechado_ajustado_em) as depois
      from proposta a join proposta_versao va on va.id = a.versao_aprovada_id
      where a.estado = 'aprovada' and a.tipo = 'aditivo' and a.obra_id = o.id) ad on true
    left join lateral (
      select sum(pago) as recebido, sum(saldo) as saldo, sum(saldo) filter (where situacao = 'vencida') as vencido, max(ultima_liquidacao) as ultimo
      from v_parcela where obra_id = o.id and tipo = 'receber' and not cancelado) r on true
    where o.proposta_versao_id is null and o.status <> 'cancelada' and coalesce(f.valor_contratado, 0) > 0
      and not exists (select 1 from proposta x where x.obra_id = o.id and x.tipo = 'proposta' and x.estado = 'aprovada')
  ) s), '[]'::jsonb);
end $$;
