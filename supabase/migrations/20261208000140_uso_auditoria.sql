-- Auditoria contínua (2026-12-08): o sistema passa a contar, por dia, as telas abertas e os
-- erros que aparecem no navegador. Nada aqui apaga ou muda dados existentes.
-- O resumo semanal (supabase/auditoria/resumo.sql) lê estas tabelas com funções temporárias,
-- sem criar nada permanente no banco.

create table if not exists public.uso_diario (
  dia date not null default (now() at time zone 'America/Sao_Paulo')::date,
  usuario_id uuid not null,
  rota text not null,
  visitas integer not null default 1,
  primary key (dia, usuario_id, rota)
);
alter table public.uso_diario enable row level security;
drop policy if exists uso_diario_admin on public.uso_diario;
create policy uso_diario_admin on public.uso_diario for select to authenticated using (public.eh_admin());
grant select on public.uso_diario to authenticated;

create table if not exists public.erro_cliente (
  dia date not null default (now() at time zone 'America/Sao_Paulo')::date,
  assinatura text not null,
  rota text,
  mensagem text not null,
  pilha text,
  navegador text,
  vezes integer not null default 1,
  primeiro_em timestamptz not null default now(),
  ultimo_em timestamptz not null default now(),
  primary key (dia, assinatura)
);
alter table public.erro_cliente enable row level security;
drop policy if exists erro_cliente_admin on public.erro_cliente;
create policy erro_cliente_admin on public.erro_cliente for select to authenticated using (public.eh_admin());
grant select on public.erro_cliente to authenticated;

-- Rota sem ids: /obras/0b6f…/financeiro → /obras/:id/financeiro (agrupa e não guarda dados).
create or replace function public.rota_normalizada(p text)
returns text language sql immutable as $$
  select left(regexp_replace(regexp_replace(regexp_replace(split_part(coalesce(p, ''), '#', 1),
    '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'gi'),
    '/[A-Za-z0-9_-]{20,}', '/:token', 'g'),
    '/[0-9]+(/|$)', '/:n\1', 'g'), 160)
$$;

create or replace function public.registrar_uso(p_rota text)
returns void language plpgsql security definer set search_path = public as $$
declare v_rota text := public.rota_normalizada(p_rota);
begin
  if auth.uid() is null or v_rota = '' then return; end if;
  insert into uso_diario (usuario_id, rota) values (auth.uid(), v_rota)
  on conflict (dia, usuario_id, rota) do update set visitas = uso_diario.visitas + 1;
end $$;
revoke all on function public.registrar_uso(text) from public, anon;
grant execute on function public.registrar_uso(text) to authenticated;

-- Aceita também de quem não entrou (portal, proposta e contrato públicos), com limite por dia.
create or replace function public.registrar_erro(p_rota text, p_mensagem text, p_pilha text default null, p_navegador text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_msg text := left(coalesce(nullif(trim(p_mensagem), ''), 'erro sem mensagem'), 500);
  v_rota text := public.rota_normalizada(p_rota);
  v_ass text := md5(v_rota || '|' || v_msg);
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if (select count(*) from erro_cliente where dia = v_hoje) >= 300
     and not exists (select 1 from erro_cliente where dia = v_hoje and assinatura = v_ass) then
    return;
  end if;
  insert into erro_cliente (assinatura, rota, mensagem, pilha, navegador)
  values (v_ass, v_rota, v_msg, left(p_pilha, 2000), left(p_navegador, 200))
  on conflict (dia, assinatura) do update set vezes = least(erro_cliente.vezes + 1, 1000000), ultimo_em = now();
end $$;
revoke all on function public.registrar_erro(text, text, text, text) from public;
grant execute on function public.registrar_erro(text, text, text, text) to anon, authenticated;
