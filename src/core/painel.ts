// Contas do painel: avanço físico ponderado da obra e situação do prazo.

export type EtapaAvanco = { peso: number | string; percentual: number | string; estado?: string };

/** Avanço físico da obra (0 a 100): média das etapas pelo peso; etapas canceladas ficam fora. */
export function avancoPonderado(etapas: EtapaAvanco[]): number {
  const validas = etapas.filter((e) => e.estado !== 'cancelado');
  const pesoTotal = validas.reduce((s, e) => s + (Number(e.peso) || 0), 0);
  if (pesoTotal <= 0) return 0;
  const feito = validas.reduce((s, e) => {
    const pct = e.estado === 'executado' || e.estado === 'conferido' ? 100 : Math.min(100, Math.max(0, Number(e.percentual) || 0));
    return s + (Number(e.peso) || 0) * pct;
  }, 0);
  return Math.round(feito / pesoTotal);
}

/** Situação do prazo: atrasada (passou da previsão), perto (até 7 dias) ou em dia. */
export function situacaoPrazo(previsao: string | null, hoje: string): 'atrasada' | 'perto' | 'em_dia' | 'sem_prazo' {
  if (!previsao) return 'sem_prazo';
  if (previsao < hoje) return 'atrasada';
  const dias = (Date.parse(previsao) - Date.parse(hoje)) / 86_400_000;
  return dias <= 7 ? 'perto' : 'em_dia';
}
