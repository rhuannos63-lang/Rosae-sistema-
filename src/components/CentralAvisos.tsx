// Central de avisos (sino): tudo o que o sistema avisou fica guardado aqui, no computador e no
// celular, com ou sem notificação push ligada. Recebimentos e contas que vencem, atrasos,
// lembretes, resumo do dia e aceites de proposta. Toque num aviso para ir direto ao assunto.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Icone } from './Icone';

export type Aviso = { id: number; tipo: string; titulo: string; corpo: string | null; url: string | null; criado_em: string; lido_em: string | null };

const ICONE: Record<string, string> = {
  receber: 'financeiro', pagar: 'contas', aceite: 'check', atraso: 'alerta', resumo: 'calendario', lembrete: 'sino', agenda: 'calendario', chamado: 'mensagem',
};
const CHAVE_VISTO = 'rosae.avisos.ultimoVisto';

function haQuanto(iso: string): string {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}

/** Carrega os avisos, gera os que estiverem na hora e confere de novo a cada 2 minutos. */
function useAvisos() {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const primeira = useRef(true);
  const carregar = useCallback(async (gerar: boolean) => {
    if (gerar) await supabase.rpc('avisos_atualizar').then(() => undefined, () => undefined);
    const { data, error } = await supabase.from('aviso').select('id, tipo, titulo, corpo, url, criado_em, lido_em').order('id', { ascending: false }).limit(60);
    if (error || !data) return;
    const lista = data as Aviso[];
    setAvisos(lista);
    // Aviso novo com o sistema aberto: mostra também a notificação do computador/celular (se liberada).
    const visto = Number(localStorage.getItem(CHAVE_VISTO) ?? '0');
    const maior = lista[0]?.id ?? 0;
    if (!primeira.current && maior > visto && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const novos = lista.filter((a) => a.id > visto && !a.lido_em).slice(0, 3);
      const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
      const sub = await reg?.pushManager?.getSubscription().catch(() => null);
      // Com push ligado, a notificação já chegou pelo servidor: não repete.
      if (!sub) for (const a of novos) void reg?.showNotification(a.titulo, { body: a.corpo ?? '', icon: '/icon-192.png', tag: `aviso-${a.id}`, data: { url: a.url ?? '/' } });
    }
    if (maior) localStorage.setItem(CHAVE_VISTO, String(maior));
    primeira.current = false;
  }, []);
  useEffect(() => {
    void carregar(true);
    const t = window.setInterval(() => void carregar(true), 120_000);
    const foco = () => { if (document.visibilityState === 'visible') void carregar(true); };
    document.addEventListener('visibilitychange', foco);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', foco); };
  }, [carregar]);
  const marcar = useCallback(async (ids: number[] | null) => {
    setAvisos((l) => l.map((a) => (!ids || ids.includes(a.id) ? { ...a, lido_em: a.lido_em ?? new Date().toISOString() } : a)));
    await supabase.rpc('avisos_marcar_lidos', { p_ids: ids });
  }, []);
  return { avisos, marcar, recarregar: () => carregar(true) };
}

export function CentralAvisos({ classe }: { classe?: string }) {
  const navegar = useNavigate();
  const { avisos, marcar } = useAvisos();
  const [aberto, setAberto] = useState(false);
  const [so, setSo] = useState<'novos' | 'todos'>('novos');
  const caixa = useRef<HTMLDivElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const naoLidos = avisos.filter((a) => !a.lido_em);
  const lista = so === 'novos' ? naoLidos : avisos;

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { const t = e.target as Node; if (!caixa.current?.contains(t) && !painel.current?.contains(t)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);

  function abrir(a: Aviso) {
    if (!a.lido_em) void marcar([a.id]);
    setAberto(false);
    if (a.url) navegar(a.url);
  }

  return (
    <div className={`central-avisos ${classe ?? ''}`} ref={caixa}>
      <button type="button" className="central-botao" onClick={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); const larg = Math.min(380, window.innerWidth - 24); setPos({ top: r.bottom + 8, left: Math.max(12, Math.min(r.left, window.innerWidth - larg - 12)) }); setAberto(!aberto); setSo(naoLidos.length ? 'novos' : 'todos'); }}
        aria-label={`Avisos${naoLidos.length ? `: ${naoLidos.length} novo(s)` : ''}`} aria-expanded={aberto} title="Avisos">
        <Icone nome="sino" />
        <span className="central-rotulo">Avisos</span>
        {naoLidos.length > 0 && <span className="central-contador num">{naoLidos.length > 99 ? '99+' : naoLidos.length}</span>}
      </button>
      {aberto && pos && createPortal(
        <div className="central-painel" role="dialog" aria-label="Avisos" ref={painel} style={{ top: pos.top, left: pos.left }}>
          <div className="central-cab">
            <b>Avisos</b>
            <div className="segmentado pequeno" role="group">
              <button className={so === 'novos' ? 'ativo' : ''} onClick={() => setSo('novos')}>Novos ({naoLidos.length})</button>
              <button className={so === 'todos' ? 'ativo' : ''} onClick={() => setSo('todos')}>Todos</button>
            </div>
          </div>
          {lista.length === 0 ? (
            <p className="central-vazio muted">{so === 'novos' ? 'Nada novo. Tudo em dia.' : 'Nenhum aviso ainda. Recebimentos, contas, atrasos, lembretes e aceites aparecem aqui.'}</p>
          ) : (
            <ul className="central-lista">
              {lista.map((a) => (
                <li key={a.id} className={a.lido_em ? 'lido' : 'novo'}>
                  <button type="button" onClick={() => abrir(a)}>
                    <span className={`central-icone t-${a.tipo}`}><Icone nome={ICONE[a.tipo] ?? 'sino'} /></span>
                    <span className="central-texto">
                      <b>{a.titulo}</b>
                      {a.corpo && <span className="small">{a.corpo}</span>}
                      <span className="muted small">{haQuanto(a.criado_em)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="central-rodape">
            {naoLidos.length > 0 && <button className="btn-link" onClick={() => void marcar(null)}>Marcar todos como lidos</button>}
            <span className="spacer" />
            <button className="btn-link" onClick={() => { setAberto(false); navegar('/configuracoes'); }}>Avisos no celular</button>
          </div>
        </div>, document.body,
      )}
    </div>
  );
}
