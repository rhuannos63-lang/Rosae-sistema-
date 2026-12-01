// Gerador do orçamento automático: um ou mais serviços → perguntas → pacotes com preço ao vivo.
// Usado na tela "Novo orçamento" e na aba "Orçamento automático" do editor de proposta.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from './Icone';
import { formatar } from '../core/dinheiro';
import { CampoValor } from './ui';
import type { ValoresManuais } from '../core/proposta';
import {
  CAMPOS_GERAIS, conferencia, DEFINICOES, gerarOrcamentoServicos, respostasPadrao, TIPOS, usaCondicoes,
  type Campo, type Contexto, type Orcamento, type Pacote, type Respostas, type Servico, type TipoServico,
} from '../core/orcamento';
import { codigosDe, CONDICAO_OCUPADO } from '../core/condicoes';
import { SeletorCondicoes } from './SeletorCondicoes';
import type { TabelaPrecos } from '../lib/orcamentoParametros';
import { EncaixeAgenda, useFila } from './EncaixeAgenda';

const reais = (v: number) => formatar(Math.round(v * 100));
const SIGLA: Record<TipoServico, string> = { projeto_estrutural: 'PE', projeto_arquitetonico: 'PA', reforco: 'RE', reforma: 'RF', construcao: 'CO', regularizacao: 'RI', laudo: 'LT', pericia: 'PT' };
const ehTipo = (t: string): t is TipoServico => (TIPOS as string[]).includes(t);
const IDS_GERAIS = CAMPOS_GERAIS.map((c) => c.id);

/**
 * tipo/respostas: o serviço principal (as respostas dele guardam também prazo, deslocamento e pagamento).
 * extras: os outros serviços da mesma proposta. valores: o preço que você definiu para cada pacote.
 */
export type EstadoGerador = { tipo: TipoServico | null; respostas: Respostas; pacote: 1 | 2 | 3; valores?: ValoresManuais; extras?: Servico[]; tiradas?: string[] };

type GeradorSalvo = { tipo: string; respostas: Respostas; pacote: number; valores?: ValoresManuais; extras?: { tipo: string; respostas: Respostas }[]; tiradas?: string[] };
export function estadoInicial(g?: GeradorSalvo | null): EstadoGerador {
  if (g && ehTipo(g.tipo)) {
    const tipo = g.tipo;
    const extras = (g.extras ?? []).filter((x) => ehTipo(x.tipo) && x.tipo !== tipo).map((x) => ({ tipo: x.tipo as TipoServico, respostas: { ...respostasPadrao(x.tipo as TipoServico), ...x.respostas } }));
    return { tipo, respostas: { ...respostasPadrao(tipo), ...g.respostas }, pacote: (Math.min(3, Math.max(1, g.pacote)) as 1 | 2 | 3), valores: g.valores ?? {}, extras, tiradas: g.tiradas ?? [] };
  }
  return { tipo: null, respostas: {}, pacote: 2 };
}

/** Todos os serviços do estado, o principal primeiro. */
export function servicosDo(e: EstadoGerador): Servico[] {
  return e.tipo ? [{ tipo: e.tipo, respostas: e.respostas }, ...(e.extras ?? [])] : [];
}

/** Liga ou desliga um serviço. O primeiro escolhido é o principal; tirar o principal promove o seguinte. */
export function alternarServico(e: EstadoGerador, t: TipoServico): EstadoGerador {
  const extras = e.extras ?? [];
  const gerais = Object.fromEntries(IDS_GERAIS.filter((id) => id in e.respostas).map((id) => [id, e.respostas[id]]));
  if (!e.tipo) return { tipo: t, respostas: respostasPadrao(t), pacote: 2, valores: {}, extras: [] };
  if (t === e.tipo) {
    if (!extras.length) return { tipo: null, respostas: {}, pacote: 2, valores: {}, extras: [] };
    const [novo, ...resto] = extras;
    return { ...e, tipo: novo.tipo, respostas: { ...novo.respostas, ...gerais }, extras: resto, valores: {} };
  }
  if (extras.some((x) => x.tipo === t)) return { ...e, extras: extras.filter((x) => x.tipo !== t), valores: {} };
  return { ...e, extras: [...extras, { tipo: t, respostas: respostasPadrao(t) }], valores: {} };
}

export function OrcamentoGerador({ estado, setEstado, precos, contexto, podeFinanceiro, acao, propostaId }: {
  estado: EstadoGerador; setEstado: (e: EstadoGerador) => void; precos: TabelaPrecos; contexto: Contexto; podeFinanceiro: boolean;
  acao: (o: Orcamento) => React.ReactNode;
  /** Proposta sendo editada (não conta como trabalho na fila da agenda). */
  propostaId?: string | null;
}) {
  const { tipo, respostas, pacote, valores, tiradas } = estado;
  const servicos = useMemo(() => servicosDo(estado), [estado]);
  const fila = useFila(propostaId);
  // O início previsto vem da agenda: o primeiro dia livre depois dos trabalhos já aceitos e em aberto.
  const inicio = contexto.base?.data_inicio || fila?.livre || null;
  const orc = useMemo(() => {
    if (!servicos.length) return null;
    const o = gerarOrcamentoServicos(servicos, precos, pacote, { ...contexto, valores, tiradas });
    return inicio ? { ...o, conteudo: { ...o.conteudo, data_inicio: inicio } } : o;
  }, [servicos, pacote, precos, contexto, valores, tiradas, inicio]);
  const [verLinhas, setVerLinhas] = useState(!!tiradas?.length);
  // Tirar um item sugerido: sai do preço, do escopo e do incluso. O preço que você definiu volta à tabela.
  const tirarLinha = (titulo: string) => setEstado({ ...estado, tiradas: [...(tiradas ?? []), titulo], valores: {} });
  const voltarLinha = (titulo: string) => setEstado({ ...estado, tiradas: (tiradas ?? []).filter((t) => t !== titulo), valores: {} });
  const varios = servicos.length > 1;

  /** Muda uma resposta: do principal (k = 0, onde ficam também as condições gerais) ou de um serviço extra. */
  const set = (k: number, id: string, v: Respostas[string]) => {
    if (k === 0) return setEstado({ ...estado, respostas: { ...respostas, [id]: v } });
    setEstado({ ...estado, extras: (estado.extras ?? []).map((x, i) => (i === k - 1 ? { ...x, respostas: { ...x.respostas, [id]: v } } : x)) });
  };
  const definirValor = (k: 1 | 2 | 3, v: number | null) => {
    const n = { ...valores };
    if (v && v > 0) n[k] = v; else delete n[k];
    setEstado({ ...estado, valores: n });
  };

  return (
    <div className="gerador">
      <p className="muted small gerador-dica">
        {servicos.length ? 'Toque em outro serviço para incluir na mesma proposta, ou no marcado para tirar.' : 'Escolha o serviço. Pode marcar mais de um: todos entram na mesma proposta.'}
      </p>
      <div className="tipos-servico" role="group" aria-label="Serviços da proposta">
        {TIPOS.map((t) => {
          const pos = servicos.findIndex((x) => x.tipo === t);
          return (
            <button key={t} type="button" role="checkbox" aria-checked={pos >= 0} className={`tipo-card${pos >= 0 ? ' ativo' : ''}`} onClick={() => setEstado(alternarServico(estado, t))}>
              <span className="tipo-sigla">{SIGLA[t]}</span>
              {pos >= 0 && varios && <span className="tipo-ordem" aria-hidden="true">{pos + 1}</span>}
              <b>{DEFINICOES[t].nome}</b>
              <span>{DEFINICOES[t].chamada}</span>
            </button>
          );
        })}
      </div>

      {tipo && orc && (
        <div className="gerador-corpo">
          <div className="stack gerador-perguntas-lista">
            {servicos.map((sv, k) => (
              <div className="card gerador-perguntas" key={sv.tipo}>
                <div className="card-titulo">
                  <div>
                    <h2>{varios ? `${k + 1}. ${DEFINICOES[sv.tipo].nome}` : 'Dados do serviço'}</h2>
                    <div className="sub">{k === 0 ? 'O preço, o prazo e os textos se ajustam enquanto você preenche.' : 'Entra na mesma proposta, como um grupo próprio do escopo.'}</div>
                  </div>
                  <div className="row" style={{ gap: 12 }}>
                    <Link className="btn-link small" to={`/orcamento/precos?tipo=${sv.tipo}`}>Ajustar tabela de preços</Link>
                    {varios && <button type="button" className="btn-link small" onClick={() => setEstado(alternarServico(estado, sv.tipo))}>Tirar da proposta</button>}
                  </div>
                </div>
                <CheckUp tipo={sv.tipo} respostas={sv.respostas} k={k} />
                <div className="grid grid-2">
                  {DEFINICOES[sv.tipo].campos.filter((c) => !c.se || c.se(sv.respostas)).map((c) => <div key={c.id} id={`campo-${k}-${c.id}`} className="campo-ancora"><CampoGerador c={c} valor={sv.respostas[c.id]} aoMudar={(v) => set(k, c.id, v)} /></div>)}
                </div>
              </div>
            ))}
            <div className="card gerador-perguntas">
              <div className="card-titulo">
                <div><h2>Prazo, deslocamento e pagamento</h2><div className="sub">{varios ? 'Valem para a proposta inteira.' : 'Condições da proposta.'}</div></div>
              </div>
              {orc.conteudo.prazo_sugerido_dias ? (
                <div className={`prazo-sugerido${respostas.prazo_dias ? ' meu' : ''}`}>
                  <Icone nome="relogio" />
                  <span>Prazo sugerido: <b>{orc.conteudo.prazo_sugerido_dias} dias</b>{respostas.urgencia ? ' (já com urgência)' : ''}
                    {respostas.prazo_dias ? <> · usando o seu: <b>{orc.conteudo.prazo_total_dias} dias</b></> : '. Para usar outro, escreva em "Seu prazo".'}</span>
                  {respostas.prazo_dias ? <button type="button" className="btn-link small" onClick={() => set(0, 'prazo_dias', null)}>Voltar ao sugerido</button> : null}
                </div>
              ) : null}
              <div className="grid grid-2">
                {CAMPOS_GERAIS.filter((c) => !c.se || c.se(respostas)).map((c) => <CampoGerador key={c.id} c={c} valor={respostas[c.id]} aoMudar={(v) => set(0, c.id, v)} />)}
              </div>
            </div>
            {servicos.some((sv) => usaCondicoes(sv.tipo)) && (contexto.condicoes?.length ?? 0) > 0 && (
              <div className="card gerador-perguntas">
                <div className="card-titulo">
                  <div><h2>Condições do local e logística</h2><div className="sub">Marque o que deixa a obra mais trabalhosa. O acréscimo entra numa linha própria{varios ? ', só nos serviços de execução' : ''}, e a proposta explica o que foi considerado.</div></div>
                </div>
                <SeletorCondicoes base={contexto.condicoes ?? []} marcadas={codigosDe(respostas.condicoes)} aoMudar={(cs) => set(0, 'condicoes', cs.join(',') || null)}
                  ocultar={servicos.filter((sv) => usaCondicoes(sv.tipo)).every((sv) => DEFINICOES[sv.tipo].campos.some((c) => c.id === 'ocupado')) ? [CONDICAO_OCUPADO] : []} />
                {podeFinanceiro && <Link className="btn-link small" to="/orcamento/composicoes?aba=condicoes">Ajustar os percentuais</Link>}
              </div>
            )}
          </div>

          <aside className="gerador-lateral">
            <div className="card">
              <h2 style={{ marginBottom: 10 }}>{orc.pacotes.length > 1 ? 'Escolha o pacote da proposta' : 'Honorários'}</h2>
              {varios && <p className="muted small" style={{ margin: '-4px 0 10px' }}>{servicos.length} serviços somados: cada pacote junta o mesmo pacote de cada serviço.</p>}
              <div className="pacotes-escolha">
                {orc.pacotes.map((p) => (
                  <button key={p.numero} type="button" className={`pacote-card${orc.principal.numero === p.numero ? ' ativo' : ''}`} onClick={() => setEstado({ ...estado, pacote: p.numero })}>
                    <span className="pacote-nome">{p.nome}{p.numero === 2 && orc.pacotes.length > 1 && <span className="selo">recomendado</span>}</span>
                    <span className="pacote-valor num">{reais(p.valor)}</span>
                    <span className="pacote-sub">{p.subtitulo}</span>
                    {valores?.[p.numero] ? <span className="pacote-ajustado">Seu preço · pela tabela {reais(p.calculado)}</span> : null}
                  </button>
                ))}
              </div>
              {orc.pacotes.length > 1 && <p className="muted small" style={{ margin: '8px 0 0' }}>O pacote escolhido é o valor da proposta. Os outros aparecem lado a lado para o cliente comparar.</p>}
              <PrecoManual key={`${tipo}-${orc.principal.numero}`} pacote={orc.principal} manual={!!valores?.[orc.principal.numero]} varios={orc.pacotes.length > 1} aoMudar={(v) => definirValor(orc.principal.numero, v)} />
              <dl className="dl" style={{ marginTop: 12 }}>
                <dt>Prazo</dt><dd><b>{orc.conteudo.prazo_total_dias} dias</b> em {orc.conteudo.etapas.length} etapas</dd>
                <dt>Pagamento</dt><dd>{orc.conteudo.pagamento.parcelas.length} parcela(s)</dd>
              </dl>
              {!contexto.base?.data_inicio && <div style={{ marginTop: 10 }}><EncaixeAgenda fila={fila} dias={orc.conteudo.prazo_total_dias ?? 0} inicio={fila?.livre} /></div>}
              {podeFinanceiro && orc.analise.preco > 0 && (
                <div className="analise-interna">
                  <div className="small muted">Só você vê · não vai para o cliente</div>
                  <div className="analise-linha"><span>Custo estimado</span><b className="num">{reais(orc.analise.custo)}</b></div>
                  <div className="analise-linha"><span>Margem estimada</span><b className="num" style={{ color: orc.analise.margem_pct < 15 ? 'var(--desfavoravel)' : 'var(--favoravel)' }}>{reais(orc.analise.margem)} · {orc.analise.margem_pct.toFixed(0)}%</b></div>
                  {orc.analise.valor_hora && <div className="analise-linha"><span>Sua hora neste serviço</span><b className="num">{reais(orc.analise.valor_hora)}/h · {orc.analise.horas} h</b></div>}
                </div>
              )}
              {orc.avisos.length > 0 && (
                <ul className="avisos-gerador">{orc.avisos.map((a) => <li key={a}><Icone nome="alerta" />{a}</li>)}</ul>
              )}
              <div className="stack" style={{ marginTop: 12 }}>{acao(orc)}</div>
              <button type="button" className="btn-link small" onClick={() => setVerLinhas((v) => !v)}>{verLinhas ? 'Esconder' : 'Ver e ajustar'} os itens do preço</button>
              {verLinhas && (
                <>
                  <p className="muted small" style={{ margin: '6px 0 0' }}>Itens sugeridos pelo sistema. Toque no × para tirar um item do orçamento (sai do preço, do escopo e do incluso).</p>
                  <table className="tabela" style={{ marginTop: 6 }}>
                    <tbody>
                      {orc.principal.linhas.map((l, k) => (
                        <tr key={k}>
                          <td className="small">{varios ? <span className="muted">{DEFINICOES[orc.tipos[l.servico ?? 0]].nome} · </span> : null}{l.titulo}</td>
                          <td className="right num small">{reais(l.valor)}</td>
                          <td className="right" style={{ width: 28 }}><button type="button" className="btn-link" aria-label={`Tirar "${l.titulo}"`} title="Tirar este item" onClick={() => tirarLinha(l.titulo)}><Icone nome="fechar" /></button></td>
                        </tr>
                      ))}
                      <tr className="total"><td>Total</td><td className="right num">{reais(orc.principal.valor)}</td><td /></tr>
                    </tbody>
                  </table>
                  {(tiradas?.length ?? 0) > 0 && (
                    <div className="small" style={{ marginTop: 8 }}>
                      <span className="muted">Tirados por você:</span>
                      <ul className="lista-tiradas">{tiradas!.map((t) => <li key={t}><s>{t}</s> <button type="button" className="btn-link small" onClick={() => voltarLinha(t)}>voltar</button></li>)}</ul>
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

/** "Meu preço": troca o valor calculado do pacote pelo que você quiser cobrar. */
function PrecoManual({ pacote, manual, varios, aoMudar }: { pacote: Pacote; manual: boolean; varios: boolean; aoMudar: (v: number | null) => void }) {
  const [aberto, setAberto] = useState(manual);
  const [texto, setTexto] = useState<number | null>(manual ? Math.round(pacote.valor * 100) : null);
  if (!aberto) {
    return (
      <button type="button" className="btn-secundario preco-manual-abrir" onClick={() => { setAberto(true); setTexto(Math.round(pacote.valor * 100)); }}>
        <Icone nome="editar" /> Definir meu preço{varios ? ` do ${pacote.nome}` : ''}
      </button>
    );
  }
  const dif = pacote.calculado > 0 ? ((pacote.valor - pacote.calculado) / pacote.calculado) * 100 : 0;
  return (
    <div className="preco-manual">
      <label className="campo">
        <span>Meu preço{varios ? ` · pacote ${pacote.nome}` : ''}</span>
        <CampoValor valor={texto} aoMudar={(c) => { setTexto(c); aoMudar(c && c > 0 ? c / 100 : null); }} />
      </label>
      <div className="small muted">
        Pela tabela: <b className="num">{reais(pacote.calculado)}</b>
        {manual && Math.abs(dif) >= 0.05 && <> · {dif > 0 ? '+' : ''}{dif.toFixed(1).replace('.', ',')}%</>}
      </div>
      <p className="muted small" style={{ margin: 0 }}>A diferença é repartida entre os itens do pacote, e o pagamento acompanha o novo valor.</p>
      <div className="row">
        <button type="button" className="btn-link small" onClick={() => { aoMudar(null); setTexto(null); setAberto(false); }}>Voltar ao preço da tabela</button>
      </div>
    </div>
  );
}

function CampoGerador({ c, valor, aoMudar }: { c: Campo; valor: Respostas[string]; aoMudar: (v: Respostas[string]) => void }) {
  const rotulo = <span>{c.rotulo}{c.ajuda && <span className="dica"> · {c.ajuda}</span>}</span>;
  if (c.tipo === 'numero') {
    return (
      <label className="campo">
        {rotulo}
        <div className="campo-unidade">
          <CampoNumero valor={typeof valor === 'number' ? valor : null} aoMudar={aoMudar} invalido={c.obrigatorio && !valor} />
          {c.unidade && <span>{c.unidade}</span>}
        </div>
      </label>
    );
  }
  if (c.tipo === 'texto') {
    return <label className="campo">{rotulo}<input value={String(valor ?? '')} placeholder={c.placeholder} onChange={(e) => aoMudar(e.target.value)} /></label>;
  }
  if (c.tipo === 'sim_nao') {
    return (
      <div className="campo">
        <span className="campo-rotulo">{rotulo}</span>
        <div className="segmentado" role="radiogroup" aria-label={c.rotulo}>
          <button type="button" className={valor === true ? 'ativo' : ''} onClick={() => aoMudar(true)}>Sim</button>
          <button type="button" className={valor === false ? 'ativo' : ''} onClick={() => aoMudar(false)}>Não</button>
        </div>
      </div>
    );
  }
  if (c.opcoes.length <= 3 && c.opcoes.every((o) => o.rotulo.length <= 22)) {
    return (
      <div className="campo">
        <span className="campo-rotulo">{rotulo}</span>
        <div className="segmentado" role="radiogroup" aria-label={c.rotulo}>
          {c.opcoes.map((o) => <button key={o.valor} type="button" title={o.descricao} className={valor === o.valor ? 'ativo' : ''} onClick={() => aoMudar(o.valor)}>{o.rotulo}</button>)}
        </div>
        {c.opcoes.find((o) => o.valor === valor)?.descricao && <span className="dica">{c.opcoes.find((o) => o.valor === valor)?.descricao}</span>}
      </div>
    );
  }
  return (
    <label className="campo">
      {rotulo}
      <select value={String(valor ?? '')} onChange={(e) => aoMudar(e.target.value || null)}>
        {(valor === null || valor === undefined || valor === '') && <option value="">Escolha…</option>}
        {c.opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}{o.descricao ? ` · ${o.descricao}` : ''}</option>)}
      </select>
    </label>
  );
}

const lerNumero = (t: string): number | null => {
  const x = t.trim().replace(/\s/g, '');
  if (!x) return null;
  // "1.234,5" e "1234,5" (vírgula decimal) ou "0.12" (ponto decimal sem vírgula).
  const v = x.includes(',') ? Number(x.replace(/\./g, '').replace(',', '.')) : Number(x);
  return Number.isFinite(v) ? v : null;
};
const mostrarNumero = (v: number | null) => (v === null ? '' : v.toLocaleString('pt-BR', { maximumFractionDigits: 4, useGrouping: false }));

/** Número digitado no jeito brasileiro, sem perder a vírgula enquanto se digita. */
export function CampoNumero({ valor, aoMudar, invalido }: { valor: number | null; aoMudar: (v: number | null) => void; invalido?: boolean }) {
  const [texto, setTexto] = useState(mostrarNumero(valor));
  useEffect(() => { if (lerNumero(texto) !== valor) setTexto(mostrarNumero(valor)); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return <input inputMode="decimal" value={texto} aria-invalid={invalido || undefined} onChange={(e) => { setTexto(e.target.value); aoMudar(lerNumero(e.target.value)); }} />;
}

/** Check-up antes do orçamento: quantas perguntas importantes já foram confirmadas e quais faltam. */
function CheckUp({ tipo, respostas, k }: { tipo: Parameters<typeof conferencia>[0]; respostas: Parameters<typeof conferencia>[1]; k: number }) {
  const c = conferencia(tipo, respostas);
  if (!c.total) return null;
  const falta = c.itens.filter((i) => !i.ok);
  const pct = Math.round((c.respondidas / c.total) * 100);
  return (
    <div className={`checkup${falta.length ? '' : ' completo'}`}>
      <div className="checkup-cab">
        <b><Icone nome={falta.length ? 'lista' : 'check'} /> Check-up antes do orçamento</b>
        <span className="num">{c.respondidas} de {c.total} confirmadas</span>
      </div>
      <div className="checkup-barra"><span style={{ width: `${pct}%` }} /></div>
      {falta.length > 0 ? (
        <div className="checkup-falta">
          <span className="muted small">Confirme com o cliente:</span>
          {falta.map((i) => (
            <button key={i.id} type="button" className="chip-link" onClick={() => document.getElementById(`campo-${k}-${i.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>{i.rotulo}</button>
          ))}
        </div>
      ) : <span className="small">Tudo confirmado: o orçamento sai com as informações reais do cliente.</span>}
    </div>
  );
}
