import { describe, expect, it } from 'vitest';
import { camposValidos, ferramentaVisita, lerVisita } from './visita.ts';
import type { Modelo } from './modelo.ts';

const campos = [
  { id: 'area', rotulo: 'Área construída', tipo: 'numero', unidade: 'm²' },
  { id: 'escada', rotulo: 'Escada', tipo: 'escolha', opcoes: [{ valor: 'reta', rotulo: 'Reta' }, { valor: 'l_u', rotulo: 'Em L ou U' }] },
  { id: 'piscina', rotulo: 'Tem piscina?', tipo: 'sim_nao' },
];

describe('IA na visita', () => {
  it('confere as perguntas vindas da tela', () => {
    expect(camposValidos(campos)?.length).toBe(3);
    expect(camposValidos([{ id: 'Area; drop', rotulo: 'x', tipo: 'numero' }])).toBeNull();
    expect(camposValidos([{ id: 'escada', rotulo: 'Escada', tipo: 'escolha', opcoes: [] }])).toBeNull();
    expect(camposValidos([])).toBeNull();
  });
  it('a ferramenta só aceita as opções do serviço', () => {
    const f = ferramentaVisita(camposValidos(campos)!);
    const props = (f.parametros.properties as Record<string, { properties: Record<string, { type: string; enum?: string[] }> }>).respostas.properties;
    expect(props.escada.enum).toEqual(['reta', 'l_u']);
    expect(props.area.type).toBe('number');
    expect(props.piscina.type).toBe('boolean');
  });
  it('devolve a leitura da IA e erra com clareza quando ela não usa a ferramenta', async () => {
    const ok: Modelo = { responder: () => Promise.resolve({ texto: '', bruto: null, chamadas: [{ id: '1', nome: 'visita_lida', args: { respostas: { area: 120 }, incertos: [] } }] }) };
    expect(await lerVisita(ok, 'Projeto estrutural', camposValidos(campos)!, '120 m2', null)).toEqual({ respostas: { area: 120 }, incertos: [] });
    const nada: Modelo = { responder: () => Promise.resolve({ texto: 'não sei', bruto: null, chamadas: [] }) };
    await expect(lerVisita(nada, 'x', camposValidos(campos)!, 'abc', null)).rejects.toThrow('não conseguiu');
  });
});
