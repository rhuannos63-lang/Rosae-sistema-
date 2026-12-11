import { describe, expect, it } from 'vitest';
import { faltasEmpresa, documentoEmpresaValido } from './empresa';

const ok = { cnpj: '11.222.333/0001-81', endereco: 'Rua A, 10 · Centro, Rio de Janeiro - RJ', registro_profissional: 'CREA-RJ 2025104534', registro_conferido: true };

describe('dados da ROSAE para documento formal', () => {
  it('completo não tem falta', () => expect(faltasEmpresa(ok)).toEqual([]));
  it('CPF vale enquanto a ME não abre', () => {
    expect(documentoEmpresaValido('529.982.247-25')).toBe(true);
    expect(faltasEmpresa({ ...ok, cnpj: '52998224725' })).toEqual([]);
  });
  it('aponta o que falta', () => {
    const f = faltasEmpresa({ cnpj: '', endereco: null, registro_profissional: 'CREA', registro_conferido: false });
    expect(f.map((x) => x.campo)).toEqual(['documento', 'endereco', 'registro_conferido']);
  });
  it('número com dígito errado não passa', () => expect(faltasEmpresa({ ...ok, cnpj: '11.222.333/0001-80' })[0].campo).toBe('documento'));
  it('sem empresa carregada, falta tudo', () => expect(faltasEmpresa(null)).toHaveLength(3));
});
