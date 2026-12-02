// Orçamento na visita: as anotações (digitadas ou ditadas no celular) viram respostas do
// orçamento. Com a IA ligada, ela lê o texto; sem IA, uma leitura local acha o básico
// (área, pavimentos, piscina, urgência, distância, prazo). Tudo volta como sugestão
// conferida aqui: só entram campos que existem, com tipos e opções válidos.
import type { Campo, Respostas } from './orcamento';

export type CampoDescrito = { id: string; rotulo: string; tipo: Campo['tipo']; unidade?: string; opcoes?: { valor: string; rotulo: string }[] };

/** O que a IA precisa saber de cada pergunta (sem funções, só dados). */
export function descreverCampos(campos: Campo[]): CampoDescrito[] {
  return campos.map((c) => ({
    id: c.id, rotulo: c.rotulo, tipo: c.tipo,
    ...(c.tipo === 'numero' && c.unidade ? { unidade: c.unidade } : {}),
    ...(c.tipo === 'escolha' ? { opcoes: c.opcoes.map((o) => ({ valor: o.valor, rotulo: o.rotulo })) } : {}),
  }));
}

const NUMEROS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const num = (s: string) => (NUMEROS[s] ?? Number(s.replace(/\./g, '').replace(',', '.')));

/** Só o que é válido para as perguntas deste serviço. */
export function validarRespostas(bruto: unknown, campos: Campo[]): Respostas {
  if (!bruto || typeof bruto !== 'object') return {};
  const r: Respostas = {};
  for (const c of campos) {
    const v = (bruto as Record<string, unknown>)[c.id];
    if (v === undefined || v === null || v === '') continue;
    if (c.tipo === 'numero') {
      const n = typeof v === 'number' ? v : typeof v === 'string' ? num(sem(v.trim())) : NaN;
      if (Number.isFinite(n) && n >= 0 && n < 1e7) r[c.id] = Math.round(n * 100) / 100;
    } else if (c.tipo === 'sim_nao') {
      if (typeof v === 'boolean') r[c.id] = v;
      else if (typeof v === 'string' && /^(sim|true|s)$/i.test(v.trim())) r[c.id] = true;
      else if (typeof v === 'string' && /^(nao|não|false|n)$/i.test(v.trim())) r[c.id] = false;
    } else if (c.tipo === 'escolha') {
      const o = c.opcoes.find((x) => x.valor === v || sem(x.rotulo) === sem(String(v)));
      if (o) r[c.id] = o.valor;
    } else if (typeof v === 'string' && v.trim()) {
      r[c.id] = v.trim().slice(0, 500);
    }
  }
  return r;
}

/** Leitura local (sem IA) das anotações: pega o básico com segurança. */
export function lerAnotacoes(texto: string, campos: Campo[]): Respostas {
  const t = sem(texto);
  const achado: Record<string, unknown> = {};
  const area = t.match(/(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros quadrados|metros2)/);
  if (area) achado.area = area[1];
  const pav = t.match(/(\d+|um|uma|dois|duas|tres|quatro|cinco)\s*(?:pavimentos?|andares|andar|pisos)\b/);
  if (pav) achado.pavimentos = pav[1];
  else if (/terreo\s*(?:\+|mais|e)\s*(?:1|um|primeiro)/.test(t)) achado.pavimentos = 2;
  else if (/\bterrea\b|so (?:o )?terreo/.test(t)) achado.pavimentos = 1;
  if (/\bsem piscina\b|nao tem piscina/.test(t)) achado.piscina = false; else if (/piscina/.test(t)) achado.piscina = true;
  if (/urgen|com pressa|o quanto antes|pra ontem/.test(t)) achado.urgencia = true;
  const km = t.match(/(\d+(?:[.,]\d+)?)\s*km\b/);
  if (km) achado.distancia_km = km[1];
  const prazo = t.match(/prazo (?:de )?(\d+)\s*dias/);
  if (prazo) achado.prazo_dias = prazo[1];
  const vao = t.match(/vao (?:livre )?(?:de |maior de )?(\d+(?:[.,]\d+)?)\s*m\b/);
  if (vao) achado.vao_max = vao[1];
  if (/balanco|marquise|varanda sem pilar/.test(t)) achado.balanco = true;
  if (/declive|desnivel|aclive|terreno inclinado/.test(t)) achado.declive = true;
  if (/subsolo|contencao|arrimo/.test(t)) achado.contencao = true;
  if (/escada (?:em )?(?:l|u)\b|escada com patamar/.test(t)) achado.escada = 'l_u';
  else if (/escada helicoidal|escada caracol|escada (?:em )?balanco/.test(t)) achado.escada = 'especial';
  else if (/escada reta|uma escada|tem escada/.test(t)) achado.escada = 'reta';
  return validarRespostas(achado, campos);
}

/** Junta a leitura às respostas atuais: o que você já preencheu fica, a leitura só completa. */
export function juntarRespostas(atuais: Respostas, lidas: Respostas, padrao: Respostas): { respostas: Respostas; preenchidos: string[] } {
  const respostas = { ...atuais };
  const preenchidos: string[] = [];
  for (const [k, v] of Object.entries(lidas)) {
    const atual = atuais[k];
    const intocado = atual === undefined || atual === null || atual === '' || atual === padrao[k];
    if (intocado && atual !== v) { respostas[k] = v; preenchidos.push(k); }
  }
  return { respostas, preenchidos };
}
