// Painel: obras em andamento (avanço, prazo, chamados abertos) e o dinheiro dos próximos
// 15 dias. Tudo clicável: cada linha abre a obra, o chamado ou o lançamento.
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useConsulta, ok } from '../lib/consulta';
import { doBanco, formatar } from '../core/dinheiro';
import { formatarData, hoje, somarDias } from '../core/datas';
import { avancoPonderado, situacaoPrazo } from '../core/painel';
import type { VParcela } from '../lib/tipos';

type ObraLinha = { id: string; nome: string; codigo: string; status: string; data_previsao_fim: string | null; cliente: { nome: string } | null };
const STATUS: Record<string, string> = { aprovada: 'Aprovada', contratada: 'Contratada', em_execucao: 'Em execução' };

export function ObrasEmAndamento() {
  const h = hoje();
  const { dados } = useConsulta(async () => {
    const obras = ok(await supabase.from('obra').select('id, nome, codigo, status, data_previsao_fim, cliente:pessoa(nome)')
      .in('status', ['aprovada', 'contratada', 'em_execucao']).eq('arquivado', false).order('data_previsao_fim', { nullsFirst: false }).limit(12)) as unknown as ObraLinha[];
    const ids = obras.map((o) => o.id);
    if (!ids.length) return { obras, etapas: [], chamados: [] };
    const [et, pe] = await Promise.all([
      supabase.from('etapa').select('obra_id, peso, percentual, estado').in('obra_id', ids),
      supabase.from('pendencia').select('obra_id, prazo').in('obra_id', ids).eq('estado', 'aberta'),
    ]);
    return { obras, etapas: (ok(et) ?? []) as { obra_id: string; peso: string; percentual: string; estado: string }[], chamados: (ok(pe) ?? []) as { obra_id: string; prazo: string | null }[] };
  }, []);
  if (!dados) return <div className="card"><h2>Obras em andamento</h2><p className="muted small">Carregando…</p></div>;
  return (
    <div className="card">
      <div className="card-titulo"><div><h2>Obras em andamento</h2><div className="sub">Avanço físico, prazo e chamados abertos</div></div><Link to="/obras" className="small">Todas as obras</Link></div>
      {dados.obras.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nenhuma obra em andamento.</p> : (
        <ul className="painel-obras">
          {dados.obras.map((o) => {
            const av = avancoPonderado(dados.etapas.filter((e) => e.obra_id === o.id));
            const pz = situacaoPrazo(o.data_previsao_fim, h);
            const ch = dados.chamados.filter((c) => c.obra_id === o.id);
            const chAtras = ch.filter((c) => c.prazo && c.prazo < h).length;
            return (
              <li key={o.id}>
                <Link to={`/obras/${o.id}`} className="painel-obra">
                  <span className="painel-obra-nome"><b>{o.nome}</b><span className="muted small">{o.codigo}{o.cliente ? ` · ${o.cliente.nome}` : ''} · {STATUS[o.status] ?? o.status}</span></span>
                  <span className="painel-obra-barra" aria-label={`${av}% executado`}><span style={{ width: `${av}%` }} /></span>
                  <span className="num painel-obra-pct">{av}%</span>
                  <span className={`small painel-obra-prazo ${pz}`}>{pz === 'sem_prazo' ? 'Sem previsão' : pz === 'atrasada' ? `Atrasada desde ${formatarData(o.data_previsao_fim!).slice(0, 5)}` : `Até ${formatarData(o.data_previsao_fim!).slice(0, 5)}`}</span>
                </Link>
                {ch.length > 0 && <Link to="/pendencias?aba=chamados" className={`selo ${chAtras ? 'erro' : 'alerta'} painel-obra-chamados`}>{ch.length} chamado(s){chAtras ? `, ${chAtras} atrasado(s)` : ''}</Link>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ProximosVencimentos() {
  const h = hoje();
  const ate = somarDias(h, 15);
  const { dados } = useConsulta(async () => ok(await supabase.from('v_parcela').select('*').in('situacao', ['aberta', 'parcial', 'vencida']).eq('cancelado', false).lte('vencimento', ate).order('vencimento').limit(40)) as VParcela[], [ate]);
  if (!dados) return <div className="card"><h2>Próximos 15 dias</h2><p className="muted small">Carregando…</p></div>;
  const rec = dados.filter((p) => p.tipo === 'receber');
  const pag = dados.filter((p) => p.tipo === 'pagar');
  const soma = (l: VParcela[]) => l.reduce((s, p) => s + doBanco(p.saldo), 0);
  return (
    <div className="card">
      <div className="card-titulo"><div><h2>Próximos 15 dias</h2><div className="sub">Entra {formatar(soma(rec))} · sai {formatar(soma(pag))}</div></div><Link to="/financeiro?situacao=abertas" className="small">Ver no financeiro</Link></div>
      {dados.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nada vencendo nos próximos 15 dias.</p> : (
        <ul className="painel-venc">
          {dados.slice(0, 10).map((p) => (
            <li key={p.id}>
              <Link to={p.tipo === 'receber' && p.obra_id ? '/recebimentos' : `/financeiro/${p.lancamento_id}`}>
                <span className={`painel-venc-data${p.vencimento < h ? ' vencido' : p.vencimento === h ? ' hoje' : ''}`}>{p.vencimento < h ? 'Vencido' : p.vencimento === h ? 'Hoje' : formatarData(p.vencimento).slice(0, 5)}</span>
                <span className="painel-venc-desc"><b>{p.descricao}</b><span className="muted small">{p.pessoa_nome ?? p.obra_nome ?? p.categoria_nome}</span></span>
                <b className={`num ${p.tipo === 'receber' ? 'favoravel' : 'desfavoravel'}`}>{p.tipo === 'receber' ? '+' : '−'} {formatar(doBanco(p.saldo))}</b>
              </Link>
            </li>
          ))}
          {dados.length > 10 && <li className="muted small">E mais {dados.length - 10}.</li>}
        </ul>
      )}
    </div>
  );
}
