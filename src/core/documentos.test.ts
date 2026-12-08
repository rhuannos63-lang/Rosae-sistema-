import { describe, expect, it } from 'vitest';
import { avisoDocumento, cadastroDoCnpj, cnpjValido, cpfValido, formatarDocumento, montarEndereco } from './documentos';

describe('documentos', () => {
  it('valida CPF e CNPJ', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cnpjValido('00.000.000/0001-91')).toBe(true);
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('11.222.333/0001-80')).toBe(false);
  });
  it('formata', () => {
    expect(formatarDocumento('52998224725')).toBe('529.982.247-25');
    expect(formatarDocumento('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatarDocumento('123')).toBe('123');
  });
  it('avisa só quando está completo e errado, ou no tipo trocado', () => {
    expect(avisoDocumento('5299', 'fisica')).toBeNull();
    expect(avisoDocumento('529.982.247-25', 'fisica')).toBeNull();
    expect(avisoDocumento('529.982.247-24', 'fisica')).toMatch(/CPF/);
    expect(avisoDocumento('11.222.333/0001-81', 'fisica')).toMatch(/Empresa/);
    expect(avisoDocumento('529.982.247-25', 'juridica')).toMatch(/Pessoa física/);
    expect(avisoDocumento('529.982.247-24', 'juridica')).toMatch(/14 números/);
    expect(avisoDocumento('11.222.333/0001-80', 'fisica')).toMatch(/11 números/);
  });
  it('monta endereço no padrão do sistema', () => {
    expect(montarEndereco({ logradouro: 'Rua Roma', numero: '469', bairro: 'Piratininga', cidade: 'Niterói', uf: 'RJ', cep: '24350000' }))
      .toBe('Rua Roma, 469 · Piratininga, Niterói - RJ · CEP 24350-000');
    expect(montarEndereco({ bairro: 'Manilha', cidade: 'Itaboraí', uf: 'RJ' })).toBe('Manilha, Itaboraí - RJ');
  });
  it('converte resposta de CNPJ', () => {
    const c = cadastroDoCnpj({ razao_social: 'GAFER ESTRUTURAS LTDA', nome_fantasia: '', ddd_telefone_1: '2126201234', email: 'CONTATO@GAFER.COM',
      descricao_tipo_de_logradouro: 'RUA', logradouro: 'DAS FLORES', numero: '12', complemento: '', bairro: 'ICARAI', municipio: 'NITEROI', uf: 'RJ', cep: '24220000' });
    expect(c.nome).toBe('Gafer Estruturas Ltda');
    expect(c.telefone).toBe('(21) 2620-1234');
    expect(c.email).toBe('contato@gafer.com');
    expect(c.endereco).toBe('Rua das Flores, 12 · Icarai, Niteroi - RJ · CEP 24220-000');
  });
});
