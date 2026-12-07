// Mensagens de envio da proposta (WhatsApp e e-mail). Objetivas, com o serviço e o local do
// cliente, o que vale conferir, a validade, como aprovar e um convite claro para tirar dúvidas.
// Sem acesso a banco: testável sem rede.
import { comConvite, type RedesEmpresa } from '../../supabase/functions/_shared/convite';
import { formatarData } from './datas';

/** Bairro a partir do endereço (mesma regra do banco, bairro_de): "Rua Roma, 469 · Piratininga, Niterói" → "Piratininga". */
export function bairroDe(local: string | null | undefined): string | null {
  let l = (local ?? '').trim();
  if (!l) return null;
  if (l.includes('·')) {
    l = (l.split('·')[1] ?? '').split(',')[0].trim();
  } else {
    const partes = l.split(/\s*,\s*/);
    let x = partes[0].trim();
    const semAcento = x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if ((/^(rua|r\.|av\.?|avenida|travessa|tv\.?|estrada|est\.|rodovia|rod\.|alameda|al\.|praca|largo|condominio)\b/.test(semAcento) || /\d/.test(x)) && partes.length > 1) {
      const achado = partes.slice(1).find((p) => p.trim() && !/^\s*\d/.test(p));
      if (achado) x = achado.trim();
    }
    l = x;
  }
  l = l.replace(/\s*[-/]\s*[A-Z]{2}\s*$/, '').trim();
  return l ? l.slice(0, 40) : null;
}

const minuscula = (t: string) => (/^[A-ZÀ-Ú][a-zà-ú]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** Título para o meio da frase: "Projeto estrutural · Escada metálica em balanço" → "projeto estrutural (escada metálica em balanço)".
 * Tira pedaços que são só o nome do cliente ("Troca de calha · Silvana"). Siglas e nomes próprios no meio ficam como estão. */
export function noMeioDaFrase(titulo: string, cliente?: string | null): string {
  const nomes = new Set((cliente ?? '').toLowerCase().split(/\s+/).filter((x) => x.length > 2));
  const partes = titulo.split(/\s+·\s+/).map((x) => x.trim()).filter((x) => x && !(nomes.size && x.toLowerCase().split(/\s+/).every((w) => nomes.has(w))));
  if (!partes.length) return minuscula(titulo.trim());
  const [principal, ...resto] = partes;
  return `${minuscula(principal)}${resto.length ? ` (${resto.map(minuscula).join(', ')})` : ''}`;
}

export type DadosMensagem = {
  cliente: string | null | undefined;
  titulo: string;
  /** Endereço da obra (o bairro entra na frase). */
  local?: string | null;
  versao: number;
  validade?: string | null;
  /** Link para ver, aceitar ou pedir ajuste (WhatsApp). No e-mail o botão já leva o link. */
  link?: string | null;
  /** O PDF vai anexado (WhatsApp com arquivo ou e-mail com anexo). */
  comPdf?: boolean;
  aditivo?: boolean;
  /** Quem assina: "Eng. Rhuann Rosa". */
  responsavel?: string | null;
  empresa?: RedesEmpresa | null;
};

const ASSINATURA_PADRAO = 'Rhuann Rosa';

export function assinatura(responsavel?: string | null): string {
  return `${(responsavel ?? '').trim() || ASSINATURA_PADRAO}\nROSAE Engenharia & Estruturas`;
}

function abertura(d: DadosMensagem): string {
  const primeiro = (d.cliente ?? '').trim().split(/\s+/)[0] ?? '';
  return primeiro ? `Olá, ${primeiro}! Tudo bem?` : 'Olá! Tudo bem?';
}

function assunto(d: DadosMensagem): string {
  const bairro = bairroDe(d.local);
  return `${noMeioDaFrase(d.titulo, d.cliente)}${bairro && !d.titulo.toLowerCase().includes(bairro.toLowerCase()) ? `, em ${bairro}` : ''}`;
}

/** Corpo comum (sem saudação, link e assinatura). `negrito` usa *texto* do WhatsApp. */
function corpo(d: DadosMensagem, negrito: (s: string) => string): string[] {
  const oQue = negrito(assunto(d));
  if (d.aditivo) {
    return [
      `Conforme conversamos, segue o aditivo para formalizar ${oQue}.`,
      'Nele estão o que será acrescentado, o valor, o impacto no prazo e a forma de pagamento. As demais condições do contrato continuam as mesmas.',
      'Ficou alguma dúvida? É só me responder por aqui.',
    ];
  }
  const intro = d.versao > 1
    ? `Segue a versão atualizada da proposta de ${oQue}, já com o que combinamos.`
    : `Conforme conversamos, segue a proposta da ROSAE para ${oQue}.`;
  return [
    intro,
    'Nela você encontra, de forma objetiva:\n• o que está e o que não está incluso\n• as responsabilidades de cada parte\n• prazo, investimento e forma de pagamento',
    'Se algo não ficou claro, ou se quiser ajustar escopo, prazo ou forma de pagamento, me responda por aqui. Se preferir, te ligo e explico os pontos principais em poucos minutos.',
  ];
}

function fechamento(d: DadosMensagem, onde: 'link' | 'pdf' | 'botao'): string {
  if (d.aditivo) return onde === 'pdf' ? 'Para formalizar, toque em “Aceitar” dentro do PDF.' : onde === 'botao' ? 'Para formalizar, toque no botão abaixo e confirme o aceite.' : 'Para formalizar, abra o link e confirme o aceite.';
  const validade = d.validade ? `A proposta vale até ${formatarData(d.validade)}. ` : '';
  const como = onde === 'pdf' ? 'Para aprovar, toque em “Aceitar esta proposta” dentro do PDF.'
    : onde === 'botao' ? 'Para aprovar, toque no botão abaixo. Por ele você também pode pedir um ajuste.'
    : 'Para aprovar, toque em “Aceitar” no link. Por ele você também pode pedir um ajuste.';
  return `${validade}${como}`;
}

/** WhatsApp: com o link (e o PDF anexado, quando houver), convite ao site e ao Instagram e assinatura. */
export function mensagemWhatsApp(d: DadosMensagem): string {
  const partes = [abertura(d), ...corpo(d, (s) => `*${s}*`)];
  if (d.link) partes.splice(2, 0, `${d.comPdf ? 'O PDF está anexado. Pelo link você vê no celular e responde' : 'Veja e responda por aqui'}:\n${d.link}`);
  partes.push(fechamento(d, d.link ? 'link' : 'pdf'));
  return comConvite(partes.join('\n\n'), assinatura(d.responsavel), d.aditivo ? null : d.empresa);
}

/** E-mail: o botão do link e o convite entram pelo modelo do e-mail; aqui vai só o texto. */
export function mensagemEmail(d: DadosMensagem): string {
  const partes = [abertura(d), ...corpo(d, (s) => s)];
  if (d.comPdf) partes.splice(2, 0, 'A proposta está em anexo, em PDF, e também no botão abaixo.');
  partes.push(fechamento(d, 'botao'));
  // O cartão da empresa já vai no rodapé do e-mail: aqui só quem assina.
  partes.push(`Um abraço,\n${(d.responsavel ?? '').trim() || ASSINATURA_PADRAO}`);
  return partes.join('\n\n');
}

/** Assunto do e-mail: "Proposta · Projeto estrutural · Ipanema | ROSAE Engenharia & Estruturas". */
export function assuntoEmail(d: Pick<DadosMensagem, 'titulo' | 'local' | 'aditivo'> & { codigo: string }): string {
  const bairro = bairroDe(d.local);
  const base = `${d.aditivo ? 'Aditivo' : 'Proposta'} ${d.codigo} · ${d.titulo}${bairro && !d.titulo.toLowerCase().includes(bairro.toLowerCase()) ? ` · ${bairro}` : ''}`;
  return `${base} | ROSAE Engenharia & Estruturas`.slice(0, 200);
}
