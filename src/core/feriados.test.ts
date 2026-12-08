import { describe, expect, it } from 'vitest';
import { ehFeriado, feriadoEm, pascoa } from './feriados';
import { diasUteis } from './agenda';

describe('feriados', () => {
  it('calcula a Páscoa', () => {
    expect(pascoa(2026)).toBe('2026-04-05');
    expect(pascoa(2027)).toBe('2027-03-28');
    expect(pascoa(2025)).toBe('2025-04-20');
  });
  it('acha os móveis e os fixos', () => {
    expect(feriadoEm('2026-04-03')?.nome).toBe('Sexta-feira Santa');
    expect(feriadoEm('2026-02-17')?.nome).toBe('Carnaval');
    expect(feriadoEm('2026-06-04')?.nome).toBe('Corpus Christi');
    expect(feriadoEm('2026-12-25')?.nome).toBe('Natal');
    expect(feriadoEm('2026-12-24')).toBeNull();
  });
  it('ponto facultativo conta como dia útil', () => {
    expect(ehFeriado('2026-02-17')).toBe(false);
    expect(ehFeriado('2026-11-20')).toBe(true);
  });
  it('dias úteis descontam feriados', () => {
    // 21 a 25/12/2026: seg a sex, com o Natal na sexta.
    expect(diasUteis('2026-12-21', '2026-12-25')).toBe(4);
    expect(diasUteis('2026-12-14', '2026-12-18')).toBe(5);
  });
});
