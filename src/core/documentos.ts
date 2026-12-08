// CPF, CNPJ e CEP: validação pelos dígitos verificadores, formatação e endereço no padrão
// do sistema ("Rua, número · Bairro, Cidade - UF"), que bairro_de() no banco entende.

export const digitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

export function cpfValido(v: string): boolean {
  const d = digitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function cnpjValido(v: string): boolean {
  const d = digitos(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((t, p, i) => t + p * Number(d[i]), 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

export function formatarDocumento(v: string): string {
  const d = digitos(v);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return v;
}

/** Aviso para mostrar abaixo do campo (null = nada a dizer). */
export function avisoDocumento(v: string, tipo: 'fisica' | 'juridica'): string | null {
  const d = digitos(v);
  if (!d) return null;
  if (tipo === 'juridica') {
    if (d.length > 14) return 'O CNPJ tem 14 números. Confira.';
    if (d.length === 11) return cpfValido(d) ? 'Isto parece um CPF. Troque o tipo para Pessoa física?' : 'O CNPJ tem 14 números. Confira.';
    if (d.length < 14) return null;
    return cnpjValido(d) ? null : 'CNPJ com dígito verificador errado. Confira os números.';
  }
  if (d.length === 14) return cnpjValido(d) ? 'Isto parece um CNPJ. Troque o tipo para Empresa?' : 'O CPF tem 11 números. Confira.';
  if (d.length < 11) return null;
  if (d.length > 11) return 'O CPF tem 11 números. Confira.';
  return cpfValido(d) ? null : 'CPF com dígito verificador errado. Confira os números.';
}

const titulo = (s: string) =>
  s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (m) => m.toLowerCase());

export interface PartesEndereco { logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null; cep?: string | null }

/** "Rua Roma, 469, apto 201 · Piratininga, Niterói - RJ" (o banco tira o bairro depois do ·). */
export function montarEndereco(p: PartesEndereco): string {
  const rua = [p.logradouro, p.numero, p.complemento].map((x) => (x ?? '').trim()).filter(Boolean).join(', ');
  const cidade = [p.cidade, p.uf].map((x) => (x ?? '').trim()).filter(Boolean).join(' - ');
  const lugar = [(p.bairro ?? '').trim(), cidade].filter(Boolean).join(', ');
  const cep = digitos(p.cep).length === 8 ? `CEP ${digitos(p.cep).replace(/(\d{5})(\d{3})/, '$1-$2')}` : '';
  return [rua, lugar].filter(Boolean).join(' · ') + (cep ? ` · ${cep}` : '');
}

/** Dados de CNPJ (BrasilAPI) no formato do cadastro. Nomes em caixa alta viram título. */
export function cadastroDoCnpj(r: Record<string, unknown>) {
  const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).trim() : '');
  const tel = digitos(s('ddd_telefone_1'));
  const ehMaiuscula = (x: string) => x && x === x.toUpperCase();
  const nome = s('nome_fantasia') || s('razao_social');
  return {
    nome: ehMaiuscula(nome) ? titulo(nome) : nome,
    razao_social: s('razao_social'),
    telefone: tel.length >= 10 ? tel.replace(/(\d{2})(\d{4,5})(\d{4})/, '($1) $2-$3') : '',
    email: s('email').toLowerCase(),
    endereco: montarEndereco({
      logradouro: [s('descricao_tipo_de_logradouro'), s('logradouro')].filter(Boolean).map(titulo).join(' ').replace(/^(\S+) \1 /i, '$1 '),
      numero: s('numero'), complemento: titulo(s('complemento')), bairro: titulo(s('bairro')), cidade: titulo(s('municipio')), uf: s('uf'), cep: s('cep'),
    }),
    situacao: s('descricao_situacao_cadastral'),
  };
}
