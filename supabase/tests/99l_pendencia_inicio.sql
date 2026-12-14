-- Pendência "aceita ainda não iniciada" (auditoria, rodada 2, 2026-12-14).
create or replace function pg_temp.igual(p_obtido anyelement, p_esperado anyelement, p_motivo text) returns void language plpgsql as $$
begin
  if p_obtido is distinct from p_esperado then
    raise exception 'FALHOU: % (obtido %, esperado %)', p_motivo, p_obtido, p_esperado;
  end if;
end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000b0d1', 'adm-ini@teste') on conflict do nothing;
insert into public.usuario (id, nome, email, papel) values ('00000000-0000-0000-0000-00000000b0d1', 'Adm', 'adm-ini@teste', 'administrador') on conflict (id) do nothing;
insert into public.pessoa (id, nome, eh_cliente) values ('00000000-0000-0000-0000-00000000b0e1', 'Cliente início', true);
insert into public.obra (id, nome, cliente_id, status, data_inicio, modo) values
  ('00000000-0000-0000-0000-00000000b0f1', 'Projeto atrasado', '00000000-0000-0000-0000-00000000b0e1', 'aprovada', current_date - 3, 'escritorio'),
  ('00000000-0000-0000-0000-00000000b0f2', 'Obra futura', '00000000-0000-0000-0000-00000000b0e1', 'aprovada', current_date + 10, 'obra'),
  ('00000000-0000-0000-0000-00000000b0f3', 'Já começou', '00000000-0000-0000-0000-00000000b0e1', 'em_execucao', current_date - 3, 'obra');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000b0d1', false);
set role authenticated;
select pg_temp.igual((select count(*) from public.central_pendencias_base() where chave = 'inicio:00000000-0000-0000-0000-00000000b0f1'), 1::bigint, 'início passou aparece');
select pg_temp.igual((select titulo from public.central_pendencias_base() where chave = 'inicio:00000000-0000-0000-0000-00000000b0f1'), 'Serviço aceito ainda não iniciado', 'texto de escritório');
select pg_temp.igual((select count(*) from public.central_pendencias_base() where chave in ('inicio:00000000-0000-0000-0000-00000000b0f2', 'inicio:00000000-0000-0000-0000-00000000b0f3')), 0::bigint, 'futura e iniciada não aparecem');
reset role;
delete from public.obra where id in ('00000000-0000-0000-0000-00000000b0f1', '00000000-0000-0000-0000-00000000b0f2', '00000000-0000-0000-0000-00000000b0f3');
delete from public.pessoa where id = '00000000-0000-0000-0000-00000000b0e1';
