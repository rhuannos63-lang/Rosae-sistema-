// Obras de campo (reforma, construção, reforço executado) sem nenhum custo lançado: o
// resultado aparece como 100% de margem, o que não é real. Projeto e laudo (escritório)
// ficam de fora: o custo principal ali é o seu tempo, não material.
export type ObraCusto = { id: string; codigo: string; nome: string; status: string; modo?: 'obra' | 'escritorio' | null };

export function obrasSemCusto(obras: ObraCusto[], comCusto: Set<string>): ObraCusto[] {
  return obras.filter((o) => o.modo !== 'escritorio' && !comCusto.has(o.id));
}
