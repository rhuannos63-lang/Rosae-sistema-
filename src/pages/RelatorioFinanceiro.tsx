// Relatórios financeiros: resultado mês a mês, para onde foi o dinheiro, resultado por obra,
// idade do a receber e do a pagar, e quem mais deve. Tudo clicável, para imprimir ou exportar.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useConsulta, ok } from '../lib/consulta';
import { Topo } from '../components/Layout';
import { Carregando, Erro, Vazio } from '../components/ui';
import { Icone } from '../components/Icone';
import { doBanco, formatar, type Centavos } from '../core/dinheiro';
import { formatarData, hoje, nomeMesCurto } from '../core/datas';
import { paraCsv, baixarArquivo } from '../core/exportar';
import { linhasResultado, periodoRelatorio, PERIODOS, totalResultado, type LinhaResultado, type MesBanco, type OpcaoPeriodo } from '../core/relatorioFinanceiro';

type Num = string | number;
type Dados = {
  periodo: { inicio: string; fim: string; hoje: string };
  meses: MesBanco[];
  categorias: { categoria: string; natureza: string; total: Num }[];
  obras: { obra_id: string; codigo: string; nome: string; status: string; recebido: Num; pago: Num; resultado: Num; a_receber: Num; a_pagar: Num }[];
  idade: Partial<Record<'receber' | 'pagar', Record<'a_vencer' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90', Num>>> | null;
  clientes: { pessoa_id: string | null; nome: string; aberto: Num; vencido: Num }[];
};
const FAIXAS: ['a_vencer' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90', string][] = [['a_vencer', 'A vencer'], ['d1_30', '1 a 30 dias'], ['d31_60', '31 a 60'], ['d61_90', '61 a 90'], ['d90', 'Mais de 90']];
const LINHAS: [keyof LinhaResultado, string, 'soma' | 'sub' | 'total'][] = [
  ['receitas', 'Recebido de clientes', 'soma'], ['custos', '(−) Custos das obras', 'sub'], ['lucroBruto', 'Lucro bruto', 'total'],
  ['despesas', '(−) Despesas da empresa e impostos', 'sub'], ['operacional', 'Resultado operacional', 'total'],
  ['outras', '(+) Outras entradas', 'soma'], ['retiradas', '(−) Pró-labore e retiradas', 'sub'], ['sobra', 'Sobra no caixa', 'total'],
];
const d = (v: Num | undefined | null) => doBanco(String(v ?? 0));

export function RelatorioFinanceiro() {
  const [params, setParams] = useSearchParams();
  const opcao = (params.get('periodo') as OpcaoPeriodo) || 'doze';
  const p = periodoRelatorio(opcao, hoje());
  const { dados, erro, carregando } = useConsulta(async () => ok(await supabase.rpc('relatorio_financeiro', { p_inicio: p.inicio, p_fim: p.fim })) as Dados, [p.inicio, p.fim]);
  const [ver, setVer] = useState<'meses' | 'total'>('meses');
  const linhas = linhasResultado(dados?.meses ?? []);
  const total = totalResultado(linhas);

  function exportar() {
    if (!dados) return;
    const reais = (c: Centavos) => (c / 100).toFixed(2).replace('.', ',');
    baixarArquivo(`resultado-${p.inicio}-a-${p.fim}.csv`, paraCsv([...linhas, total].map((l) => ({
      mes: l.mes === 'total' ? 'Total' : l.mes.slice(0, 7), recebido: reais(l.receitas), custos_obras: reais(l.custos), lucro_bruto: reais(l.lucroBruto),
      despesas: reais(l.despesas), operacional: reais(l.operacional), outras_entradas: reais(l.outras), retiradas: reais(l.retiradas), sobra: reais(l.sobra), margem: l.margem ?? '',
    }))), 'text/csv;charset=utf-8');
    if (dados.obras.length) baixarArquivo(`obras-${p.inicio}-a-${p.fim}.csv`, paraCsv(dados.obras.map((o) => ({
      codigo: o.codigo, obra: o.nome, recebido: reais(d(o.recebido)), pago: reais(d(o.pago)), resultado: reais(d(o.resultado)), a_receber: reais(d(o.a_receber)), a_pagar: reais(d(o.a_pagar)),
    }))), 'text/csv;charset=utf-8');
  }

  const cols = ver === 'meses' ? linhas : [];
  return (
    <>
      <Topo titulo="Relatórios financeiros" sub={<>Regime de caixa · {formatarData(p.inicio)} a {formatarData(p.fim)}</>}>
        <select value={opcao} onChange={(e) => setParams({ periodo: e.target.value }, { replace: true })} aria-label="Período" style={{ width: 'auto' }}>
          {PERIODOS.map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
        <button className="btn-secundario" onClick={exportar} disabled={!dados}><Icone nome="baixar" /> Exportar planilha</button>
        <button className="btn-secundario" onClick={() => window.print()}><Icone nome="imprimir" /> Imprimir</button>
      </Topo>
      <Erro mensagem={erro} />
      {carregando && !dados ? <Carregando /> : dados && (
        <div className="stack relatorio-fin">
          <div className="bi-faixa card" style={{ '--colunas': 4 } as React.CSSProperties}>
            <div className="bi-faixa-item"><span className="bi-faixa-rotulo">Recebido de clientes</span><b className="num">{formatar(total.receitas)}</b></div>
            <div className="bi-faixa-item"><span className="bi-faixa-rotulo">Custos das obras</span><b className="num">{formatar(total.custos)}</b><span className="bi-faixa-det">{total.receitas ? `${Math.round((total.custos / total.receitas) * 100)}% do recebido` : '—'}</span></div>
            <div className="bi-faixa-item"><span className="bi-faixa-rotulo">Resultado operacional</span><b className={`num ${total.operacional < 0 ? 'desfavoravel' : ''}`}>{formatar(total.operacional)}</b><span className="bi-faixa-det">{total.margem !== null ? `margem de ${String(total.margem).replace('.', ',')}%` : 'sem receita no período'}</span></div>
            <div className="bi-faixa-item"><span className="bi-faixa-rotulo">Sobra no caixa</span><b className={`num ${total.sobra < 0 ? 'desfavoravel' : ''}`}>{formatar(total.sobra)}</b><span className="bi-faixa-det">depois de retiradas</span></div>
          </div>

          <div className="card">
            <div className="card-titulo">
              <div><h2>Resultado</h2><div className="sub">O que entrou menos o que saiu, por grupo. Transferências entre contas ficam fora.</div></div>
              <div className="segmentado pequeno sem-impressao" role="group">
                <button className={ver === 'meses' ? 'ativo' : ''} onClick={() => setVer('meses')}>Mês a mês</button>
                <button className={ver === 'total' ? 'ativo' : ''} onClick={() => setVer('total')}>Só o total</button>
              </div>
            </div>
            <div className="tabela-wrap">
              <table className="tabela tabela-dre">
                <thead><tr><th />{cols.map((l) => <th key={l.mes} className="right">{nomeMesCurto(l.mes)}</th>)}<th className="right">Total</th></tr></thead>
                <tbody>
                  {LINHAS.map(([k, rot, tipo]) => (
                    <tr key={k} className={tipo === 'total' ? 'dre-total' : ''}>
                      <td>{rot}</td>
                      {cols.map((l) => <td key={l.mes} className={`right num ${tipo === 'total' && (l[k] as number) < 0 ? 'desfavoravel' : ''}`}>{formatar(l[k] as number)}</td>)}
                      <td className={`right num ${tipo === 'total' && (total[k] as number) < 0 ? 'desfavoravel' : ''}`}><b>{formatar(total[k] as number)}</b></td>
                    </tr>
                  ))}
                  <tr className="muted"><td>Margem operacional</td>{cols.map((l) => <td key={l.mes} className="right num">{l.margem === null ? '—' : `${String(l.margem).replace('.', ',')}%`}</td>)}<td className="right num">{total.margem === null ? '—' : `${String(total.margem).replace('.', ',')}%`}</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid bi-linha">
            <Categorias itens={dados.categorias} p={p} />
            <Idade idade={dados.idade} />
          </div>

          <div className="card">
            <div className="card-titulo"><div><h2>Resultado por obra</h2><div className="sub">Recebido e pago no período; a receber e a pagar em aberto hoje</div></div></div>
            {dados.obras.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nenhuma obra com movimento no período.</p> : (
              <div className="tabela-wrap">
                <table className="tabela">
                  <thead><tr><th>Obra</th><th className="right">Recebido</th><th className="right">Pago</th><th className="right">Resultado</th><th className="right">Margem</th><th className="right">A receber</th><th className="right">A pagar</th></tr></thead>
                  <tbody>
                    {dados.obras.map((o) => {
                      const rec = d(o.recebido); const res = d(o.resultado);
                      return (
                        <tr key={o.obra_id}>
                          <td><Link to={`/obras/${o.obra_id}?aba=financeiro`}>{o.nome}</Link> <span className="muted small">{o.codigo}</span></td>
                          <td className="right num">{formatar(rec)}</td>
                          <td className="right num">{formatar(d(o.pago))}</td>
                          <td className={`right num ${res < 0 ? 'desfavoravel' : 'favoravel'}`}>{formatar(res)}</td>
                          <td className="right num">{rec && !d(o.pago) && !d(o.a_pagar) ? <span className="selo alerta" title="Nenhum custo lançado: a margem real é menor">sem custo lançado</span> : rec ? `${Math.round((res / rec) * 100)}%` : '—'}</td>
                          <td className="right num">{formatar(d(o.a_receber))}</td>
                          <td className="right num">{formatar(d(o.a_pagar))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-titulo"><div><h2>Quem mais deve</h2><div className="sub">A receber em aberto por cliente, hoje</div></div><Link to="/recebimentos" className="small">Contratos e recebimentos</Link></div>
            {dados.clientes.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nada a receber em aberto.</p> : (
              <ul className="rel-barras com-det">
                {dados.clientes.map((c) => {
                  const max = d(dados.clientes[0].aberto) || 1;
                  return (
                    <li key={`${c.pessoa_id}-${c.nome}`}>
                      {c.pessoa_id ? <Link to={`/pessoas?busca=${encodeURIComponent(c.nome)}`}>{c.nome}</Link> : <span>{c.nome}</span>}
                      <span className="rel-barra"><span style={{ width: `${(d(c.aberto) / max) * 100}%` }} /></span>
                      <b className="num">{formatar(d(c.aberto))}</b>
                      <span className={`small ${d(c.vencido) > 0 ? 'desfavoravel' : 'muted'}`}>{d(c.vencido) > 0 ? `${formatar(d(c.vencido))} vencido` : 'em dia'}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const ENTRA = ['receita_servico', 'reembolso_cliente', 'rendimento', 'aporte', 'outras_entradas'];
function Categorias({ itens, p }: { itens: Dados['categorias']; p: { inicio: string; fim: string } }) {
  const saidas = itens.filter((c) => !ENTRA.includes(c.natureza));
  const entradas = itens.filter((c) => ENTRA.includes(c.natureza));
  const max = Math.max(1, ...itens.map((c) => Math.abs(d(c.total))));
  const lista = (l: Dados['categorias']) => (
    <ul className="rel-barras">
      {l.map((c) => (
        <li key={c.categoria}>
          <Link to={`/contas?grupo=${ENTRA.includes(c.natureza) ? 'recebido' : 'operacional'}&inicio=${p.inicio}&fim=${p.fim}`}>{c.categoria}</Link>
          <span className={`rel-barra ${ENTRA.includes(c.natureza) ? '' : 'saida'}`}><span style={{ width: `${(Math.abs(d(c.total)) / max) * 100}%` }} /></span>
          <b className="num">{formatar(Math.abs(d(c.total)))}</b>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="card">
      <div className="card-titulo"><div><h2>Por categoria</h2><div className="sub">De onde veio e para onde foi</div></div></div>
      {itens.length === 0 ? <Vazio titulo="Sem movimento no período" /> : (
        <>
          {entradas.length > 0 && <><h3 className="rel-sub">Entradas</h3>{lista(entradas)}</>}
          {saidas.length > 0 && <><h3 className="rel-sub">Saídas</h3>{lista(saidas)}</>}
        </>
      )}
    </div>
  );
}

function Idade({ idade }: { idade: Dados['idade'] }) {
  const bloco = (tipo: 'receber' | 'pagar') => {
    const f = idade?.[tipo];
    const total = FAIXAS.reduce((s, [k]) => s + d(f?.[k]), 0);
    return (
      <div className="rel-idade">
        <div className="row"><b>{tipo === 'receber' ? 'A receber' : 'A pagar'}</b><span className="spacer" /><Link className="small" to={`/financeiro?tipo=${tipo}&situacao=abertas`}>{formatar(total)}</Link></div>
        <div className="rel-idade-barra" aria-hidden>
          {FAIXAS.map(([k]) => { const v = d(f?.[k]); return v > 0 ? <span key={k} className={`f-${k}`} style={{ width: `${(v / (total || 1)) * 100}%` }} /> : null; })}
        </div>
        <ul className="rel-idade-lista">
          {FAIXAS.map(([k, r]) => (
            <li key={k}><span className={`ponto f-${k}`} /> {r}<span className="spacer" /><Link className="num" to={`/financeiro?tipo=${tipo}&situacao=${k === 'a_vencer' ? 'abertas' : 'vencida'}`}>{formatar(d(f?.[k]))}</Link></li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <div className="card">
      <div className="card-titulo"><div><h2>Idade das contas em aberto</h2><div className="sub">Há quanto tempo venceu o que ainda não foi pago</div></div></div>
      {bloco('receber')}
      {bloco('pagar')}
    </div>
  );
}
