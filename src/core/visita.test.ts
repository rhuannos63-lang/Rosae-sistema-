import { describe, expect, it } from 'vitest';
import { camposDe, respostasPadrao } from './orcamento';
import { descreverCampos, juntarRespostas, lerAnotacoes, validarRespostas } from './visita';

const campos = camposDe('projeto_estrutural');

describe('orçamento na visita', () => {
  it('lê o básico das anotações sem IA', () => {
    const r = lerAnotacoes('Casa térreo + 1, uns 180 m², com piscina e escada em L. Fica a 35 km. Cliente com pressa, prazo de 40 dias. Terreno em declive.', campos);
    expect(r).toMatchObject({ area: 180, pavimentos: 2, piscina: true, escada: 'l_u', distancia_km: 35, urgencia: true, prazo_dias: 40, declive: true });
  });
  it('entende número por extenso e "sem piscina"', () => {
    expect(lerAnotacoes('dois pavimentos, 95,5 m2, sem piscina', campos)).toMatchObject({ pavimentos: 2, area: 95.5, piscina: false });
  });
  it('descarta o que não existe ou não é válido', () => {
    expect(validarRespostas({ area: '-3', escada: 'torta', nada: 1, piscina: 'sim', pavimentos: '3' }, campos)).toEqual({ piscina: true, pavimentos: 3 });
    expect(validarRespostas({ escada: 'Em L ou U (com patamar)' }, campos)).toEqual({ escada: 'l_u' });
  });
  it('não passa por cima do que você já preencheu', () => {
    const padrao = respostasPadrao('projeto_estrutural');
    const { respostas, preenchidos } = juntarRespostas({ ...padrao, area: 200 }, { area: 180, piscina: true }, padrao);
    expect(respostas.area).toBe(200);
    expect(respostas.piscina).toBe(true);
    expect(preenchidos).toEqual(['piscina']);
  });
  it('descreve as perguntas sem funções', () => {
    const d = descreverCampos(campos);
    expect(JSON.parse(JSON.stringify(d))).toEqual(d);
    expect(d.find((c) => c.id === 'escada')?.opcoes?.length).toBe(4);
  });
});
