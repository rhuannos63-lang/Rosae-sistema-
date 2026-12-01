import { describe, expect, it } from 'vitest';
import { avancoPonderado, situacaoPrazo } from './painel';

describe('avanço da obra no painel', () => {
  it('pondera pelo peso e ignora canceladas', () => {
    expect(avancoPonderado([{ peso: 3, percentual: 100 }, { peso: 1, percentual: 0 }, { peso: 5, percentual: 0, estado: 'cancelado' }])).toBe(75);
  });
  it('executada conta como 100% e sem etapas é 0', () => {
    expect(avancoPonderado([{ peso: '1', percentual: '20', estado: 'executado' }])).toBe(100);
    expect(avancoPonderado([])).toBe(0);
  });
  it('situação do prazo', () => {
    expect(situacaoPrazo(null, '2026-12-01')).toBe('sem_prazo');
    expect(situacaoPrazo('2026-11-30', '2026-12-01')).toBe('atrasada');
    expect(situacaoPrazo('2026-12-05', '2026-12-01')).toBe('perto');
    expect(situacaoPrazo('2027-01-05', '2026-12-01')).toBe('em_dia');
  });
});
