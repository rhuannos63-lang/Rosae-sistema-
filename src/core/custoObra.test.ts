import { describe, expect, it } from 'vitest';
import { obrasSemCusto } from './custoObra';

describe('obras sem custo lançado', () => {
  const obras = [
    { id: 'a', codigo: 'OB-1', nome: 'Reforma', status: 'em_execucao', modo: 'obra' as const },
    { id: 'b', codigo: 'OB-2', nome: 'Projeto', status: 'em_execucao', modo: 'escritorio' as const },
    { id: 'c', codigo: 'OB-3', nome: 'Construção', status: 'contratada', modo: 'obra' as const },
  ];
  it('só obra de campo, e só sem custo', () => expect(obrasSemCusto(obras, new Set(['c'])).map((o) => o.id)).toEqual(['a']));
});
