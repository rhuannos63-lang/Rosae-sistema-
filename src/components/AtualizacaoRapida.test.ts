import { describe, expect, it } from 'vitest';
import { estadoApos, etapaSugerida } from './AtualizacaoRapida';

describe('atualização rápida da obra', () => {
  it('sugere a etapa em execução, senão a primeira por fazer', () => {
    expect(etapaSugerida([{ id: 'a', nome: 'A', estado: 'executado' }, { id: 'b', nome: 'B', estado: 'nao_iniciado' }, { id: 'c', nome: 'C', estado: 'em_execucao' }])?.id).toBe('c');
    expect(etapaSugerida([{ id: 'a', nome: 'A', estado: 'executado' }, { id: 'b', nome: 'B', estado: 'programado' }])?.id).toBe('b');
  });
  it('terminou conclui; começou inicia; andou numa não iniciada também inicia', () => {
    expect(estadoApos('terminou', 'em_execucao')).toBe('executado');
    expect(estadoApos('comecou', 'nao_iniciado')).toBe('em_execucao');
    expect(estadoApos('andou', 'programado')).toBe('em_execucao');
    expect(estadoApos('andou', 'em_execucao')).toBeNull();
  });
});
