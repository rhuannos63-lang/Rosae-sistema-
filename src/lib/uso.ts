import { configurado, supabase } from './supabase';
import { erroIgnoravel } from '../core/uso';

// Auditoria contínua: conta as telas abertas e guarda os erros vistos no navegador
// (sem nomes nem valores: a rota é gravada sem ids). Nunca atrapalha o uso: qualquer
// falha aqui é ignorada.

let ultimaRota = '';
const errosEnviados = new Map<string, number>();

/** Uma visita por troca de tela (ignora a mesma rota repetida em seguida). */
export function registrarUso(rota: string) {
  if (!configurado || rota === ultimaRota) return;
  ultimaRota = rota;
  void supabase.rpc('registrar_uso', { p_rota: rota }).then(() => undefined, () => undefined);
}

export function registrarErro(mensagem: string, pilha?: string | null) {
  if (!configurado || !mensagem || erroIgnoravel(mensagem)) return;
  const agora = Date.now();
  const chave = mensagem.slice(0, 200);
  // No máximo 1 envio por minuto para o mesmo erro e 30 por sessão.
  if ((errosEnviados.get(chave) ?? 0) > agora - 60_000 || errosEnviados.size >= 30) return;
  errosEnviados.set(chave, agora);
  const rota = typeof window !== 'undefined' ? window.location.pathname : '';
  const navegador = typeof navigator !== 'undefined' ? navigator.userAgent : null;
  void supabase
    .rpc('registrar_erro', { p_rota: rota, p_mensagem: mensagem, p_pilha: pilha ?? null, p_navegador: navegador })
    .then(() => undefined, () => undefined);
}

let instalado = false;
/** Erros não tratados da página (inclusive portal, proposta e contrato públicos). */
export function instalarCapturaDeErros() {
  if (instalado || typeof window === 'undefined') return;
  instalado = true;
  window.addEventListener('error', (e) => {
    const err = e.error as Error | undefined;
    registrarErro(err?.message ?? e.message ?? 'erro', err?.stack ?? (e.filename ? `${e.filename}:${e.lineno}` : null));
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string; stack?: string } | undefined;
    registrarErro(r?.message ?? String(e.reason), r?.stack ?? null);
  });
}
