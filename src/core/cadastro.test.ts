import { describe, expect, it } from 'vitest';
import { pendenciasCadastro, pareceTeste } from './cadastro';

const base = { nome: 'Ana Paula', documento: '529.982.247-25', endereco: 'Rua A, 10 · Centro, Rio de Janeiro - RJ', tipo_pessoa: 'fisica' as const, eh_cliente: true, arquivado: false };
describe('cadastro de cliente a conferir', () => {
  it('completo não pede nada', () => expect(pendenciasCadastro(base)).toEqual([]));
  it('aponta documento e endereço', () => expect(pendenciasCadastro({ ...base, documento: null, endereco: '' })).toEqual(['sem CPF', 'sem endereço']));
  it('documento com dígito errado', () => expect(pendenciasCadastro({ ...base, documento: '529.982.247-24' })).toEqual(['documento não confere']));
  it('fornecedor e arquivado não entram', () => expect(pendenciasCadastro({ ...base, eh_cliente: false, documento: null })).toEqual([]));
  it('reconhece nome de teste', () => { expect(pareceTeste('Cliente Teste')).toBe(true); expect(pareceTeste('Testoni Engenharia')).toBe(false); });
});
