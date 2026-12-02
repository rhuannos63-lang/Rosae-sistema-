import { describe, expect, it } from 'vitest';
import { diasUteis, horasDoPeriodo, type Evento } from './agenda';

const ev = (p: Partial<Evento>): Evento => ({ id: p.ref ?? 'x', fonte: 'tarefa', ref: 'x', titulo: 'T', inicio: '2026-12-01', fim: '2026-12-01', cor: 'tarefa', feito: false, atrasado: false, ...p } as Evento);

describe('horas da agenda', () => {
  it('conta dias úteis', () => {
    expect(diasUteis('2026-11-30', '2026-12-06')).toBe(5); // segunda a domingo
    expect(diasUteis('2026-12-05', '2026-12-06')).toBe(0);
  });
  it('soma tarefa com hora, trabalho reservado e etapa', () => {
    const r = horasDoPeriodo([
      ev({ ref: 'a', hora: '09:00', horaFim: '10:30' }),
      ev({ ref: 'b', cor: 'trabalho', inicio: '2026-11-25', fim: '2026-12-02', titulo: 'Projeto' }),
      ev({ ref: 'c', fonte: 'etapa', inicio: '2026-12-03', fim: '2026-12-10' }),
      ev({ ref: 'd', fonte: 'receber', inicio: '2026-12-01', fim: '2026-12-01' }),
    ], '2026-11-30', '2026-12-06', 8);
    expect(r.itens.find((i) => i.chave === 'tarefa:a')?.horas).toBe(1.5);
    expect(r.itens.find((i) => i.chave === 'tarefa:b')?.horas).toBe(24); // seg, ter, qua
    expect(r.itens.find((i) => i.chave === 'etapa:c')?.horas).toBe(16); // qui, sex
    expect(r.itens.some((i) => i.fonte === 'receber')).toBe(false);
    expect(r.capacidade).toBe(40);
  });
});
