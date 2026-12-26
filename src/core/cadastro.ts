// O que falta num cadastro de cliente para ele ir para proposta formal, contrato e nota.
import { cnpjValido, cpfValido, digitos } from './documentos';

type P = { nome: string; documento: string | null; endereco: string | null; tipo_pessoa: 'fisica' | 'juridica'; eh_cliente: boolean; arquivado: boolean };

export const pareceTeste = (nome: string) => /\b(teste|test|exemplo|fulano|ciclano|xxx|asdf)\b/i.test(nome.normalize('NFD').replace(/[̀-ͯ]/g, ''));

export function pendenciasCadastro(p: P): string[] {
  if (!p.eh_cliente || p.arquivado) return [];
  const f: string[] = [];
  const d = digitos(p.documento);
  if (!d) f.push(p.tipo_pessoa === 'juridica' ? 'sem CNPJ' : 'sem CPF');
  else if (!(d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false)) f.push('documento não confere');
  if ((p.endereco ?? '').trim().length < 8) f.push('sem endereço');
  if (pareceTeste(p.nome)) f.push('parece cadastro de teste');
  return f;
}
