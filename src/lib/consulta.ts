import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagemErro } from './supabase';

// Memória curta das consultas: ao voltar a uma tela, ela aparece na hora com o que já foi
// carregado e se atualiza por trás (sem tela de "carregando" a cada clique).
const MEMORIA = new Map<string, { dados: unknown; em: number }>();
const VALIDADE_MS = 10 * 60_000;
function lembrar(chave: string, dados: unknown) {
  MEMORIA.delete(chave);
  MEMORIA.set(chave, { dados, em: Date.now() });
  if (MEMORIA.size > 120) MEMORIA.delete(MEMORIA.keys().next().value as string);
}
// Só guarda consultas cujas dependências são simples (ids, datas, textos): objetos grandes
// ficariam caros para comparar e mudam a cada carga.
function chaveDe(fn: () => unknown, deps: unknown[]): string | null {
  if (!deps.every((d) => d === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof d))) return null;
  return `${fn.toString()}|${deps.map(String).join('|')}`;
}
/** Esquece tudo (ao sair do sistema). */
export function esquecerConsultas() { MEMORIA.clear(); }

/** Carrega dados e expõe erro/recarregar. A função deve lançar em caso de erro. */
export function useConsulta<T>(fn: () => Promise<T>, deps: unknown[]) {
  const chave = chaveDe(fn, deps);
  const guardado = chave ? MEMORIA.get(chave) : undefined;
  const valido = guardado && Date.now() - guardado.em < VALIDADE_MS ? (guardado.dados as T) : null;
  const [dados, setDados] = useState<T | null>(valido);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(valido === null);
  const chaveAtual = useRef(chave);
  chaveAtual.current = chave;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const executar = useCallback(fn, deps);
  const recarregar = useCallback(async (silencioso?: boolean) => {
    if (!silencioso) setCarregando(true);
    try {
      const d = await executar();
      setDados(d);
      setErro(null);
      if (chaveAtual.current) lembrar(chaveAtual.current, d);
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setCarregando(false);
    }
  }, [executar]);
  useEffect(() => {
    // Com dados guardados: mostra já e atualiza sem piscar; sem eles, carrega normalmente.
    const g = chaveAtual.current ? MEMORIA.get(chaveAtual.current) : undefined;
    if (g && Date.now() - g.em < VALIDADE_MS) { setDados(g.dados as T); void recarregar(true); }
    else void recarregar();
  }, [recarregar]);
  const setDadosGuardando = useCallback((v: T | null | ((x: T | null) => T | null)) => {
    setDados((atual) => {
      const novo = typeof v === 'function' ? (v as (x: T | null) => T | null)(atual) : v;
      if (chaveAtual.current && novo !== null) lembrar(chaveAtual.current, novo);
      return novo;
    });
  }, []);
  const recarregarVisivel = useCallback(() => recarregar(), [recarregar]);
  return { dados, erro, carregando, recarregar: recarregarVisivel, setDados: setDadosGuardando };
}

/** Desembrulha a resposta do supabase-js, lançando o erro. */
export function ok<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data as T;
}

export function novaChave(): string {
  return crypto.randomUUID();
}

/**
 * Busca todas as linhas de uma consulta, em lotes. O banco devolve no máximo 1.000 linhas
 * por pedido; com muitos dados, uma lista simples cortaria o resto sem avisar.
 * `montar` recebe o intervalo (de, até) e devolve a consulta com `.range(de, ate)` aplicado.
 */
export async function todas<T>(montar: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>, lote = 1000, maximo = 50000): Promise<T[]> {
  const saida: T[] = [];
  for (let de = 0; de < maximo; de += lote) {
    const r = await montar(de, de + lote - 1);
    if (r.error) throw r.error;
    const pagina = r.data ?? [];
    saida.push(...pagina);
    if (pagina.length < lote) break;
  }
  return saida;
}

/** Mostra uma lista longa aos poucos (rápido mesmo com milhares de itens). */
export function useAosPoucos<T>(lista: T[], passo = 120): { visiveis: T[]; resta: number; mais: () => void } {
  const [n, setN] = useState(passo);
  useEffect(() => { setN(passo); }, [lista.length, passo]);
  return { visiveis: lista.slice(0, n), resta: Math.max(0, lista.length - n), mais: () => setN((x) => x + passo * 2) };
}
