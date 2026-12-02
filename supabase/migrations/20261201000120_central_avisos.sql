-- Central de avisos: os avisos passam a ficar guardados no banco, com sino no sistema
-- (computador e celular), e o envio push deixa de depender só do GitHub.
--
-- Antes: os avisos só existiam como notificação push, geradas pela função "avisos" quando o
-- GitHub chamava (a cada 15 min, com atrasos de horas e sem garantia). Sem aparelho com
-- push ligado, nada aparecia em lugar nenhum. Recebível só aparecia depois de vencido.
--
-- Agora:
-- 1. Tabela aviso: cada aviso gerado fica guardado (sino do sistema, lido/não lido).
-- 2. avisos_gerar(): junta a agenda (resumo, lembretes, atrasos), os recebimentos e contas
--    que vencem em breve e os aceites de proposta. Cada aviso sai uma vez só.
-- 3. O próprio banco (pg_cron) gera os avisos a cada 5 minutos e chama a função de push.
--    O GitHub continua como reserva. Abrir o sistema também gera os avisos na hora.
-- Nenhum dado existente é alterado ou apagado.

create table if not exists public.aviso (
  id bigint generated always as identity primary key,
  chave text not null unique,
  tipo text not null default 'agenda' check (tipo in ('agenda', 'resumo', 'lembrete', 'atraso', 'receber', 'pagar', 'aceite', 'proposta', 'chamado', 'sistema')),
  titulo text not null,
  corpo text,
  url text,
  criado_em timestamptz not null default now(),
  lido_em timestamptz,
  push_em timestamptz
);
create index if not exists aviso_criado on public.aviso (criado_em desc);
create index if not exists aviso_push_pendente on public.aviso (criado_em) where push_em is null;
alter table public.aviso enable row level security;
drop policy if exists aviso_ver on public.aviso;
create policy aviso_ver on public.aviso for select to authenticated using (eh_equipe_adm());
revoke all on public.aviso from anon, authenticated;
grant select on public.aviso to authenticated;

-- Quantos dias antes do vencimento avisar de recebimentos e contas (0 = só no dia).
alter table public.agenda_config add column if not exists avisar_vencimento_dias integer not null default 3
  check (avisar_vencimento_dias between 0 and 30);
alter table public.agenda_config add column if not exists avisar_vencimentos boolean not null default true;

-- Aceites que já viraram push no modelo antigo não se repetem.
insert into public.agenda_avisado (chave)
select 'aceite:' || evento_id from public.push_avisado on conflict do nothing;

-- Gera os avisos novos e guarda na central. Devolve quantos entraram.
create or replace function public.avisos_gerar(p_agora timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare
  cfg agenda_config; v_local timestamp := p_agora at time zone 'America/Sao_Paulo'; v_hoje date := v_local::date;
  v_hora int := extract(hour from v_local); v_n int := 0; v_k int; r record;
begin
  -- Uma geração por vez (o cron, o GitHub e a tela podem chamar juntos).
  if not pg_try_advisory_xact_lock(hashtext('avisos_gerar')) then return 0; end if;
  select * into cfg from agenda_config where id = 1;

  -- 1. Agenda: lembretes, resumo do dia e atrasos (regras já existentes).
  insert into aviso (chave, tipo, titulo, corpo, url)
  select a.chave,
         case when a.chave like 'resumo:%' then 'resumo' when a.chave like 'lembrete:%' then 'lembrete'
              when a.chave like 'atraso%' then 'atraso' else 'agenda' end,
         a.titulo, a.corpo, a.url
  from agenda_avisos_a_enviar(p_agora) a
  on conflict (chave) do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- 2. Recebimentos e contas que vencem em breve (dentro do horário do resumo).
  if coalesce(cfg.avisar_vencimentos, true) and v_hora >= coalesce(cfg.resumo_hora, 7) and v_hora < 22 then
    for r in
      select p.id, p.tipo, p.saldo, p.vencimento, p.descricao, p.pessoa_nome, p.lancamento_id, p.obra_id,
             (p.vencimento - v_hoje) as faltam
      from v_parcela p
      where p.situacao in ('aberta', 'parcial') and not p.cancelado and p.saldo > 0
        and (p.vencimento = v_hoje or p.vencimento = v_hoje + coalesce(cfg.avisar_vencimento_dias, 3))
    loop
      insert into aviso (chave, tipo, titulo, corpo, url)
      values ('vence:' || r.id || ':' || r.vencimento || ':' || r.faltam,
              r.tipo::text,
              case when r.tipo = 'receber' then
                     case when r.faltam = 0 then 'Recebimento hoje: ' else 'Recebimento em ' || r.faltam || ' dia(s): ' end
                   else case when r.faltam = 0 then 'Conta vence hoje: ' else 'Conta vence em ' || r.faltam || ' dia(s): ' end
              end || brl(r.saldo),
              r.descricao || coalesce(' · ' || r.pessoa_nome, '') || ' · vence ' || to_char(r.vencimento, 'DD/MM'),
              case when r.tipo = 'receber' and r.obra_id is not null then '/recebimentos' else '/financeiro/' || r.lancamento_id end)
      on conflict (chave) do nothing;
      get diagnostics v_k = row_count; v_n := v_n + v_k;
    end loop;
  end if;

  -- 3. Propostas aceitas e aditivos (últimos 2 dias), um aviso por aceite.
  for r in
    select e.id, e.proposta_id, e.versao_id, e.nome, p.codigo, p.titulo, p.tipo, v.valor_total
    from proposta_evento e
    left join proposta p on p.id = e.proposta_id
    left join proposta_versao v on v.id = e.versao_id
    where e.tipo = 'aceita' and e.em >= p_agora - interval '2 days'
      and not exists (select 1 from agenda_avisado x where x.chave = 'aceite:' || e.id)
    order by e.em
  loop
    insert into agenda_avisado (chave) values ('aceite:' || r.id) on conflict do nothing;
    insert into aviso (chave, tipo, titulo, corpo, url)
    values ('aceite:' || r.id, 'aceite',
            case when r.tipo = 'aditivo' then 'Aditivo aceito' else 'Proposta aceita' end,
            coalesce(nullif(trim(r.nome), ''), 'O cliente') || ' aceitou '
              || coalesce(r.codigo || ' · ' || r.titulo, 'uma proposta')
              || case when coalesce(r.valor_total, 0) > 0 then ' (' || brl(r.valor_total) || ')' else '' end || '.',
            case when r.proposta_id is not null then '/propostas/' || r.proposta_id else '/propostas' end)
    on conflict (chave) do nothing;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
  end loop;

  return v_n;
end $$;
revoke execute on function public.avisos_gerar(timestamptz) from public, anon, authenticated;
grant execute on function public.avisos_gerar(timestamptz) to service_role;

-- A tela chama ao abrir: gera o que estiver na hora (sem esperar o relógio do servidor).
create or replace function public.avisos_atualizar()
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not eh_equipe_adm() then return 0; end if;
  return avisos_gerar(now());
end $$;
revoke execute on function public.avisos_atualizar() from public, anon;
grant execute on function public.avisos_atualizar() to authenticated;

-- Marcar como lido (um, vários ou todos).
create or replace function public.avisos_marcar_lidos(p_ids bigint[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not eh_equipe_adm() then raise exception 'Sem permissão.'; end if;
  update aviso set lido_em = now() where lido_em is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.avisos_marcar_lidos(bigint[]) from public, anon;
grant execute on function public.avisos_marcar_lidos(bigint[]) to authenticated;

-- Para a função de push: avisos ainda não enviados (das últimas 24 h) e a marcação de enviados.
create or replace function public.avisos_para_push()
returns setof aviso language sql security definer set search_path = public as $$
  select * from aviso where push_em is null and criado_em > now() - interval '24 hours' order by id limit 30
$$;
revoke execute on function public.avisos_para_push() from public, anon, authenticated;
grant execute on function public.avisos_para_push() to service_role;

-- O banco toca o relógio sozinho (pg_cron + pg_net, inclusos no Supabase grátis).
-- Se as extensões não existirem (banco de teste), segue sem o relógio: o GitHub e a tela cobrem.
do $$
begin
  begin
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
  exception when others then
    raise notice 'pg_cron/pg_net indisponível aqui (%); os avisos seguem pelo GitHub e pela tela.', sqlerrm;
    return;
  end;
  begin
    perform cron.unschedule(jobid) from cron.job where jobname in ('rosae-avisos-gerar', 'rosae-avisos-push');
    perform cron.schedule('rosae-avisos-gerar', '*/5 * * * *', 'select public.avisos_gerar()');
    -- A função "avisos" envia o push dos avisos novos. Endereço público do projeto (o mesmo de src/config.publico.json).
    perform cron.schedule('rosae-avisos-push', '1-59/5 * * * *', $c$
      select net.http_post(
        url := 'https://fpezqjpvzmybmlqcfjvl.supabase.co/functions/v1/avisos',
        headers := '{"content-type": "application/json"}'::jsonb,
        body := '{"acao": "push"}'::jsonb,
        timeout_milliseconds := 20000)
    $c$);
  exception when others then
    raise notice 'Não consegui agendar os avisos no banco (%); seguem pelo GitHub e pela tela.', sqlerrm;
  end;
end $$;
