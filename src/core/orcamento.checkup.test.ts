import { describe, expect, it } from 'vitest';
import { conferencia, gerarOrcamento, gerarOrcamentoServicos, respostasPadrao } from './orcamento';

describe('prazo editável e check-up', () => {
  const r = { ...respostasPadrao('projeto_estrutural'), area: 200 };
  it('usa o prazo escrito pelo Rhuann e guarda o sugerido', () => {
    const sug = gerarOrcamento('projeto_estrutural', r, {});
    const meu = gerarOrcamento('projeto_estrutural', { ...r, prazo_dias: 45 }, {});
    expect(meu.conteudo.prazo_total_dias).toBe(45);
    expect(meu.conteudo.prazo_sugerido_dias).toBe(sug.conteudo.prazo_total_dias);
    expect(meu.conteudo.etapas.reduce((t, e) => t + (e.prazo_dias ?? 0), 0)).toBe(45);
  });
  it('em vários serviços o prazo vale para o total', () => {
    const o = gerarOrcamentoServicos([{ tipo: 'projeto_estrutural', respostas: { ...r, prazo_dias: 60 } }, { tipo: 'laudo', respostas: respostasPadrao('laudo') }], {});
    expect(o.conteudo.prazo_total_dias).toBe(60);
  });
  it('perguntas novas não mudam o preço quando ficam em branco e somam quando respondidas', () => {
    const base = gerarOrcamento('projeto_estrutural', r, {}).principal.valor;
    expect(gerarOrcamento('projeto_estrutural', { ...r, escada: 'nenhuma' }, {}).principal.valor).toBe(base);
    expect(gerarOrcamento('projeto_estrutural', { ...r, escada: 'l_u', fundacao: 'profunda' }, {}).principal.valor).toBeGreaterThan(base);
  });
  it('check-up mostra o que falta confirmar', () => {
    const c = conferencia('projeto_estrutural', r);
    expect(c.total).toBeGreaterThan(10);
    expect(c.itens.find((i) => i.id === 'escada')?.ok).toBe(false);
    expect(c.itens.find((i) => i.id === 'area')?.ok).toBe(true);
    expect(conferencia('projeto_estrutural', { ...r, area: null }).itens.find((i) => i.id === 'area')?.ok).toBe(false);
  });
});
