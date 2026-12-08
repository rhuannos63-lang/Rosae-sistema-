// Feriados calculados no próprio sistema (sem internet): nacionais, os móveis pela Páscoa
// e os estaduais do RJ. Pontos facultativos (Carnaval, Corpus Christi) aparecem na agenda,
// mas contam como dia útil.

export type Feriado = { data: string; nome: string; curto: string; tipo: 'nacional' | 'estadual' | 'facultativo' };

const iso = (a: number, m: number, d: number) => new Date(Date.UTC(a, m - 1, d)).toISOString().slice(0, 10);

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(ano, mes, dia);
}

const cache = new Map<number, Feriado[]>();
export function feriadosDoAno(ano: number): Feriado[] {
  const c = cache.get(ano);
  if (c) return c;
  const [pa, pm, pd] = pascoa(ano).split('-').map(Number);
  const rel = (n: number) => iso(pa, pm, pd + n);
  const lista: Feriado[] = [
    { data: iso(ano, 1, 1), nome: 'Confraternização Universal', curto: 'Ano-Novo', tipo: 'nacional' },
    { data: rel(-48), nome: 'Carnaval', curto: 'Carnaval', tipo: 'facultativo' },
    { data: rel(-47), nome: 'Carnaval', curto: 'Carnaval', tipo: 'facultativo' },
    { data: rel(-2), nome: 'Sexta-feira Santa', curto: 'Sexta Santa', tipo: 'nacional' },
    { data: iso(ano, 4, 21), nome: 'Tiradentes', curto: 'Tiradentes', tipo: 'nacional' },
    { data: iso(ano, 4, 23), nome: 'São Jorge (RJ)', curto: 'São Jorge', tipo: 'estadual' },
    { data: iso(ano, 5, 1), nome: 'Dia do Trabalho', curto: 'Trabalho', tipo: 'nacional' },
    { data: rel(60), nome: 'Corpus Christi', curto: 'Corpus Christi', tipo: 'facultativo' },
    { data: iso(ano, 9, 7), nome: 'Independência', curto: 'Independência', tipo: 'nacional' },
    { data: iso(ano, 10, 12), nome: 'Nossa Senhora Aparecida', curto: 'Aparecida', tipo: 'nacional' },
    { data: iso(ano, 11, 2), nome: 'Finados', curto: 'Finados', tipo: 'nacional' },
    { data: iso(ano, 11, 15), nome: 'Proclamação da República', curto: 'República', tipo: 'nacional' },
    { data: iso(ano, 11, 20), nome: 'Consciência Negra', curto: 'Consc. Negra', tipo: 'nacional' },
    { data: iso(ano, 12, 25), nome: 'Natal', curto: 'Natal', tipo: 'nacional' },
  ].sort((x, y) => x.data.localeCompare(y.data)) as Feriado[];
  cache.set(ano, lista);
  return lista;
}

export function feriadoEm(data: string): Feriado | null {
  return feriadosDoAno(Number(data.slice(0, 4))).find((f) => f.data === data) ?? null;
}

/** Feriado que para o trabalho (nacional ou estadual); ponto facultativo não conta. */
export function ehFeriado(data: string): boolean {
  const f = feriadoEm(data);
  return Boolean(f && f.tipo !== 'facultativo');
}
