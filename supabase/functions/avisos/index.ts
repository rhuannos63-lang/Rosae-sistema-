// Avisos no celular e no computador (notificação do aplicativo instalado).
// - chave: devolve a chave pública do servidor (cria na primeira vez e guarda no banco).
// - push / agenda / aceites: o banco gera os avisos que estiverem na hora (agenda, recebimentos e
//   contas que vencem, atrasos, aceites de proposta), guarda na central (sino do sistema) e esta
//   função manda por push os que ainda não foram enviados. Chamada pelo relógio do banco (pg_cron,
//   a cada 5 min), pelo GitHub (reserva) e pela página do cliente logo após o aceite. Qualquer um
//   pode chamar: só sai o que o banco decidir que é novo, uma vez cada.
// - teste: manda um aviso de teste para os aparelhos de quem está logado.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { enviarAviso, gerarChavesVapid, type Aviso, type ChavesVapid } from '../_shared/webpush.ts';

const URL = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ASSUNTO = 'mailto:contato@rosaeengenharia.com';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'content-type': 'application/json' } });

async function chaves(adm: SupabaseClient): Promise<ChavesVapid> {
  const { data } = await adm.from('push_chave').select('publica, privada').eq('id', 1).maybeSingle();
  if (data) return { publica: data.publica as string, privada: data.privada as JsonWebKey };
  const novas = await gerarChavesVapid();
  // Duas chamadas ao mesmo tempo: a primeira grava, a segunda lê a que ficou.
  await adm.from('push_chave').insert({ id: 1, publica: novas.publica, privada: novas.privada });
  const { data: ficou } = await adm.from('push_chave').select('publica, privada').eq('id', 1).single();
  return { publica: ficou!.publica as string, privada: ficou!.privada as JsonWebKey };
}

type Inscr = { id: string; endpoint: string; p256dh: string; auth: string; falhas: number };

/** Envia para as inscrições e limpa as que o navegador já descartou. */
async function enviarPara(adm: SupabaseClient, lista: Inscr[], aviso: Aviso): Promise<number> {
  if (!lista.length) return 0;
  const ch = await chaves(adm);
  let ok = 0;
  await Promise.all(lista.map(async (i) => {
    let st = 0;
    try { st = await enviarAviso(i, aviso, ch, ASSUNTO); } catch (e) { console.error('push', e instanceof Error ? e.message : e); }
    if (st >= 200 && st < 300) {
      ok += 1;
      await adm.from('push_assinatura').update({ ultimo_envio: new Date().toISOString(), falhas: 0 }).eq('id', i.id);
    } else if (st === 404 || st === 410 || i.falhas >= 9) {
      await adm.from('push_assinatura').delete().eq('id', i.id);
    } else {
      console.error('push recusado', st);
      await adm.from('push_assinatura').update({ falhas: i.falhas + 1 }).eq('id', i.id);
    }
  }));
  return ok;
}

/**
 * Gera os avisos que estiverem na hora (o banco guarda na central e decide o que é novo) e manda
 * por push os que ainda não foram enviados. Sem aparelho com push ligado, os avisos ficam só na
 * central (sino do sistema) e não são reenviados depois.
 */
async function gerarEEnviar(adm: SupabaseClient): Promise<Response> {
  const g = await adm.rpc('avisos_gerar');
  if (g.error) throw new Error(g.error.message);
  const { data: pend, error } = await adm.rpc('avisos_para_push');
  if (error) throw new Error(error.message);
  const avisos = (pend ?? []) as { id: number; chave: string; tipo: string; titulo: string; corpo: string | null; url: string | null }[];
  if (!avisos.length) return json({ gerados: g.data ?? 0, enviados: 0 });
  const { data: inscr } = await adm.from('push_assinatura').select('id, endpoint, p256dh, auth, falhas');
  let enviados = 0;
  for (const a of avisos) {
    // Marca antes de enviar: duas chamadas juntas não mandam o mesmo aviso duas vezes.
    const marca = await adm.from('aviso').update({ push_em: new Date().toISOString() }).eq('id', a.id).is('push_em', null).select('id');
    if (marca.error || !marca.data?.length) continue;
    if (!inscr?.length) continue;
    enviados += await enviarPara(adm, inscr as Inscr[], {
      titulo: a.titulo, corpo: a.corpo ?? '', url: a.url ?? '/', tag: a.tipo === 'resumo' ? 'resumo' : a.chave,
    });
  }
  return json({ gerados: g.data ?? 0, avisos: avisos.length, enviados, aparelhos: inscr?.length ?? 0 });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405);
  const adm = createClient(URL, SERVICO, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const corpo = await req.json().catch(() => ({}));
    if (corpo.acao === 'chave') return json({ publica: (await chaves(adm)).publica });
    // 'push' (relógio do banco), 'agenda' (GitHub, reserva) e 'aceites' (página do cliente) fazem o mesmo.
    if (corpo.acao === 'push' || corpo.acao === 'agenda' || corpo.acao === 'aceites') return await gerarEEnviar(adm);
    if (corpo.acao === 'teste') {
      const auth = req.headers.get('authorization') ?? '';
      if (!auth.startsWith('Bearer ')) return json({ erro: 'Faça login.' }, 401);
      const db = createClient(URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data: u } = await db.auth.getUser(auth.slice(7));
      if (!u?.user) return json({ erro: 'Sessão expirada. Entre de novo.' }, 401);
      const { data: inscr } = await adm.from('push_assinatura').select('id, endpoint, p256dh, auth, falhas').eq('usuario_id', u.user.id);
      const n = await enviarPara(adm, (inscr ?? []) as Inscr[], { titulo: 'Avisos ligados', corpo: 'Tudo certo: o resumo do dia, os lembretes, os atrasos e os aceites de proposta chegam aqui.', url: '/', tag: 'teste' });
      return json({ enviados: n, aparelhos: inscr?.length ?? 0 });
    }
    return json({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return json({ erro: 'Não consegui enviar o aviso agora.' }, 500);
  }
});
