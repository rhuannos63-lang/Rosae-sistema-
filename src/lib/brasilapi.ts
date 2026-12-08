import { cadastroDoCnpj, digitos, montarEndereco } from '../core/documentos';

// BrasilAPI: serviço público e gratuito (sem chave) com dados da Receita (CNPJ) e dos Correios (CEP).
const BASE = 'https://brasilapi.com.br/api';

async function pegar(caminho: string): Promise<Record<string, unknown> | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`${BASE}${caminho}`, { signal: ctl.signal });
    if (!r.ok) return null;
    return (await r.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function buscarCnpj(cnpj: string) {
  const d = digitos(cnpj);
  if (d.length !== 14) return null;
  const r = await pegar(`/cnpj/v1/${d}`);
  return r ? cadastroDoCnpj(r) : null;
}

export async function buscarCep(cep: string, numero = '') {
  const d = digitos(cep);
  if (d.length !== 8) return null;
  const r = await pegar(`/cep/v1/${d}`);
  if (!r) return null;
  const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : '');
  return montarEndereco({ logradouro: s('street'), numero, bairro: s('neighborhood'), cidade: s('city'), uf: s('state'), cep: d });
}
