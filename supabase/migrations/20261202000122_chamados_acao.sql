-- Chamados (pendências de obra) com ação e resolução registradas.
--
-- Antes: a pendência só tinha "aberta/resolvida/cancelada" e um texto de resolução pedido
-- numa caixinha do navegador. Não dava para dizer o que vai ser feito, nem registrar o que
-- foi feito quando a tentativa não resolveu.
--
-- Agora:
-- 1. pendencia.acao: a próxima ação combinada (o que vai ser feito e por quem).
-- 2. pendencia_andamento: cada tentativa fica registrada, com o que foi feito e se resolveu.
-- 3. chamado_registrar(): registra o que foi feito, resolve ou mantém aberto com nova ação.
-- 4. Chamados que vencem hoje ou estão atrasados entram na central de avisos (sino).
-- Só acrescenta colunas e tabelas: nenhum dado existente é alterado ou apagado.

alter table public.pendencia add column if not exists acao text;

create table if not exists public.pendencia_andamento (
  id bigint generated always as identity primary key,
  pendencia_id uuid not null references public.pendencia (id) on delete cascade,
  feito text not null check (length(trim(feito)) > 0),
  resolveu boolean not null default false,
  proxima_acao text,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now()
);
create index if not exists pendencia_andamento_idx on public.pendencia_andamento (pendencia_id, criado_em desc);
alter table public.pendencia_andamento enable row level security;
drop policy if exists pendencia_andamento_ler on public.pendencia_andamento;
create policy pendencia_andamento_ler on public.pendencia_andamento for select to authenticated
  using (exists (select 1 from pendencia p where p.id = pendencia_id));
revoke all on public.pendencia_andamento from anon, authenticated;
grant select on public.pendencia_andamento to authenticated;

-- Registra o que foi feito. Resolveu: fecha o chamado. Não resolveu: continua aberto,
-- com a próxima ação (se informada). Roda com as permissões de quem chama (RLS da pendência).
create or replace function public.chamado_registrar(p_id uuid, p_feito text, p_resolveu boolean, p_proxima_acao text default null, p_prazo date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v pendencia;
begin
  if not (eh_equipe_adm() or meu_papel() = 'campo') then raise exception 'Sem permissão.'; end if;
  select * into v from pendencia where id = p_id for update;
  if v.id is null then raise exception 'Chamado não encontrado.'; end if;
  if not (eh_equipe_adm() or membro_da_obra(v.obra_id)) then raise exception 'Sem permissão.'; end if;
  if length(trim(coalesce(p_feito, ''))) = 0 then raise exception 'Conte o que foi feito.'; end if;
  if v.estado <> 'aberta' then raise exception 'Este chamado já foi encerrado. Reabra antes de registrar.'; end if;

  insert into pendencia_andamento (pendencia_id, feito, resolveu, proxima_acao)
  values (p_id, trim(p_feito), coalesce(p_resolveu, false), nullif(trim(coalesce(p_proxima_acao, '')), ''));

  if coalesce(p_resolveu, false) then
    update pendencia set estado = 'resolvida', resolucao = trim(p_feito) where id = p_id;
  else
    update pendencia set acao = coalesce(nullif(trim(coalesce(p_proxima_acao, '')), ''), acao),
                         prazo = coalesce(p_prazo, prazo)
    where id = p_id;
  end if;
  return jsonb_build_object('id', p_id, 'resolvida', coalesce(p_resolveu, false));
end $$;
revoke execute on function public.chamado_registrar(uuid, text, boolean, text, date) from public, anon;
grant execute on function public.chamado_registrar(uuid, text, boolean, text, date) to authenticated;

-- Avisos de chamados: vence hoje ou atrasado (um aviso por chamado por dia).
create or replace function public.avisos_chamados(p_agora timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare v_hoje date := (p_agora at time zone 'America/Sao_Paulo')::date; v_n int;
begin
  insert into aviso (chave, tipo, titulo, corpo, url)
  select 'chamado:' || p.id || ':' || v_hoje, 'chamado',
         case when p.prazo < v_hoje then 'Chamado atrasado: ' else 'Chamado vence hoje: ' end || p.titulo,
         o.nome || coalesce(' · próxima ação: ' || p.acao, '') || ' · prazo ' || to_char(p.prazo, 'DD/MM'),
         '/pendencias?aba=chamados'
  from pendencia p join obra o on o.id = p.obra_id
  where p.estado = 'aberta' and p.prazo is not null and p.prazo <= v_hoje and p.prazo >= v_hoje - 30
  on conflict (chave) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.avisos_chamados(timestamptz) from public, anon, authenticated;
grant execute on function public.avisos_chamados(timestamptz) to service_role;

-- Liga os chamados à geração de avisos que o relógio do banco e a tela já chamam.
-- (A geração original continua igual; só soma os chamados, depois do horário do resumo.)
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'avisos_gerar_base' and pronamespace = 'public'::regnamespace) then
    alter function public.avisos_gerar(timestamptz) rename to avisos_gerar_base;
  end if;
end $$;
revoke execute on function public.avisos_gerar_base(timestamptz) from public, anon, authenticated;

create or replace function public.avisos_gerar(p_agora timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare v_n int; v_hora int := extract(hour from p_agora at time zone 'America/Sao_Paulo'); cfg agenda_config;
begin
  v_n := avisos_gerar_base(p_agora);
  select * into cfg from agenda_config where id = 1;
  if v_hora >= coalesce(cfg.resumo_hora, 7) and v_hora < 22 then
    v_n := v_n + avisos_chamados(p_agora);
  end if;
  return v_n;
end $$;
revoke execute on function public.avisos_gerar(timestamptz) from public, anon, authenticated;
grant execute on function public.avisos_gerar(timestamptz) to service_role;
