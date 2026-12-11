// Dados mestres da ROSAE que precisam estar completos antes de um documento formal
// (contrato, nota, proposta com valor jurídico). Enquanto a ME não abre, o CPF do
// responsável vale no lugar do CNPJ.
import { cnpjValido, cpfValido, digitos } from './documentos';

export type DadosEmpresa = {
  cnpj: string | null; endereco: string | null; registro_profissional: string | null; registro_conferido: boolean;
};

export type FaltaEmpresa = { campo: 'documento' | 'endereco' | 'registro' | 'registro_conferido'; texto: string };

export function documentoEmpresaValido(v: string | null | undefined): boolean {
  const d = digitos(v);
  return d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false;
}

/** O que falta nos dados da ROSAE para um documento formal. Lista vazia = pode emitir. */
export function faltasEmpresa(e: DadosEmpresa | null | undefined): FaltaEmpresa[] {
  const f: FaltaEmpresa[] = [];
  if (!documentoEmpresaValido(e?.cnpj)) {
    f.push({ campo: 'documento', texto: digitos(e?.cnpj) ? 'CNPJ (ou CPF) com número que não confere' : 'CNPJ, ou o seu CPF enquanto a ME não abre' });
  }
  if ((e?.endereco ?? '').trim().length < 8) f.push({ campo: 'endereco', texto: 'Endereço da ROSAE' });
  if (!(e?.registro_profissional ?? '').trim()) f.push({ campo: 'registro', texto: 'Número do CREA' });
  else if (!e?.registro_conferido) f.push({ campo: 'registro_conferido', texto: 'Confirmar que o número do CREA está certo' });
  return f;
}

export const textoFaltas = (f: FaltaEmpresa[]) => f.map((x) => x.texto).join(' · ');
