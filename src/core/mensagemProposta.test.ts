import { describe, expect, it } from 'vitest';
import { assuntoEmail, bairroDe, mensagemEmail, mensagemWhatsApp, noMeioDaFrase } from './mensagemProposta';

const empresa = { site: 'rosaeengenharia.com', instagram: '@eng.rhuannrosa' };

describe('mensagens de envio da proposta', () => {
  it('acha o bairro como o banco', () => {
    expect(bairroDe('Rua Roma, 469 · Piratininga, Niterói')).toBe('Piratininga');
    expect(bairroDe('Rua Professor Gabizo, 320 · Maracanã, Rio de Janeiro - RJ')).toBe('Maracanã');
    expect(bairroDe('Manilha, Itaboraí - RJ')).toBe('Manilha');
    expect(bairroDe('Rua das Flores, 12, Icaraí, Niterói')).toBe('Icaraí');
    expect(bairroDe('')).toBeNull();
  });

  it('título no meio da frase, sem o nome do cliente', () => {
    expect(noMeioDaFrase('Projeto estrutural · Escada metálica em balanço')).toBe('projeto estrutural (escada metálica em balanço)');
    expect(noMeioDaFrase('Troca de calha e impermeabilização · Silvana', 'Silvana')).toBe('troca de calha e impermeabilização');
    expect(noMeioDaFrase('ART de reforma')).toBe('ART de reforma');
  });

  it('WhatsApp: serviço, local, link, validade, convite para dúvidas e para o site', () => {
    const t = mensagemWhatsApp({ cliente: 'Ana Paula Samora', titulo: 'Responsabilidade técnica · Reforma da estrutura da cobertura', local: 'Rua Professor Gabizo, 320 · Maracanã',
      versao: 1, validade: '2026-12-22', link: 'https://x.dev/p/tok', responsavel: 'Eng. Rhuann Rosa', empresa });
    expect(t).toMatch(/^Olá, Ana! Tudo bem\?/);
    expect(t).toContain('*responsabilidade técnica (reforma da estrutura da cobertura), em Maracanã*');
    expect(t).toContain('https://x.dev/p/tok');
    expect(t).toContain('vale até 22/12/2026');
    expect(t).toMatch(/me responda por aqui/);
    expect(t).toContain('Como conduzimos cada serviço: https://rosaeengenharia.com');
    expect(t).toMatch(/Eng\. Rhuann Rosa\nROSAE Engenharia & Estruturas$/);
    expect(t).not.toMatch(/antes e (o )?depois|siga|curta|—/i);
  });

  it('nova versão e aditivo mudam o texto; aditivo sem convite', () => {
    expect(mensagemWhatsApp({ cliente: 'Thays', titulo: 'Reforma residencial completa', versao: 2, link: 'l' })).toContain('versão atualizada');
    const ad = mensagemWhatsApp({ cliente: 'Thays', titulo: 'Pintura extra', versao: 1, link: 'l', aditivo: true, empresa });
    expect(ad).toContain('aditivo');
    expect(ad).not.toContain('rosaeengenharia.com');
  });

  it('e-mail: texto sem link (vai no botão), anexo citado e assunto com o bairro', () => {
    const t = mensagemEmail({ cliente: 'Gafer Soluções', titulo: 'Projeto estrutural · Escada metálica em balanço', local: 'Ipanema', versao: 1, validade: '2026-12-19', comPdf: true });
    expect(t).toContain('em anexo, em PDF');
    expect(t).toContain('toque no botão abaixo');
    expect(t).not.toContain('http');
    expect(assuntoEmail({ codigo: 'PROP-2026-0014', titulo: 'Projeto estrutural · Escada metálica em balanço', local: 'Ipanema' }))
      .toBe('Proposta PROP-2026-0014 · Projeto estrutural · Escada metálica em balanço · Ipanema | ROSAE Engenharia & Estruturas');
  });
});
