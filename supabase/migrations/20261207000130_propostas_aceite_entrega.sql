-- Propostas aceitas × não aceitas, nome das propostas, trabalho de escritório sem etapas
-- de obra e entrega sem bloqueio (pedido do Rhuann em 2026-12-07).
--  1. Nome de cada proposta no sistema: "PROP-2026-0015 · Resp. Técnica · Ana Paula · Maracanã"
--     (código, serviço abreviado, cliente e bairro). Vale para as existentes e as novas.
--     O título que o cliente lê no documento continua o mesmo.
--  2. "Não aceita": a proposta fica arquivada (nunca excluída) com o motivo, o link do cliente
--     é desativado, o negócio vai para Perdida e nenhuma cobrança, lembrete ou reserva de agenda
--     continua. "Aceita" pode ser registrada à mão quando o cliente aceita por WhatsApp ou telefone.
--  3. Lembretes de proposta só depois de 3 dias sem resposta (ou validade vencida), e
--     "falta enviar" quando a versão foi emitida e não saiu daqui.
--  4. Obra × escritório: projeto, laudo, regularização e projeto de reforço não ganham etapas
--     de obra; a agenda segue reservando o período pelas datas do trabalho.
--  5. Entregar nunca fica preso: dá para entregar sem ter iniciado e sem progresso registrado.

-- ---------------------------------------------------------------------
-- 0. Apoio: texto sem acento, minúsculo
-- ---------------------------------------------------------------------
create or replace function public.sem_acento(p text)
returns text language sql immutable set search_path = public as $$
  select lower(translate(coalesce(p, ''), 'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'))
$$;

-- ---------------------------------------------------------------------
-- 1. Obra ou escritório
-- ---------------------------------------------------------------------
-- Escritório: o resultado é documento (pranchas, laudo, processo). Obra: execução no local.
create or replace function public.modo_do_servico(p_tipo text, p_nome text default null)
returns text language sql immutable set search_path = public as $$
  select case
    when sem_acento(p_nome) ~ '^\s*projeto' then 'escritorio'
    when sem_acento(p_tipo) ~ '(reforma|constru|gest|acompanh|execu|obra)' then 'obra'
    when sem_acento(p_tipo) ~ '(projet|arquitet|laudo|pericia|vistoria|parecer|diagnost|regulariz|habite|averba|legaliz|calculo)' then 'escritorio'
    when sem_acento(p_nome) ~ '(laudo|pericia|vistoria|parecer|regulariz|habite-se|averbac)' then 'escritorio'
    else 'obra' end
$$;

alter table public.obra add column if not exists modo text check (modo in ('obra', 'escritorio'));
comment on column public.obra.modo is 'obra = etapas, fotos, diário e portal; escritorio = só entrega de documentos (projeto, laudo, regularização).';

-- Tipo do serviço que veio da proposta (código do orçamento automático ou o texto do negócio).
create or replace function public.tipo_da_versao(p_versao uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(v.conteudo->'gerador'->>'tipo', ''), nullif(v.conteudo->>'tipo_servico', ''), o.tipo_servico)
  from proposta_versao v join proposta p on p.id = v.proposta_id left join oportunidade o on o.id = p.oportunidade_id
  where v.id = p_versao
$$;
revoke execute on function public.tipo_da_versao(uuid) from public, anon, authenticated;

-- Nome do serviço para a obra, a partir do código do orçamento automático.
create or replace function public.nome_do_tipo(p_tipo text)
returns text language sql immutable set search_path = public as $$
  select case p_tipo
    when 'projeto_estrutural' then 'Projeto estrutural' when 'projeto_arquitetonico' then 'Projeto arquitetônico'
    when 'reforco' then 'Reforço estrutural' when 'reforma' then 'Reforma' when 'construcao' then 'Construção'
    when 'regularizacao' then 'Regularização de imóvel' when 'laudo' then 'Laudo técnico' when 'pericia' then 'Perícia'
    when 'gestao' then 'Gestão de obra' else p_tipo end
$$;

-- Ao criar (ou trocar o serviço), a obra recebe o modo e, se faltar, o tipo do serviço da proposta.
create or replace function public.obra_definir_modo()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_tipo text;
begin
  if new.proposta_versao_id is not null and (tg_op = 'INSERT' or new.proposta_versao_id is distinct from old.proposta_versao_id) then
    v_tipo := tipo_da_versao(new.proposta_versao_id);
    if coalesce(trim(new.tipo_servico), '') = '' and v_tipo is not null then new.tipo_servico := nome_do_tipo(v_tipo); end if;
  end if;
  if new.modo is null then
    new.modo := modo_do_servico(coalesce(v_tipo, new.tipo_servico), new.nome);
  end if;
  return new;
end $$;
drop trigger if exists obra_modo on public.obra;
create trigger obra_modo before insert or update of proposta_versao_id on public.obra
  for each row execute function public.obra_definir_modo();

-- Obras existentes: tipo e modo pela proposta de origem.
update public.obra o set tipo_servico = nome_do_tipo(tipo_da_versao(o.proposta_versao_id))
 where o.proposta_versao_id is not null and coalesce(trim(o.tipo_servico), '') = '' and tipo_da_versao(o.proposta_versao_id) is not null;
update public.obra o set modo = modo_do_servico(coalesce(tipo_da_versao(o.proposta_versao_id), o.tipo_servico), o.nome) where o.modo is null;

-- Etapas de obra em trabalho de escritório: guardam as datas na obra e saem do caminho.
-- Etapas que já tiveram andamento ficam como estão (nada registrado se perde).
create or replace function public.escritorio_sem_etapas(p_obra uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_ini date; v_fim date; v_n int := 0;
begin
  if (select modo from obra where id = p_obra) is distinct from 'escritorio' then return 0; end if;
  select min(inicio_previsto), max(fim_previsto) into v_ini, v_fim from etapa where obra_id = p_obra and estado <> 'cancelado';
  update obra set data_inicio = coalesce(data_inicio, v_ini), data_previsao_fim = coalesce(data_previsao_fim, v_fim) where id = p_obra;
  update etapa e set estado = 'cancelado', motivo_alteracao = 'Trabalho de escritório: sem etapas de obra'
   where e.obra_id = p_obra and e.estado in ('nao_iniciado', 'programado') and coalesce(e.percentual, 0) = 0 and e.inicio_real is null
     and not exists (select 1 from registro r where r.etapa_id = e.id);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.escritorio_sem_etapas(uuid) from public, anon, authenticated;

select public.escritorio_sem_etapas(id) from public.obra where modo = 'escritorio' and status in ('em_negociacao', 'aprovada', 'contratada', 'em_execucao');

-- Trocar entre obra e escritório pela tela (Visão geral da obra).
create or replace function public.definir_modo_obra(p_obra uuid, p_modo text)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not eh_equipe_adm() then raise exception 'Sem permissão.'; end if;
  if p_modo not in ('obra', 'escritorio') then raise exception 'Escolha obra ou escritório.'; end if;
  update obra set modo = p_modo where id = p_obra;
  if not found then raise exception 'Obra não encontrada.'; end if;
  if p_modo = 'escritorio' then return escritorio_sem_etapas(p_obra); end if;
  return 0;
end $$;
grant execute on function public.definir_modo_obra(uuid, text) to authenticated;

-- Conversão (aceite e botão): igual à anterior, e o trabalho de escritório sai sem etapas de obra.
create or replace function public.converter_proposta_agendada(p_versao uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_obra uuid; p proposta; v proposta_versao; v_ini date; v_fila jsonb; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_reservada boolean; v_n int;
begin
  v_obra := converter_proposta_aceite(p_versao);
  select * into v from proposta_versao where id = p_versao;
  select * into p from proposta where id = v.proposta_id;
  if p.tipo = 'proposta' then
    select min(data) into v_ini from tarefa where proposta_id = p.id and categoria = 'trabalho';
    v_reservada := v_ini is not null;
    if v_ini is null and not exists (select 1 from etapa where obra_id = v_obra and inicio_previsto is not null) then
      v_fila := agenda_fila_interna(p.id, dias_da_versao(v.conteudo), v_hoje + 1);
      v_ini := greatest(coalesce(nullif(v.conteudo->>'data_inicio', '')::date, (v_fila->>'livre')::date), (v_fila->>'livre')::date);
    end if;
    if v_ini is not null then
      v_n := agendar_etapas_sem_data_interna(v_obra, v_ini, dias_da_versao(v.conteudo));
      if not v_reservada and v_n > 0 then
        insert into tarefa (titulo, notas, data, categoria, prioridade, obra_id, proposta_id, origem, chave)
        select 'Confirmar o início com o cliente · ' || coalesce(p.nome, p.titulo),
               'Início previsto em ' || to_char(o.data_inicio, 'DD/MM/YYYY') || ' e entrega em ' || to_char(o.data_previsao_fim, 'DD/MM/YYYY') || '.',
               greatest(v_hoje, least(o.data_inicio - 2, v_hoje + 2)), 'ligacao', 2, v_obra, p.id, 'automatica', 'aceite:' || p.id || ':confirmar'
        from obra o where o.id = v_obra and o.data_inicio is not null
        on conflict (chave) do nothing;
      end if;
    end if;
    delete from tarefa where proposta_id = p.id and categoria = 'trabalho';
    update tarefa set concluida = true, obra_id = v_obra where chave = 'aceite:' || p.id || ':converter' and not concluida;
    update tarefa set obra_id = v_obra where proposta_id = p.id and obra_id is null;
    -- Projeto, laudo, regularização: as datas ficam na obra (a agenda continua reservada) e não há etapas de obra.
    perform escritorio_sem_etapas(v_obra);
  else
    perform agendar_etapas_sem_data_interna(v_obra, null, dias_da_versao(v.conteudo));
    update tarefa set concluida = true where chave = 'aceite:' || p.id || ':incorporar' and not concluida;
  end if;
  return v_obra;
end $$;
revoke execute on function public.converter_proposta_agendada(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Entregar sem bloqueio
-- ---------------------------------------------------------------------
-- Pode entregar direto (sem ter iniciado) e com etapas sem progresso. Início previsto depois da
-- entrega passa a ser a própria data da entrega.
create or replace function public.entregar_obra(p_obra uuid, p_data date default null, p_concluir_etapas boolean default true, p_obs text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o obra; v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date); v_n int := 0; v_falta numeric; v_status text;
begin
  if not eh_equipe_adm() then raise exception 'Só o escritório registra a entrega.'; end if;
  select * into o from obra where id = p_obra for update;
  if o.id is null then raise exception 'Obra não encontrada.'; end if;
  if o.status in ('cancelada', 'concluida_fisicamente', 'encerrada_financeiramente') then raise exception 'Esta obra já foi entregue ou encerrada.'; end if;
  if v_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data da entrega não pode ser no futuro.'; end if;
  if p_concluir_etapas then
    update etapa set estado = 'executado', fim_real = v_data, inicio_real = least(coalesce(inicio_real, v_data), v_data),
           motivo_alteracao = 'Concluída na entrega'
     where obra_id = p_obra and estado not in ('executado', 'conferido', 'cancelado');
    get diagnostics v_n = row_count;
  end if;
  v_falta := obra_falta_receber_interna(p_obra);
  v_status := case when v_falta = 0 then 'encerrada_financeiramente' else 'concluida_fisicamente' end;
  update obra set status = v_status, data_conclusao = v_data, entregue_em = v_data,
         data_inicio = least(coalesce(data_inicio, v_data), v_data),
         liberada_em = coalesce(liberada_em, now()),
         encerrada_em = case when v_status = 'encerrada_financeiramente' then v_data end
   where id = p_obra;
  insert into registro (obra_id, data, tipo, titulo, texto)
  values (p_obra, v_data, 'sistema', 'Entrega registrada',
          'Entregue em ' || to_char(v_data, 'DD/MM/YYYY') || '.' || case when v_n > 0 then ' ' || v_n || ' etapa(s) concluída(s) na entrega.' else '' end
          || case when v_status = 'encerrada_financeiramente' then ' Nada a receber: encerrada.' else '' end
          || coalesce(' ' || nullif(trim(p_obs), ''), ''));
  return jsonb_build_object('status', v_status, 'etapas_concluidas', v_n, 'falta_receber', case when tem_financeiro() then v_falta end);
end $$;
grant execute on function public.entregar_obra(uuid, date, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Nome das propostas
-- ---------------------------------------------------------------------
create or replace function public.abrev_servico(p_tipo text, p_titulo text default null)
returns text language sql immutable set search_path = public as $$
  select case
    when p_tipo = 'projeto_estrutural' then 'Proj. Estrutural'
    when p_tipo = 'projeto_arquitetonico' then 'Proj. Arquitetônico'
    when p_tipo = 'reforco' then case when sem_acento(p_titulo) ~ '^\s*projeto' then 'Proj. Reforço' else 'Reforço Estrutural' end
    when p_tipo = 'reforma' then 'Reforma'
    when p_tipo = 'construcao' then 'Construção'
    when p_tipo = 'regularizacao' then 'Regularização'
    when p_tipo = 'laudo' then 'Laudo'
    when p_tipo = 'pericia' then 'Perícia'
    when p_tipo = 'gestao' then case when sem_acento(p_titulo) ~ 'responsab' then 'Resp. Técnica' else 'Gestão de Obra' end
    -- Texto livre do negócio ("Projeto estrutural", "Gestão e acompanhamento"...)
    when sem_acento(p_tipo) ~ 'responsab' or sem_acento(p_titulo) ~ 'responsabilidade tecnica' then 'Resp. Técnica'
    when sem_acento(p_tipo) ~ 'projeto.*estrut' then 'Proj. Estrutural'
    when sem_acento(p_tipo) ~ 'arquitet' then 'Proj. Arquitetônico'
    when sem_acento(p_tipo) ~ 'refor[cç]o' then 'Reforço Estrutural'
    when sem_acento(p_tipo) ~ 'reforma' then 'Reforma'
    when sem_acento(p_tipo) ~ 'constru' then 'Construção'
    when sem_acento(p_tipo) ~ 'regulariz' then 'Regularização'
    when sem_acento(p_tipo) ~ '(laudo|diagnost|vistoria)' then 'Laudo'
    when sem_acento(p_tipo) ~ 'pericia' then 'Perícia'
    when sem_acento(p_tipo) ~ '(gest|acompanh)' then 'Gestão de Obra'
    when coalesce(trim(p_tipo), '') <> '' then left(trim(p_tipo), 24)
    else nullif(left(split_part(trim(coalesce(p_titulo, '')), ' · ', 1), 24), '') end
$$;

-- "Ana Paula Samora" → "Ana Paula"; "Maria de Souza" → "Maria Souza"; "Gafer Soluções Metálicas" → "Gafer Soluções".
create or replace function public.nome_curto(p_nome text)
returns text language sql immutable set search_path = public as $$
  select nullif(array_to_string((array_remove(array(
    select w from unnest(regexp_split_to_array(trim(coalesce(p_nome, '')), '\s+')) with ordinality x(w, i)
    where lower(w) not in ('de', 'da', 'do', 'das', 'dos', 'e') and w <> '' order by i), null))[1:2], ' '), '')
$$;

-- Bairro a partir do endereço: "Rua Roma, 469 · Piratininga, Niterói" → "Piratininga";
-- "Manilha, Itaboraí - RJ" → "Manilha"; "Rua Professor Gabizo, 320 · Maracanã" → "Maracanã".
create or replace function public.bairro_de(p_local text)
returns text language plpgsql immutable set search_path = public as $$
declare l text := trim(coalesce(p_local, '')); partes text[]; x text;
begin
  if l = '' then return null; end if;
  if position('·' in l) > 0 then
    l := trim(split_part(l, '·', 2));
    l := trim(split_part(l, ',', 1));
  else
    partes := regexp_split_to_array(l, '\s*,\s*');
    x := trim(partes[1]);
    if (sem_acento(x) ~ '^(rua|r\.|av\.?|avenida|travessa|tv\.?|estrada|est\.|rodovia|rod\.|alameda|al\.|praca|largo|condominio)\M' or x ~ '\d')
       and array_length(partes, 1) > 1 then
      -- Pula a rua e o número: o primeiro pedaço sem número é o bairro.
      for i in 2 .. array_length(partes, 1) loop
        if partes[i] !~ '^\s*\d' and trim(partes[i]) <> '' then x := trim(partes[i]); exit; end if;
      end loop;
    end if;
    l := x;
  end if;
  l := trim(regexp_replace(l, '\s*-\s*[A-Z]{2}\s*$', ''));
  l := trim(regexp_replace(l, '\s*/\s*[A-Z]{2}\s*$', ''));
  return nullif(left(l, 40), '');
end $$;

alter table public.proposta add column if not exists nome text;
comment on column public.proposta.nome is 'Como a proposta aparece no sistema: código · serviço abreviado · cliente · bairro.';

create or replace function public.nome_da_proposta(p_id uuid, p_codigo text, p_tipo text, p_titulo text, p_pessoa uuid, p_oportunidade uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare v proposta_versao; o oportunidade; v_cli text; v_serv text; v_local text; v_extras text;
begin
  select * into v from proposta_versao where proposta_id = p_id order by numero desc limit 1;
  select * into o from oportunidade where id = p_oportunidade;
  select nome_curto(nome) into v_cli from pessoa where id = p_pessoa;
  if p_tipo = 'aditivo' then
    v_serv := 'Aditivo';
  else
    v_serv := abrev_servico(coalesce(nullif(v.conteudo->'gerador'->>'tipo', ''), nullif(v.conteudo->>'tipo_servico', ''), o.tipo_servico), p_titulo);
    -- Vários serviços na mesma proposta: "Proj. Estrutural + Laudo".
    select string_agg(distinct abrev_servico(e->>'tipo', null), ' + ') into v_extras
      from jsonb_array_elements(coalesce(v.conteudo->'gerador'->'extras', '[]')) e where coalesce(e->>'tipo', '') <> '';
    if v_extras is not null and v_serv is not null then v_serv := v_serv || ' + ' || v_extras; end if;
  end if;
  v_local := bairro_de(coalesce(nullif(trim(v.conteudo->>'local'), ''), o.local_obra));
  return concat_ws(' · ', p_codigo, v_serv, v_cli, v_local);
end $$;
revoke execute on function public.nome_da_proposta(uuid, text, text, text, uuid, uuid) from public, anon, authenticated;

create or replace function public.proposta_definir_nome()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.nome := nome_da_proposta(new.id, new.codigo, new.tipo, new.titulo, new.pessoa_id, new.oportunidade_id);
  return new;
end $$;
-- Depois do trigger do código (ordem alfabética: proposta_codigo < proposta_nome).
drop trigger if exists proposta_nome on public.proposta;
create trigger proposta_nome before insert or update of titulo, pessoa_id, oportunidade_id, codigo on public.proposta
  for each row execute function public.proposta_definir_nome();

create or replace function public.versao_atualiza_nome()
returns trigger language plpgsql security definer set search_path = public as $$
declare p proposta; v_nome text;
begin
  select * into p from proposta where id = new.proposta_id;
  v_nome := nome_da_proposta(p.id, p.codigo, p.tipo, p.titulo, p.pessoa_id, p.oportunidade_id);
  if v_nome is distinct from p.nome then
    perform set_config('rosae.so_nome', 'sim', true);
    update proposta set nome = v_nome where id = p.id;
    perform set_config('rosae.so_nome', '', true);
  end if;
  return null;
end $$;
drop trigger if exists versao_nome on public.proposta_versao;
create trigger versao_nome after insert or update of conteudo on public.proposta_versao
  for each row execute function public.versao_atualiza_nome();

-- Trocar só o nome não muda a data de atividade da proposta.
create or replace function public.tocar_atualizado_em()
returns trigger language plpgsql as $$
begin
  if current_setting('rosae.so_nome', true) = 'sim' then return new; end if;
  new.atualizado_em := now();
  return new;
end $$;

-- Propostas existentes.
select set_config('rosae.so_nome', 'sim', false);
update public.proposta p set nome = nome_da_proposta(p.id, p.codigo, p.tipo, p.titulo, p.pessoa_id, p.oportunidade_id);
select set_config('rosae.so_nome', '', false);

-- Cliente renomeado: nomes das propostas dele acompanham.
create or replace function public.pessoa_atualiza_nome_propostas()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.nome is distinct from old.nome then
    perform set_config('rosae.so_nome', 'sim', true);
    update proposta p set nome = nome_da_proposta(p.id, p.codigo, p.tipo, p.titulo, p.pessoa_id, p.oportunidade_id) where p.pessoa_id = new.id;
    perform set_config('rosae.so_nome', '', true);
  end if;
  return null;
end $$;
drop trigger if exists pessoa_nome_propostas on public.pessoa;
create trigger pessoa_nome_propostas after update of nome on public.pessoa
  for each row execute function public.pessoa_atualiza_nome_propostas();

-- ---------------------------------------------------------------------
-- 4. Aceita × não aceita
-- ---------------------------------------------------------------------
alter table public.proposta add column if not exists nao_aceita_motivo text;
alter table public.proposta add column if not exists nao_aceita_detalhe text;
alter table public.proposta add column if not exists encerrada_em timestamptz;

alter table public.proposta_evento drop constraint if exists proposta_evento_tipo_check;
alter table public.proposta_evento add constraint proposta_evento_tipo_check check (tipo in (
  'emitida', 'link_criado', 'enviada_email', 'enviada_whatsapp', 'visualizada', 'aceita', 'ajuste_pedido', 'recusada', 'link_revogado',
  'nao_aceita', 'reaberta', 'aceite_registrado'));

-- Motivos para escolher (o texto livre complementa).
create or replace function public.motivos_nao_aceita()
returns text[] language sql immutable as $$
  select array['Preço acima do esperado', 'Fechou com outro profissional', 'Desistiu ou adiou o serviço', 'Sem resposta do cliente',
               'Prazo não atendia', 'Escopo diferente do que precisava', 'Outro motivo']
$$;
grant execute on function public.motivos_nao_aceita() to authenticated;

create or replace function public.marcar_proposta_nao_aceita(p_proposta uuid, p_motivo text, p_detalhe text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p proposta; v_motivo text := left(trim(coalesce(p_motivo, '')), 120); v_det text := nullif(left(trim(coalesce(p_detalhe, '')), 2000), '');
  v_tarefas int := 0; v_links int := 0; v_vivas int;
begin
  if not eh_equipe_adm() then raise exception 'Sem permissão.'; end if;
  select * into p from proposta where id = p_proposta for update;
  if p.id is null then raise exception 'Proposta não encontrada.'; end if;
  if p.estado = 'aprovada' then raise exception 'Esta proposta já foi aceita. Para desfazer um serviço contratado, cancele a obra.'; end if;
  if p.estado = 'arquivada' then raise exception 'Esta proposta está na lixeira.'; end if;
  if v_motivo = '' then raise exception 'Escolha o motivo de não ter sido aceita.'; end if;

  update proposta set estado = 'recusada', nao_aceita_motivo = v_motivo, nao_aceita_detalhe = v_det, encerrada_em = now() where id = p.id;
  insert into proposta_evento (proposta_id, versao_id, tipo, comentario)
  values (p.id, (select id from proposta_versao where proposta_id = p.id order by numero desc limit 1), 'nao_aceita', concat_ws(': ', v_motivo, v_det));

  -- O link do cliente deixa de valer (reabrindo, um novo envio gera outro).
  update proposta_link l set revogado_em = now()
    from proposta_versao v where v.id = l.versao_id and v.proposta_id = p.id and l.revogado_em is null;
  get diagnostics v_links = row_count;

  -- Nada mais lembra desta proposta: reserva de agenda sai, tarefas abertas ligadas a ela são concluídas.
  delete from tarefa where proposta_id = p.id and categoria = 'trabalho';
  update tarefa set concluida = true where proposta_id = p.id and not concluida and repetir = 'nao';
  get diagnostics v_tarefas = row_count;
  -- Avisos do sino sobre esta proposta já não pedem ação.
  update aviso set lido_em = coalesce(lido_em, now()) where url = '/propostas/' || p.id;

  -- Negócio: se não sobrou outra proposta viva no mesmo contato, vai para Perdida, sem próxima ação.
  if p.oportunidade_id is not null then
    select count(*) into v_vivas from proposta
     where oportunidade_id = p.oportunidade_id and id <> p.id and tipo = 'proposta' and estado in ('rascunho', 'enviada', 'em_negociacao', 'aprovada');
    if v_vivas = 0 then
      update oportunidade set estado_id = estado_funil_id('Perdida'), estado_desde = now(), motivo_perda = concat_ws(': ', v_motivo, v_det),
             proxima_acao = null, proxima_acao_data = null
       where id = p.oportunidade_id;
    end if;
    insert into interacao (oportunidade_id, tipo, texto)
    values (p.oportunidade_id, 'nota', 'Proposta ' || p.codigo || ' não aceita · ' || concat_ws(': ', v_motivo, v_det) || '. Arquivada (dá para reabrir).');
  end if;
  return jsonb_build_object('links_desativados', v_links, 'tarefas_concluidas', v_tarefas);
end $$;
grant execute on function public.marcar_proposta_nao_aceita(uuid, text, text) to authenticated;

create or replace function public.reabrir_proposta(p_proposta uuid)
returns text language plpgsql security definer set search_path = public as $$
declare p proposta; v_estado text;
begin
  if not eh_equipe_adm() then raise exception 'Sem permissão.'; end if;
  select * into p from proposta where id = p_proposta for update;
  if p.id is null then raise exception 'Proposta não encontrada.'; end if;
  if p.estado <> 'recusada' then raise exception 'Só uma proposta não aceita pode ser reaberta.'; end if;
  v_estado := case when exists (select 1 from proposta_versao where proposta_id = p.id and emitida) then 'enviada' else 'rascunho' end;
  update proposta set estado = v_estado, encerrada_em = null where id = p.id;
  insert into proposta_evento (proposta_id, versao_id, tipo, comentario)
  values (p.id, (select id from proposta_versao where proposta_id = p.id order by numero desc limit 1), 'reaberta',
          'Reaberta. Motivo anterior: ' || coalesce(p.nao_aceita_motivo, 'não informado'));
  if p.oportunidade_id is not null then
    update oportunidade set estado_id = estado_funil_id(case v_estado when 'enviada' then 'Proposta enviada' else 'Proposta em preparação' end), estado_desde = now()
     where id = p.oportunidade_id and estado_id in (select id from estado_funil where tipo in ('perdido', 'arquivado'));
    insert into interacao (oportunidade_id, tipo, texto) values (p.oportunidade_id, 'nota', 'Proposta ' || p.codigo || ' reaberta.');
  end if;
  return v_estado;
end $$;
grant execute on function public.reabrir_proposta(uuid) to authenticated;

-- Cliente aceitou por WhatsApp, telefone ou pessoalmente: registra o aceite da última versão emitida.
-- Mesmo efeito do aceite pelo link (a receber, agenda e obra), com a anotação de quem registrou.
create or replace function public.registrar_aceite_proposta(p_proposta uuid, p_como text default null, p_data date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p proposta; v proposta_versao; v_cli text; v_quando timestamptz;
begin
  if not eh_equipe_adm() then raise exception 'Sem permissão.'; end if;
  select * into p from proposta where id = p_proposta for update;
  if p.id is null then raise exception 'Proposta não encontrada.'; end if;
  if p.estado = 'aprovada' then raise exception 'Esta proposta já está aceita.'; end if;
  if p.estado = 'arquivada' then raise exception 'Esta proposta está na lixeira.'; end if;
  select * into v from proposta_versao where proposta_id = p.id and emitida order by numero desc limit 1;
  if v.id is null then raise exception 'Emita a proposta antes de registrar o aceite.'; end if;
  if p_data is not null and p_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A data do aceite não pode ser no futuro.'; end if;
  v_quando := case when p_data is null or p_data = (now() at time zone 'America/Sao_Paulo')::date then now()
                   else (p_data + time '12:00') at time zone 'America/Sao_Paulo' end;
  select nome into v_cli from pessoa where id = p.pessoa_id;
  update proposta set estado = 'aprovada', versao_aprovada_id = v.id, aprovada_em = v_quando,
         aprovada_por_nome = coalesce(v_cli, 'Cliente'), encerrada_em = null, nao_aceita_motivo = null, nao_aceita_detalhe = null
   where id = p.id;
  insert into proposta_evento (proposta_id, versao_id, tipo, nome, comentario, hash_versao)
  values (p.id, v.id, 'aceite_registrado', v_cli, 'Aceite registrado pela ROSAE' || coalesce(' (' || nullif(trim(p_como), '') || ')', '') || '.', v.hash);
  if p.oportunidade_id is not null then
    update oportunidade set estado_id = estado_funil_id('Aprovada'), estado_desde = now(), proxima_acao = null, proxima_acao_data = null where id = p.oportunidade_id;
    insert into interacao (oportunidade_id, tipo, texto)
    values (p.oportunidade_id, 'nota', 'Proposta ' || p.codigo || ' aceita pelo cliente' || coalesce(' (' || nullif(trim(p_como), '') || ')', '') || ', registrada pela ROSAE.');
  end if;
  return v.id;
end $$;
grant execute on function public.registrar_aceite_proposta(uuid, text, date) to authenticated;

-- Propostas recusadas antes de hoje: ficam arquivadas também (com a data da última mudança).
select set_config('rosae.so_nome', 'sim', false);
update public.proposta set encerrada_em = coalesce(encerrada_em, atualizado_em),
       nao_aceita_motivo = coalesce(nao_aceita_motivo, 'Não informado')
 where estado = 'recusada';
select set_config('rosae.so_nome', '', false);
-- E o negócio delas deixa de pedir ação.
update public.oportunidade o set proxima_acao = null, proxima_acao_data = null
 where o.proxima_acao_data is not null
   and exists (select 1 from proposta p where p.oportunidade_id = o.id and p.estado = 'recusada')
   and not exists (select 1 from proposta p where p.oportunidade_id = o.id and p.estado in ('rascunho', 'enviada', 'em_negociacao'));

-- ---------------------------------------------------------------------
-- 5. Central de pendências
-- ---------------------------------------------------------------------
-- Mudanças: proposta só pede ação quando falta enviar, quando o cliente pediu ajuste, depois de
-- 3 dias sem resposta ou com a validade vencida; nunca depois de aceita ou não aceita.
-- O negócio só pede "próxima ação" enquanto ainda não tem proposta enviada (depois, quem lembra é a proposta).
-- Etapa parada só em obra (trabalho de escritório não tem etapa de obra).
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

-- ---------------------------------------------------------------------
-- 6. "Já enviei por fora": PDF baixado e mandado por outro caminho também conta como enviado.
-- ---------------------------------------------------------------------
create or replace function public.registrar_envio_proposta(p_versao uuid, p_canal text, p_destinatario text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not eh_equipe_adm() then raise exception 'Sem permissão.'; end if;
  insert into proposta_evento (proposta_id, versao_id, tipo, canal, email)
  select proposta_id, id, case when p_canal in ('whatsapp', 'manual') then 'enviada_whatsapp' else 'enviada_email' end, p_canal, p_destinatario
  from proposta_versao where id = p_versao and emitida;
  if not found then raise exception 'Só versões emitidas podem ser enviadas.'; end if;
  update oportunidade set estado_id = estado_funil_id('Proposta enviada')
  where id = (select oportunidade_id from proposta p join proposta_versao v on v.proposta_id = p.id where v.id = p_versao)
    and estado_id in (select id from estado_funil where tipo = 'aberto' and ordem < 5);
end $$;
