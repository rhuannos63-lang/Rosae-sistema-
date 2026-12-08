-- Proposta que nunca saiu daqui fica "Em preparação" (pedido do Rhuann em 2026-12-08).
-- Emitir uma versão (para conferir o PDF, por exemplo) não é enviar: até haver um envio
-- (e-mail, WhatsApp, "Já enviei por outro caminho") ou o cliente abrir/responder pelo link,
-- a proposta conta como em preparação, e o negócio fica em "Proposta em preparação".
-- Nada é apagado; enviadas, aceitas e não aceitas não mudam.

alter table public.proposta add column if not exists enviada_em timestamptz;
comment on column public.proposta.enviada_em is 'Primeiro envio ao cliente (ou primeira abertura/resposta pelo link). Nulo = em preparação.';

create or replace function public.proposta_marcar_enviada()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tipo in ('enviada_email', 'enviada_whatsapp', 'visualizada', 'ajuste_pedido', 'aceita', 'recusada', 'aceite_registrado') then
    perform set_config('rosae.so_nome', 'sim', true);
    update proposta set enviada_em = new.em where id = new.proposta_id and enviada_em is null;
    perform set_config('rosae.so_nome', '', true);
  end if;
  return null;
end $$;
drop trigger if exists proposta_evento_enviada on public.proposta_evento;
create trigger proposta_evento_enviada after insert on public.proposta_evento
  for each row execute function public.proposta_marcar_enviada();

-- Existentes: a data do primeiro envio registrado.
select set_config('rosae.so_nome', 'sim', false);
update public.proposta p set enviada_em = x.em
  from (select proposta_id, min(em) as em from public.proposta_evento
        where tipo in ('enviada_email', 'enviada_whatsapp', 'visualizada', 'ajuste_pedido', 'aceita', 'recusada', 'aceite_registrado')
        group by proposta_id) x
 where x.proposta_id = p.id and p.enviada_em is null;
-- Aceitas sem nenhum evento (dados antigos) contam como enviadas.
update public.proposta set enviada_em = coalesce(aprovada_em, atualizado_em) where estado = 'aprovada' and enviada_em is null;
select set_config('rosae.so_nome', '', false);

-- Situação: emitida e nunca enviada = rascunho ("Em preparação").
create or replace function public.situacao_proposta(p public.proposta)
returns text language sql stable set search_path = public as $$
  with ve as (
    select max(numero) filter (where emitida) as ultima_emitida, max(numero) as ultima
    from proposta_versao where proposta_id = p.id
  ), val as (
    select v.validade from proposta_versao v, ve where v.proposta_id = p.id and v.numero = ve.ultima_emitida
  )
  select case
    when p.estado = 'arquivada' then 'arquivada'
    when p.estado = 'aprovada' then 'aprovada'
    when p.estado = 'recusada' or exists (
      select 1 from oportunidade o join estado_funil e on e.id = o.estado_id where o.id = p.oportunidade_id and e.tipo = 'perdido'
    ) then 'recusada'
    when (select ultima_emitida from ve) is null then 'rascunho'
    when p.enviada_em is null then 'rascunho'
    when (select ultima from ve) > (select ultima_emitida from ve) then 'revisando'
    when p.estado = 'em_negociacao' then 'ajuste'
    when (select validade from val) < (now() at time zone 'America/Sao_Paulo')::date then 'vencida'
    else 'aguardando'
  end
$$;

-- Negócios cuja proposta ainda não saiu: "Proposta em preparação" (quem estava em "Proposta enviada").
update public.oportunidade o set estado_id = estado_funil_id('Proposta em preparação'), estado_desde = now()
 where o.estado_id = estado_funil_id('Proposta enviada')
   and exists (select 1 from proposta p where p.oportunidade_id = o.id and p.tipo = 'proposta' and p.estado in ('rascunho', 'enviada'))
   and not exists (select 1 from proposta p where p.oportunidade_id = o.id and p.tipo = 'proposta' and p.enviada_em is not null);
