// Convite para o cliente conhecer a ROSAE no site e no Instagram, no fim da proposta enviada
// por e-mail e por WhatsApp. Sem acesso a banco e sem APIs do Deno: a tela (src) e a função
// de e-mail usam o mesmo texto, e tudo aqui é testável sem rede.

export type RedesEmpresa = { site?: string | null; instagram?: string | null };
export type Redes = {
  site: { url: string; rotulo: string } | null;
  instagram: { url: string; arroba: string } | null;
};

/** Aceita "rosaeengenharia.com", "www.rosaeengenharia.com/" ou "https://...". Devolve null se não parecer um endereço. */
export function normalizarSite(bruto: string | null | undefined): Redes['site'] {
  const s = (bruto ?? '').trim();
  if (!s || /\s/.test(s)) return null;
  const comProtocolo = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  let u: URL;
  try { u = new URL(comProtocolo); } catch { return null; }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return null;
  const caminho = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
  const rotulo = `${u.hostname.replace(/^www\./i, '')}${caminho}`.toLowerCase();
  return { url: `${u.protocol}//${u.hostname}${caminho}${u.search}`, rotulo };
}

/** Aceita "@rosae", "rosae", "instagram.com/rosae" ou o link completo. */
export function normalizarInstagram(bruto: string | null | undefined): Redes['instagram'] {
  let s = (bruto ?? '').trim();
  if (!s) return null;
  s = s.replace(/^https?:\/\//i, '').replace(/^(www\.)?(instagram\.com|instagr\.am)\//i, '').replace(/^@/, '');
  s = s.split(/[/?#]/)[0];
  if (!/^[a-z0-9._]{1,30}$/i.test(s)) return null;
  const nome = s.toLowerCase();
  return { url: `https://www.instagram.com/${nome}/`, arroba: `@${nome}` };
}

/** Site e Instagram oficiais da ROSAE: valem quando o cadastro da empresa está em branco. */
export const SITE_PADRAO = 'rosaeengenharia.com';
export const INSTAGRAM_PADRAO = '@eng.rhuannrosa';

/** Redes para o convite. Sem empresa (ex.: aditivo) não há convite; campo em branco usa o oficial da ROSAE. */
export function redesDaEmpresa(e: RedesEmpresa | null | undefined): Redes {
  if (!e) return { site: null, instagram: null };
  return {
    site: normalizarSite(e.site?.trim() ? e.site : SITE_PADRAO),
    instagram: normalizarInstagram(e.instagram?.trim() ? e.instagram : INSTAGRAM_PADRAO),
  };
}

export type Momento = 'proposta' | 'entrega';

/** Texto do convite. Não pede nada ("siga", "curta") e não fala em "antes e depois": aponta o que o
 * cliente encontra em cada lugar e por que isso ajuda na decisão (proposta) ou no uso (entrega). */
export function chamada(r: Redes, momento: Momento = 'proposta'): string {
  if (momento === 'entrega') {
    const insta = 'No Instagram publicamos orientações de uso, manutenção e cuidados com a estrutura.';
    const site = 'No site ficam os nossos serviços, caso você ou alguém próximo precise de projeto, reforço ou obra.';
    return [r.instagram ? insta : '', r.site ? site : ''].filter(Boolean).join(' ');
  }
  const site = 'no site, cada serviço explicado do primeiro contato à entrega';
  const insta = 'no Instagram, projetos e obras reais com a solução técnica explicada';
  return `Para conhecer melhor como a ROSAE trabalha antes de decidir: ${[r.site ? site : '', r.instagram ? insta : ''].filter(Boolean).join('; ')}.`;
}

/** Rótulos das duas referências, iguais no WhatsApp e nos botões do e-mail. */
export function rotulos(momento: Momento) {
  return momento === 'entrega'
    ? { site: 'Nossos serviços', instagram: 'Orientações e cuidados' }
    : { site: 'Como conduzimos cada serviço', instagram: 'Projetos e obras explicados' };
}

/** Bloco de texto para WhatsApp e para a versão em texto do e-mail. Vazio se nada estiver cadastrado. */
export function conviteTexto(e: RedesEmpresa | null | undefined, momento: Momento = 'proposta'): string {
  const r = redesDaEmpresa(e);
  if (!r.site && !r.instagram) return '';
  const t = rotulos(momento);
  if (momento === 'entrega') {
    const linhas = [chamada(r, momento)];
    if (r.instagram) linhas.push(`${t.instagram} (${r.instagram.arroba}): ${r.instagram.url}`);
    if (r.site) linhas.push(`${t.site}: ${r.site.url}`);
    return linhas.join('\n');
  }
  const linhas = ['Se quiser conhecer melhor o trabalho da ROSAE antes de decidir:'];
  if (r.site) linhas.push(`• ${t.site}: ${r.site.url}`);
  if (r.instagram) linhas.push(`• ${t.instagram} (${r.instagram.arroba}): ${r.instagram.url}`);
  return linhas.join('\n');
}

/** Junta a mensagem e o convite antes da assinatura, sem duplicar se o convite já estiver no texto. */
export function comConvite(mensagem: string, assinatura: string, e: RedesEmpresa | null | undefined, momento: Momento = 'proposta'): string {
  const convite = conviteTexto(e, momento);
  const corpo = mensagem.trim();
  return [corpo, convite && !corpo.includes(convite) ? convite : '', assinatura.trim()].filter(Boolean).join('\n\n');
}

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Bloco HTML do e-mail: fundo claro, cores sólidas, dois botões com contorno. Vazio se nada estiver cadastrado. */
export function conviteHtml(e: RedesEmpresa | null | undefined, cor = '#5b6b2e', momento: Momento = 'proposta'): string {
  const r = redesDaEmpresa(e);
  if (!r.site && !r.instagram) return '';
  const botao = (url: string, rotulo: string) =>
    `<a href="${escapar(url)}" style="display:inline-block;margin:0 8px 8px 0;border:1.5px solid ${cor};color:${cor};text-decoration:none;font-weight:bold;font-size:14px;padding:10px 18px;border-radius:999px">${escapar(rotulo)}</a>`;
  const t = rotulos(momento);
  const botoes = [
    r.site ? botao(r.site.url, t.site) : '',
    r.instagram ? botao(r.instagram.url, `${t.instagram} · ${r.instagram.arroba}`) : '',
  ].join('');
  return `<tr><td style="padding:0 28px 24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f2;border:1px solid #e2e4da;border-radius:10px"><tr><td style="padding:18px 20px">
<div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:${cor};font-weight:bold;margin:0 0 6px">${momento === 'entrega' ? 'Depois da entrega' : 'Antes de decidir'}</div>
<p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#3a3f30">${escapar(chamada(r, momento))}</p>
${botoes}
</td></tr></table></td></tr>`;
}
