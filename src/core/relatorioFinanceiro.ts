// Relatórios financeiros: períodos prontos e as contas do resultado (regime de caixa).
import { doBanco, type Centavos } from './dinheiro';
import { somarMeses } from './datas';

export type MesBanco = { mes: string; receitas: string | number; outras_entradas: string | number; custos_obra: string | number; despesas: string | number; retiradas: string | number };
export type LinhaResultado = {
  mes: string; receitas: Centavos; custos: Centavos; lucroBruto: Centavos; despesas: Centavos; operacional: Centavos;
  outras: Centavos; retiradas: Centavos; sobra: Centavos; margem: number | null;
};
export type OpcaoPeriodo = 'mes' | 'tri' | 'ano' | 'doze' | 'ano_passado';
export const PERIODOS: [OpcaoPeriodo, string][] = [['mes', 'Este mês'], ['tri', 'Últimos 3 meses'], ['doze', 'Últimos 12 meses'], ['ano', 'Este ano'], ['ano_passado', 'Ano passado']];

const inicioMes = (iso: string) => `${iso.slice(0, 7)}-01`;
const fimMes = (iso: string) => { const d = new Date(`${somarMeses(inicioMes(iso), 1)}T12:00:00Z`); d.setUTCDate(0); return d.toISOString().slice(0, 10); };

export function periodoRelatorio(opcao: OpcaoPeriodo, hoje: string): { inicio: string; fim: string } {
  const ano = hoje.slice(0, 4);
  switch (opcao) {
    case 'mes': return { inicio: inicioMes(hoje), fim: hoje };
    case 'tri': return { inicio: somarMeses(inicioMes(hoje), -2), fim: hoje };
    case 'doze': return { inicio: somarMeses(inicioMes(hoje), -11), fim: hoje };
    case 'ano': return { inicio: `${ano}-01-01`, fim: hoje };
    case 'ano_passado': return { inicio: `${Number(ano) - 1}-01-01`, fim: `${Number(ano) - 1}-12-31` };
  }
}
export { fimMes };

/** Resultado de cada mês: receita − custo de obra = lucro bruto; − despesas = operacional; ± outras e retiradas = sobra no caixa. */
export function linhasResultado(meses: MesBanco[]): LinhaResultado[] {
  return meses.map((m) => {
    const receitas = doBanco(m.receitas); const custos = doBanco(m.custos_obra); const despesas = doBanco(m.despesas);
    const outras = doBanco(m.outras_entradas); const retiradas = doBanco(m.retiradas);
    const lucroBruto = receitas - custos; const operacional = lucroBruto - despesas;
    return { mes: m.mes, receitas, custos, lucroBruto, despesas, operacional, outras, retiradas, sobra: operacional + outras - retiradas, margem: receitas ? Math.round((operacional / receitas) * 1000) / 10 : null };
  });
}

export function totalResultado(l: LinhaResultado[]): LinhaResultado {
  const s = (k: keyof LinhaResultado) => l.reduce((a, x) => a + (x[k] as number), 0);
  const receitas = s('receitas'); const operacional = s('operacional');
  return { mes: 'total', receitas, custos: s('custos'), lucroBruto: s('lucroBruto'), despesas: s('despesas'), operacional, outras: s('outras'), retiradas: s('retiradas'), sobra: s('sobra'), margem: receitas ? Math.round((operacional / receitas) * 1000) / 10 : null };
}
