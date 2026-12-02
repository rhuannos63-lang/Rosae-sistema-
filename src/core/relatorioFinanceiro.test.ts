import { describe, expect, it } from 'vitest';
import { fimMes, linhasResultado, periodoRelatorio, totalResultado } from './relatorioFinanceiro';

describe('relatório financeiro', () => {
  it('períodos prontos', () => {
    expect(periodoRelatorio('mes', '2026-12-01')).toEqual({ inicio: '2026-12-01', fim: '2026-12-01' });
    expect(periodoRelatorio('tri', '2026-12-15')).toEqual({ inicio: '2026-10-01', fim: '2026-12-15' });
    expect(periodoRelatorio('doze', '2026-12-15').inicio).toBe('2026-01-01');
    expect(periodoRelatorio('ano_passado', '2026-12-15')).toEqual({ inicio: '2025-01-01', fim: '2025-12-31' });
    expect(fimMes('2026-02-10')).toBe('2026-02-28');
  });
  it('resultado do mês e margem', () => {
    const [l] = linhasResultado([{ mes: '2026-11-01', receitas: '10000', outras_entradas: '50', custos_obra: '4000', despesas: '1000', retiradas: '2000' }]);
    expect(l.lucroBruto).toBe(600000);
    expect(l.operacional).toBe(500000);
    expect(l.sobra).toBe(305000);
    expect(l.margem).toBe(50);
    const t = totalResultado([l, { ...l, receitas: 0, custos: 0, lucroBruto: 0, despesas: 100000, operacional: -100000, outras: 0, retiradas: 0, sobra: -100000, margem: null }]);
    expect(t.operacional).toBe(400000);
    expect(t.margem).toBe(40);
  });
});
