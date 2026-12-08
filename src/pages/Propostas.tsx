import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase, mensagemErro } from '../lib/supabase';
import { useConsulta, ok } from '../lib/consulta';
import { useAuth } from '../auth/AuthProvider';
import { Topo } from '../components/Layout';
import { Ajuda, CampoValor, Carregando, Dinheiro, Erro, Modal, Vazio, useToast } from '../components/ui';
import { Icone } from '../components/Icone';
import { COR_MARCA, PALETAS } from '../lib/aparencia';
import { BotaoExcluir } from '../components/Excluir';
import { MenuAcoes } from '../components/MenuAcoes';
import { PropostaDocumento, type DadosDocumento, type EmpresaPublica } from '../components/PropostaDocumento';
import { doBanco, formatar, paraBanco, somar, type Centavos } from '../core/dinheiro';
import { formatarData, formatarDataHora, hoje } from '../core/datas';
import {
  acompanharTotal, ajustarTotal, aplicarModelos, compararVersoes, parcelasAoTotal, itemDoModelo, normalizar, novoId, paraCentavos, pendencias, prepararParaSalvar, rascunhoDoTexto,
  somaParcelas, sugerirPagamento, totalAmbiente, totalConteudo, totalItem, UNIDADES,
  type Ambiente, type Conteudo, type Item, type ModeloServico,
  forcaDaProposta, CONDICOES_GERAIS_PADRAO, dataEntrega, datasDasEtapas, definirFimEtapa, incluirEtapa, moverEtapa, moverItem, mudarEtapa, selosPadrao, tirarEtapa,
} from '../core/proposta';
import { ESTADO_PROPOSTA, EVENTO_PROPOSTA, nomeDaProposta, type EstadoProposta, type Proposta, type PropostaEvento, type PropostaVersao } from '../lib/tipos';
import { COM_O_CLIENTE, SITUACAO_PROPOSTA, detalheComCliente, situacaoDa, type Situacao } from '../core/situacaoProposta';
import { carregarPropostas, resumoPropostas } from '../lib/propostasSituacao';
import { reajustarValor, textoReajuste } from '../core/negociacao';
import { linkWhatsApp } from './Comercial';
import { estadoInicial, OrcamentoGerador, type EstadoGerador } from '../components/OrcamentoGerador';
import { EncaixeAgenda, useFila } from '../components/EncaixeAgenda';
import { carregarPrecos } from '../lib/orcamentoParametros';
import { EnviarEmail, HistoricoEmails } from '../components/EnvioEmail';
import { assuntoEmail, mensagemEmail, mensagemWhatsApp } from '../core/mensagemProposta';
import { NovoAditivo } from '../components/NovoAditivo';
import { RespostaCliente } from '../components/RespostaCliente';
import { QuadroRecebido } from '../components/Recebimentos';
import { ContratoDoAceite } from '../components/ContratoDoAceite';
import { baixarArquivo, compartilharArquivo, gerarPdfProposta, nomeDoPdf, paraBase64, tituloDaProposta } from '../lib/pdfProposta';
import type { Orcamento } from '../core/orcamento';
import { ComposicaoProposta } from '../components/ComposicaoProposta';
import { MontadorObra } from '../components/MontadorObra';
import { PADROES, type Padrao, type Uso } from '../core/composicao';
import { codigosDe } from '../core/condicoes';
import { carregarCondicoes } from '../lib/composicoes';
import { definirTotalItem, mudarItem as mudarItemConteudo, nomesPavimentos } from '../core/proposta';

type Filtro = 'com_cliente' | 'rascunho' | 'aprovada' | 'recusada' | 'todas' | Situacao;
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'com_cliente', rotulo: 'Com o cliente' }, { id: 'rascunho', rotulo: 'Em preparação' }, { id: 'aprovada', rotulo: 'Aceitas' },
  { id: 'recusada', rotulo: 'Não aceitas (arquivo)' }, { id: 'todas', rotulo: 'Todas' },
];

export function Propostas() {
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const pedido = params.get('estado') ?? params.get('situacao');
  const [filtro, setFiltroLocal] = useState<Filtro>(() => (pedido && (FILTROS.some((f) => f.id === pedido) || pedido in SITUACAO_PROPOSTA) ? pedido as Filtro : 'com_cliente'));
  const setFiltro = (f: Filtro) => { setFiltroLocal(f); setParams(f === 'com_cliente' ? {} : { situacao: f }, { replace: true }); };
  const { dados, erro, carregando } = useConsulta(async () => {
    const [lista, ev] = await Promise.all([
      carregarPropostas(),
      supabase.from('proposta_evento').select('proposta_id, em').eq('tipo', 'visualizada').order('em', { ascending: false }).limit(2000),
    ]);
    const vistas = new Map<string, { n: number; ultima: string }>();
    for (const e of ok(ev) as { proposta_id: string; em: string }[]) {
      const x = vistas.get(e.proposta_id);
      vistas.set(e.proposta_id, { n: (x?.n ?? 0) + 1, ultima: x?.ultima ?? e.em });
    }
    return lista.map((x) => ({ ...x, vistas: vistas.get(x.id) }));
  }, []);
  const todasP = dados ?? [];
  const resumo = useMemo(() => resumoPropostas(todasP), [todasP]);
  const codigos = new Map(todasP.map((p) => [p.id, p.codigo]));
  const nAditivos = new Map<string, number>();
  for (const p of todasP) if (p.proposta_origem_id && p.estado !== 'arquivada') nAditivos.set(p.proposta_origem_id, (nAditivos.get(p.proposta_origem_id) ?? 0) + 1);
  const passa = (s: Situacao) => filtro === 'todas' ? s !== 'arquivada' : filtro === 'com_cliente' ? COM_O_CLIENTE.includes(s) : s === filtro;
  const lista = todasP.filter((p) => passa(p.situacao));
  const sub = filtro === 'com_cliente' || COM_O_CLIENTE.includes(filtro as Situacao);
  const kpi = (f: Filtro, rotulo: string, qtd: number, valor: number, det: string, alerta = false) => (
    <button className={`kpi${filtro === f ? ' ativo' : ''}`} style={{ textAlign: 'left', font: 'inherit' }} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
      <div className="rotulo">{rotulo}</div>
      <div className="valor" style={alerta ? { color: 'var(--alerta)' } : undefined}>{qtd}</div>
      <div className="det">{valor > 0 && <><Dinheiro valor={valor} /> · </>}{det}</div>
    </button>
  );
  return (
    <>
      <Topo titulo="Propostas" sub="Cada proposta na situação em que realmente está.">
        <Link className="btn-primario" to="/orcamento"><Icone nome="varinha" /> Novo orçamento</Link>
      </Topo>
      {dados && (
        <div className="grid grid-kpi" style={{ marginBottom: 14 }}>
          {kpi('com_cliente', 'Aguardando resposta', resumo.comCliente.qtd, resumo.comCliente.valor, detalheComCliente(resumo))}
          {kpi('rascunho', 'Em preparação', resumo.rascunho.qtd, resumo.rascunho.valor, 'Rascunhos e prontas para enviar')}
          {kpi('aprovada', 'Aceitas', resumo.aprovada.qtd, resumo.aprovada.valor, `${resumo.aprovadasMes} neste mês`)}
          {kpi('recusada', 'Não aceitas', resumo.recusada.qtd, resumo.recusada.valor, 'Arquivadas com o motivo, sem lembretes')}
        </div>
      )}
      <div className="card">
        <div className="row" style={{ marginBottom: 12, gap: 8 }}>
          {/* Os cartões acima são as abas; aqui ficam só o "Todas" e o detalhe de quem está com o cliente. */}
          <button className={`chip-link${filtro === 'todas' ? ' ativo' : ''}`} onClick={() => setFiltro(filtro === 'todas' ? 'com_cliente' : 'todas')}>{filtro === 'todas' ? 'Mostrando todas' : 'Ver todas'}</button>
          {sub && (
            <div className="row" style={{ gap: 6 }}>
              {COM_O_CLIENTE.map((s) => (
                <button key={s} className={`chip-link${filtro === s ? ' ativo' : ''}`} onClick={() => setFiltro(filtro === s ? 'com_cliente' : s)}>
                  {SITUACAO_PROPOSTA[s].rotulo} · {resumo[s].qtd}
                </button>
              ))}
            </div>
          )}
        </div>
        {resumo.aditivosAbertos > 0 && filtro === 'com_cliente' && <p className="muted small" style={{ marginTop: 0 }}>Aditivos aparecem na lista, mas não entram nos números acima: eles somam no orçamento de origem.</p>}
        <Erro mensagem={erro} />
        {carregando && !dados ? <Carregando /> : lista.length === 0 ? (
          <Vazio titulo="Nenhuma proposta aqui">
            <p>Use “Novo orçamento”: escolha o serviço, preencha os dados e a proposta sai pronta. Também dá para começar de um contato no Funil.</p>
          </Vazio>
        ) : (
          <div className="tabela-wrap">
            <table className="tabela">
              <thead><tr><th>Proposta</th><th>Situação</th><th>{filtro === 'recusada' ? 'Por que não foi aceita' : 'Interesse do cliente'}</th><th>Versão</th><th className="right">Valor</th><th></th></tr></thead>
              <tbody>
                {lista.map((p) => {
                  const u = [...p.versoes].sort((a, b) => b.numero - a.numero)[0];
                  const ue = [...p.versoes].filter((v) => v.emitida).sort((a, b) => b.numero - a.numero)[0];
                  const s = SITUACAO_PROPOSTA[p.situacao];
                  const passo = p.situacao === 'rascunho' ? 'Terminar e enviar'
                    : p.situacao === 'revisando' ? `Emitir v${u?.numero}`
                    : ['aguardando', 'ajuste', 'vencida'].includes(p.situacao) ? 'Alterar valor' : null;
                  return (
                    <tr key={p.id} className="clicavel" onClick={() => navegar(`/propostas/${p.id}`)}>
                      <td>
                        <b>{nomeDaProposta(p)}</b>
                        <div className="muted small">{p.titulo}{p.proposta_origem_id && codigos.get(p.proposta_origem_id) ? ` · aditivo de ${codigos.get(p.proposta_origem_id)}` : ''}</div>
                        {nAditivos.get(p.id) ? <span className="selo neutro" style={{ marginTop: 4 }}>+ {nAditivos.get(p.id)} aditivo(s)</span> : null}
                      </td>
                      <td><span className={`selo ${s.classe}`} title={s.dica}>{s.rotulo}</span></td>
                      <td className="small">{p.situacao === 'recusada'
                        ? <span className="stack" style={{ gap: 2 }}><span>{p.nao_aceita_motivo ?? 'Motivo não informado'}</span>{p.nao_aceita_detalhe && <span className="muted">{p.nao_aceita_detalhe}</span>}{p.encerrada_em && <span className="muted">em {formatarData(p.encerrada_em)}</span>}</span>
                        : <Interesse p={p} aberta={COM_O_CLIENTE.includes(p.situacao)} validade={ue?.validade ?? null} />}</td>
                      <td className="small">{u ? (p.situacao === 'revisando' && ue ? `v${ue.numero} com o cliente · v${u.numero} em preparo` : `v${u.numero}${u.emitida ? '' : ' (rascunho)'}`) : '—'}</td>
                      <td className="right"><Dinheiro valor={p.valor} /></td>
                      <td className="right">
                        {passo && (
                          <button className="btn-link" onClick={(e) => {
                            e.stopPropagation();
                            navegar(passo === 'Alterar valor' ? `/propostas/${p.id}?alterar=valor` : `/propostas/${p.id}`);
                          }}>{passo}</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/** Quantas vezes o cliente abriu o link e quando vence: ajuda a decidir quem ligar primeiro. */
function Interesse({ p, aberta, validade }: { p: Proposta & { vistas?: { n: number; ultima: string } }; aberta: boolean; validade: string | null }) {
  const dias = validade ? Math.round((Date.parse(`${validade}T12:00:00Z`) - Date.parse(`${hoje()}T12:00:00Z`)) / 86400000) : null;
  if (!p.vistas && !aberta) return <span className="muted">—</span>;
  return (
    <span className="stack" style={{ gap: 2 }}>
      {p.vistas ? (
        <span><Icone nome="olho" /> {p.vistas.n}× · última {formatarDataHora(p.vistas.ultima)}{aberta && p.vistas.n >= 3 ? <span className="selo ok" style={{ marginLeft: 6 }}>quente</span> : null}</span>
      ) : aberta ? <span className="muted">ainda não abriu</span> : null}
      {aberta && dias !== null && <span className={dias <= 3 ? '' : 'muted'} style={dias <= 3 ? { color: 'var(--alerta)', fontWeight: 600 } : undefined}>{dias < 0 ? 'vencida' : dias === 0 ? 'vence hoje' : `vence em ${dias} dia(s)`}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------
type Custo = { descricao: string; valor: number };
type Carga = {
  proposta: Proposta & { oportunidade: { resumo: string | null; local_obra: string | null } | null };
  versoes: PropostaVersao[];
  eventos: PropostaEvento[];
  biblioteca: ModeloServico[];
  empresa: EmpresaPublica | null;
  origem: { id: string; codigo: string; titulo: string } | null;
};

const ABAS = [
  ['auto', 'Orçamento automático'], ['andar', 'Montar andar por andar'], ['revisao', 'Editar na página e emitir'], ['geral', 'Apresentação'], ['escopo', 'Escopo e valores'], ['incluso', 'Incluso / não incluso'], ['resp', 'Responsabilidades'],
  ['prazo', 'Etapas e prazo'], ['pagamento', 'Pagamento'], ['condicoes', 'Premissas'], ['custos', 'Custos internos'],
] as const;
type Aba = (typeof ABAS)[number][0];

export function PropostaEditor() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navegar = useNavigate();
  const toast = useToast();
  const { podeFinanceiro } = useAuth();
  const [erro, setErro] = useState<string | null>(null);
  const [aditivo, setAditivo] = useState(false);
  const { dados, erro: erroCarga, carregando, recarregar } = useConsulta<Carga>(async () => {
    const [p, v, e, b, emp] = await Promise.all([
      supabase.from('proposta').select('*, pessoa:pessoa(nome, telefone, email), oportunidade:oportunidade(resumo, local_obra)').eq('id', id!).maybeSingle(),
      supabase.from('proposta_versao').select('*').eq('proposta_id', id!).order('numero'),
      supabase.from('proposta_evento').select('*').eq('proposta_id', id!).order('em', { ascending: false }),
      supabase.from('modelo_servico').select('*').eq('ativo', true).order('ordem'),
      supabase.rpc('empresa_publica'),
    ]);
    const proposta = ok(p) as Carga['proposta'];
    const origem = proposta?.proposta_origem_id
      ? ok(await supabase.from('proposta').select('id, codigo, titulo').eq('id', proposta.proposta_origem_id).maybeSingle()) as Carga['origem']
      : null;
    return {
      proposta, versoes: ok(v) as PropostaVersao[], eventos: ok(e) as PropostaEvento[],
      biblioteca: ok(b) as ModeloServico[], empresa: ok(emp) as EmpresaPublica | null, origem,
    };
  }, [id]);

  const versoes = dados?.versoes ?? [];
  const pedida = params.get('v');
  const versao = versoes.find((x) => x.id === pedida) ?? versoes[versoes.length - 1];
  const ultima = versoes[versoes.length - 1];

  if (carregando && !dados) return <Carregando />;
  if (erroCarga) return <Erro mensagem={erroCarga} />;
  if (!dados?.proposta) return <Vazio titulo="Proposta não encontrada ou sem acesso" />;
  const p = dados.proposta;

  async function novaVersao() {
    setErro(null);
    const r = await supabase.rpc('nova_versao_proposta', { p_proposta: p.id });
    if (r.error) return setErro(mensagemErro(r.error));
    const nova = r.data as string;
    toast(ultima?.emitida ? `Versão ${ultima.numero + 1} criada a partir da ${ultima.numero}. Mude o que precisar e emita de novo.` : 'Versão criada.');
    setParams(ultima?.emitida ? { v: nova, aba: 'escopo' } : {});
    recarregar();
  }

  const situacao = situacaoDa({ estado: p.estado, enviada: p.enviada_em !== null, versoes }, hoje());

  async function duplicar() {
    const r = await supabase.rpc('duplicar_proposta', { p_proposta: p.id });
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Proposta duplicada.');
    navegar(`/propostas/${r.data as string}`);
  }

  return (
    <>
      <Topo titulo={nomeDaProposta(p)} sub={<>{p.titulo} · {p.pessoa?.nome} · <span className={`selo ${SITUACAO_PROPOSTA[situacao].classe}`} title={SITUACAO_PROPOSTA[situacao].dica}>{SITUACAO_PROPOSTA[situacao].rotulo}</span>{dados.origem && <> · aditivo do orçamento <Link to={`/propostas/${dados.origem.id}`}>{dados.origem.codigo}</Link></>}</>}>
        <button className="btn-secundario" onClick={() => (p.oportunidade_id ? navegar(`/comercial/${p.oportunidade_id}`) : navegar('/propostas'))}><Icone nome="voltar" /> Voltar</button>
        <MenuAcoes>
          <button role="menuitem" onClick={duplicar}><Icone nome="documento" /> Duplicar</button>
        </MenuAcoes>
        <BotaoExcluir tabela="proposta" id={p.id} nome={p.titulo} aoExcluir={() => navegar('/propostas')} />
        {p.estado === 'aprovada' && (p.tipo === 'proposta' || dados.origem) && (
          <button className="btn-primario" onClick={() => setAditivo(true)}><Icone nome="mais" /> Adicionar aditivo</button>
        )}
      </Topo>
      {aditivo && <NovoAditivo origemId={p.tipo === 'proposta' ? p.id : dados.origem?.id} codigoOrigem={p.tipo === 'proposta' ? p.codigo : dados.origem?.codigo} aoFechar={() => setAditivo(false)} />}
      <div className="row versoes" style={{ marginBottom: 14 }}>
        <span className="muted small">Versões:</span>
        {versoes.map((x) => (
          <button key={x.id} className={`chip-link${x.id === versao?.id ? ' ativo' : ''}`} onClick={() => setParams({ v: x.id })}>
            v{x.numero} {x.emitida ? (p.versao_aprovada_id === x.id ? '· aprovada' : '· emitida') : '· rascunho'}
          </button>
        ))}
        {ultima?.emitida && p.estado !== 'aprovada' && p.estado !== 'recusada' && <button className="btn-secundario" onClick={novaVersao}><Icone nome="editar" /> Editar (nova versão)</button>}
      </div>
      <RespostaCliente p={p} emitida={versoes.some((x) => x.emitida)} aoMudar={recarregar} />
      <Erro mensagem={erro} />
      {!versao ? (
        <Vazio titulo="Sem versão"><button className="btn-primario" onClick={novaVersao}>Criar versão 1</button></Vazio>
      ) : versao.emitida ? (
        <VersaoEmitida key={versao.id} carga={dados} versao={versao} anterior={versoes.find((x) => x.numero === versao.numero - 1)} ehUltima={versao.id === ultima?.id} aoMudar={recarregar} aoEditar={novaVersao} />
      ) : (
        <EditorVersao key={versao.id} carga={dados} versao={versao} anterior={versoes.find((x) => x.numero === versao.numero - 1)} podeFinanceiro={podeFinanceiro} aoEmitir={recarregar} />
      )}
    </>
  );
}

function linhas(t: string): string[] {
  return t.split('\n').map((x) => x.trim()).filter(Boolean);
}

function ListaTexto({ rotulo, valor, aoMudar, ajuda }: { rotulo: string; valor: string[]; aoMudar: (v: string[]) => void; ajuda?: string }) {
  const [texto, setTexto] = useState(valor.join('\n'));
  useEffect(() => { if (linhas(texto).join('\n') !== valor.join('\n')) setTexto(valor.join('\n')); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <label className="campo">
      <span>{rotulo} <span className="muted small">(um por linha)</span>{ajuda && <Ajuda>{ajuda}</Ajuda>}</span>
      <textarea rows={Math.max(4, valor.length + 1)} value={texto} onChange={(e) => { setTexto(e.target.value); aoMudar(linhas(e.target.value)); }} />
    </label>
  );
}

function EditorVersao({ carga, versao, anterior, podeFinanceiro, aoEmitir }: { carga: Carga; versao: PropostaVersao; anterior?: PropostaVersao; podeFinanceiro: boolean; aoEmitir: () => void }) {
  const toast = useToast();
  const p = carga.proposta;
  const [c, setC] = useState<Conteudo>(() => {
    const n = normalizar(versao.conteudo as Partial<Conteudo>);
    if (!n.necessidade && p.oportunidade?.resumo) n.necessidade = p.oportunidade.resumo;
    if (!n.local && p.oportunidade?.local_obra) n.local = p.oportunidade.local_obra;
    return n;
  });
  const [params] = useSearchParams();
  const [aba, setAba] = useState<Aba>(() => {
    const pedida = params.get('aba');
    if (pedida && ABAS.some(([k]) => k === pedida)) return pedida as Aba;
    return c.ambientes.length ? 'revisao' : 'auto';
  });
  const [modoPagina, setModoPagina] = useState<'editar' | 'cliente'>('editar');
  const [estadoSalvo, setEstadoSalvo] = useState<'salvo' | 'pendente' | 'salvando' | 'erro'>('salvo');
  const [erro, setErro] = useState<string | null>(null);
  const [custos, setCustos] = useState<Custo[]>([]);
  const [notas, setNotas] = useState('');
  const [usos, setUsos] = useState<Uso[]>([]);
  const [bdi, setBdi] = useState(25);
  const [padrao, setPadrao] = useState<Padrao>('medio');
  const [condicoes, setCondicoes] = useState<string[]>([]);
  const [custoComp, setCustoComp] = useState(0);
  const [custoCarregado, setCustoCarregado] = useState(false);
  const [preview, setPreview] = useState(false);
  const [comparar, setComparar] = useState(false);
  const primeira = useRef(true);
  // Desfazer: guarda as últimas versões do conteúdo (tirar algo por engano volta com um clique).
  const historico = useRef<Conteudo[]>([]);
  const [nDesfazer, setNDesfazer] = useState(0);
  const anteriorC = useRef<Conteudo>(c);
  const desfazendo = useRef(false);
  useEffect(() => {
    if (anteriorC.current !== c) {
      if (!desfazendo.current) {
        historico.current = [...historico.current.slice(-39), anteriorC.current];
        setNDesfazer(historico.current.length);
      }
      desfazendo.current = false;
      anteriorC.current = c;
    }
  }, [c]);
  const desfazer = () => {
    const ultimo = historico.current.pop();
    setNDesfazer(historico.current.length);
    if (!ultimo) return;
    desfazendo.current = true;
    setC(ultimo);
  };

  const salvar = useCallback(async (conteudo: Conteudo) => {
    setEstadoSalvo('salvando');
    const pr = prepararParaSalvar(conteudo);
    const { error } = await supabase.from('proposta_versao').update({ conteudo: pr.conteudo, valor_total: pr.valor_total }).eq('id', versao.id);
    if (error) { setEstadoSalvo('erro'); setErro(mensagemErro(error)); return false; }
    setEstadoSalvo('salvo');
    return true;
  }, [versao.id]);

  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    setEstadoSalvo('pendente');
    const t = setTimeout(() => salvar(c), 1200);
    return () => clearTimeout(t);
  }, [c, salvar]);

  useEffect(() => {
    if (!podeFinanceiro) return;
    supabase.from('proposta_custo').select('*').eq('versao_id', versao.id).maybeSingle().then(({ data }) => {
      const d = data as { custos: { linhas?: Custo[]; composicoes?: Uso[]; bdi_pct?: number; padrao?: Padrao; condicoes?: string[] }; notas_internas: string | null } | null;
      setCustos(d?.custos?.linhas ?? []);
      setUsos(Array.isArray(d?.custos?.composicoes) ? d!.custos.composicoes! : []);
      if (typeof d?.custos?.bdi_pct === 'number') setBdi(d.custos.bdi_pct);
      if (d?.custos?.padrao && PADROES.includes(d.custos.padrao)) setPadrao(d.custos.padrao);
      // Sem escolha salva, vem do que foi marcado no orçamento automático.
      setCondicoes(Array.isArray(d?.custos?.condicoes) ? d!.custos.condicoes! : codigosDe(c.gerador?.respostas?.condicoes));
      setNotas(d?.notas_internas ?? '');
      setCustoCarregado(true);
    });
  }, [podeFinanceiro, versao.id]);

  async function salvarCustos() {
    const linhasValidas = custos.filter((x) => x.descricao.trim() || x.valor);
    const total = somar(linhasValidas.map((x) => paraCentavos(x.valor))) + Math.round(custoComp * 100);
    const { error } = await supabase.from('proposta_custo').upsert({ versao_id: versao.id, custos: { linhas: linhasValidas, composicoes: usos.filter((u) => u.quantidade > 0), bdi_pct: bdi, padrao, condicoes }, custo_total: paraBanco(total), notas_internas: notas || null });
    if (error) return setErro(mensagemErro(error));
    toast('Custos internos salvos (não aparecem para o cliente).');
  }

  // Mudou item ou preço: parcelas, pacote na comparação e valor à vista acompanham o novo total.
  const setCValores: SetC = useCallback((f) => setC((x) => acompanharTotal(x, typeof f === 'function' ? f(x) : f)), []);
  const total = totalConteudo(c);
  const pend = pendencias(c, carga.proposta.tipo === 'aditivo');
  const set = <K extends keyof Conteudo>(k: K, v: Conteudo[K]) => setC((x) => ({ ...x, [k]: v }));

  async function emitir() {
    setErro(null);
    if (pend.length) return setErro('Resolva as pendências antes de emitir.');
    if (!(await salvar(c))) return;
    if (!window.confirm(`Emitir a versão ${versao.numero}? Depois de emitida ela fica congelada: qualquer mudança vira uma nova versão.`)) return;
    const r = await supabase.rpc('emitir_versao', { p_versao: versao.id });
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Versão emitida. Agora gere o link e envie ao cliente.');
    aoEmitir();
  }

  const doc: DadosDocumento = {
    codigo: p.codigo, tipo: p.tipo, titulo: p.titulo, versao: versao.numero, cliente: p.pessoa?.nome ?? '', emitida_em: null, validade: null,
    hash: null, conteudo: prepararParaSalvar(c).conteudo, empresa: carga.empresa, rascunho: true,
  };

  return (
    <div className="editor-proposta">
      <nav className="abas" aria-label="Partes da proposta">
        {ABAS.filter(([k]) => k !== 'custos' || podeFinanceiro).map(([k, r], i) => (
          <Fragment key={k}>
            {i === 3 && <span className="abas-grupo">Ajustes por formulário</span>}
            <button className={`${aba === k ? 'ativo' : ''}${k === 'revisao' ? ' aba-principal' : ''}`} onClick={() => setAba(k)}><span className="n">{i + 1}</span>{r}</button>
          </Fragment>
        ))}
        <div className="resumo-lateral">
          <div className="muted small">Total</div>
          <div className="num" style={{ fontSize: '1.3rem', fontWeight: 600 }}>{formatar(total)}</div>
          <div className="small muted">{{ salvo: 'Tudo salvo', pendente: 'Alterações a salvar…', salvando: 'Salvando…', erro: 'Erro ao salvar' }[estadoSalvo]}</div>
          {nDesfazer > 0 && <button className="btn-link" onClick={desfazer}><Icone nome="voltar" /> Desfazer</button>}
          <button className="btn-secundario" onClick={() => setPreview(true)} style={{ marginTop: 8 }}>Ver como o cliente</button>
          {anterior && <button className="btn-link" onClick={() => setComparar(true)}>Comparar com v{anterior.numero}</button>}
        </div>
      </nav>
      <div className="card">
        <Erro mensagem={erro} />
        {aba === 'auto' && (
          <AbaAutomatica c={c} biblioteca={carga.biblioteca} podeFinanceiro={podeFinanceiro} propostaId={carga.proposta.id} aoAplicar={async (o) => {
            setC(o.conteudo);
            if (podeFinanceiro) {
              setCustos(o.custos);
              setCondicoes(codigosDe(o.conteudo.gerador?.respostas?.condicoes));
              const { error } = await supabase.from('proposta_custo').upsert({ versao_id: versao.id, custos: { linhas: o.custos, composicoes: usos, bdi_pct: bdi, padrao, condicoes: codigosDe(o.conteudo.gerador?.respostas?.condicoes) }, custo_total: paraBanco(Math.round(o.analise.custo * 100)), notas_internas: notas || `Gerado pelo orçamento automático (pacote ${o.principal.nome}).` });
              if (error) setErro(mensagemErro(error));
            }
            toast('Proposta montada. Confira cada parte e veja como o cliente vai receber.');
            setAba('revisao');
          }} />
        )}
        {aba === 'andar' && <MontadorObra c={c} setC={setCValores} podeEditarPrecos={podeFinanceiro} />}
        {aba === 'geral' && <AbaGeral c={c} setC={setC} biblioteca={carga.biblioteca} irPara={setAba} aditivo={carga.proposta.tipo === 'aditivo'} />}
        {aba === 'escopo' && <AbaEscopo c={c} setC={setCValores} biblioteca={carga.biblioteca} />}
        {aba === 'incluso' && (
          <div className="grid grid-2">
            <ListaTexto rotulo="Incluso" valor={c.inclusoes} aoMudar={(v) => set('inclusoes', v)} />
            <ListaTexto rotulo="Não incluso" valor={c.exclusoes} aoMudar={(v) => set('exclusoes', v)} ajuda="Deixar claro o que não está no preço evita a maior parte das discussões de mudança de escopo." />
          </div>
        )}
        {aba === 'resp' && <AbaResponsabilidades c={c} setC={setC} />}
        {aba === 'prazo' && <AbaPrazo c={c} setC={setC} propostaId={carga.proposta.id} />}
        {aba === 'pagamento' && <AbaPagamento c={c} setC={setC} />}
        {aba === 'condicoes' && (
          <div className="stack">
            <ListaTexto rotulo="Premissas" valor={c.premissas} aoMudar={(v) => set('premissas', v)} ajuda="O que você considerou verdadeiro para chegar neste preço e prazo." />
            <label className="campo">Garantia<textarea value={c.garantia} onChange={(e) => set('garantia', e.target.value)} placeholder="Ex.: Garantia de 12 meses para os serviços executados, conforme o Código Civil e o CDC." /></label>
            <label className="campo">Observações<textarea value={c.observacoes} onChange={(e) => set('observacoes', e.target.value)} /></label>
            <label className="campo" style={{ maxWidth: 220 }}>Validade (dias)<input type="number" min={1} max={180} value={c.validade_dias} onChange={(e) => set('validade_dias', Math.max(1, Number(e.target.value) || 15))} /></label>
            <ListaTexto rotulo="Condições gerais" valor={c.condicoes_gerais ?? CONDICOES_GERAIS_PADRAO} aoMudar={(v) => set('condicoes_gerais', v)} ajuda="Começa com a sugestão do sistema (aditivo para mudança de escopo, ajuste de prazo por pendências, qualidade por etapa). Edite, inclua ou apague linhas. A validade da proposta entra sempre, sozinha." />
            {c.condicoes_gerais && <button className="btn-link small" style={{ alignSelf: 'flex-start' }} onClick={() => setC((x) => { const { condicoes_gerais: _c, ...resto } = x; return resto as Conteudo; })}>Voltar às condições sugeridas</button>}
            <ListaTexto rotulo="Selos da capa" valor={c.selos ?? selosPadrao(c)} aoMudar={(v) => set('selos', v)} ajuda="As frases curtas que aparecem na capa, abaixo do título." />
          </div>
        )}
        {aba === 'custos' && podeFinanceiro && (
          <AbaCustos custos={custos} setCustos={setCustos} notas={notas} setNotas={setNotas} total={total} carregado={custoCarregado} salvar={salvarCustos} custoComposicao={custoComp}
            composicao={<ComposicaoProposta c={c} usos={usos} setUsos={setUsos} bdi={bdi} setBdi={setBdi} padrao={padrao} setPadrao={setPadrao} condicoes={condicoes} setCondicoes={setCondicoes} aoCusto={setCustoComp}
              aoUsarPreco={(ai, ii, v) => { setCValores((x) => mudarItemConteudo(x, ai, ii, (i) => definirTotalItem(i, Math.round(v * 100)))); toast('Preço do item atualizado. As parcelas acompanham o novo total.'); }} />} />
        )}
        {aba === 'revisao' && (
          <div className="stack">
            {pend.length ? (
              <div className="aviso"><Icone nome="alerta" /><div><b>Antes de emitir:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{pend.map((x) => <li key={x}>{x}</li>)}</ul></div></div>
            ) : (
              <div className="aviso ok"><Icone nome="check" /><span>Tudo certo para emitir.</span></div>
            )}
            {carga.empresa && !carga.empresa.registro && (
              <div className="aviso info"><span>O registro no CREA não aparece na proposta até ser conferido em Configurações → Empresa.</span></div>
            )}
            <div className="barra-pagina">
              <div className="segmentado" role="group" aria-label="Modo da página">
                <button className={modoPagina === 'editar' ? 'ativo' : ''} aria-pressed={modoPagina === 'editar'} onClick={() => setModoPagina('editar')}><Icone nome="editar" /> Editar na página</button>
                <button className={modoPagina === 'cliente' ? 'ativo' : ''} aria-pressed={modoPagina === 'cliente'} onClick={() => setModoPagina('cliente')}><Icone nome="olho" /> Como o cliente vê</button>
              </div>
              <span className="spacer" />
              {nDesfazer > 0 && <button className="btn-secundario" onClick={desfazer} title="Volta a última mudança"><Icone nome="voltar" /> Desfazer</button>}
              <span className="muted small">{{ salvo: 'Tudo salvo', pendente: 'Salvando em instantes…', salvando: 'Salvando…', erro: 'Erro ao salvar' }[estadoSalvo]}</span>
              <button className="btn-primario" onClick={emitir} disabled={pend.length > 0}>Emitir versão {versao.numero}</button>
            </div>
            {modoPagina === 'editar' && (
              <p className="dica-pagina"><Icone nome="ajuda" /> Tudo aqui é sugestão do sistema e pode mudar: clique em qualquer texto, valor, quantidade ou prazo para editar (Enter confirma, Esc desfaz). O <b>×</b> tira serviços, linhas, etapas, parcelas e pacotes; o <b>+</b> inclui. Mudou um preço ou tirou um serviço? O total e as parcelas acompanham. Tirou algo por engano? Use “Desfazer”. Para tirar uma página inteira, use “Tirar esta página”.</p>
            )}
            {modoPagina === 'editar' && <ForcaProposta c={c} />}
            {modoPagina === 'editar' && <CorProposta cor={c.cor} aoMudar={(cor) => setC((x) => ({ ...x, cor }))} />}
            {modoPagina === 'editar'
              ? <PropostaDocumento d={doc} edicao={{ mudar: (f) => setC((x) => f(x)) }} />
              : <PropostaDocumento d={doc} />}
          </div>
        )}
      </div>
      {preview && (
        <Modal titulo="Como o cliente vai ver" aoFechar={() => setPreview(false)} largo>
          <PropostaDocumento d={doc} />
        </Modal>
      )}
      {comparar && anterior && (
        <Comparacao a={normalizar(anterior.conteudo as Partial<Conteudo>)} b={c} na={anterior.numero} nb={versao.numero} aoFechar={() => setComparar(false)} />
      )}
    </div>
  );
}

function Comparacao({ a, b, na, nb, aoFechar }: { a: Conteudo; b: Conteudo; na: number; nb: number; aoFechar: () => void }) {
  const d = compararVersoes(a, b);
  return (
    <Modal titulo={`O que mudou da v${na} para a v${nb}`} aoFechar={aoFechar} largo>
      {d.length === 0 ? <p>Nenhuma diferença de escopo, valores, prazo ou pagamento.</p> : (
        <div className="tabela-wrap">
          <table className="tabela">
            <thead><tr><th>Onde</th><th>v{na}</th><th>v{nb}</th></tr></thead>
            <tbody>{d.map((x, k) => <tr key={k}><td><b>{x.onde}</b></td><td className="small">{x.antes}</td><td className="small">{x.depois}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

type SetC = React.Dispatch<React.SetStateAction<Conteudo>>;

function AbaAutomatica({ c, biblioteca, podeFinanceiro, aoAplicar, propostaId }: { c: Conteudo; biblioteca: ModeloServico[]; podeFinanceiro: boolean; aoAplicar: (o: Orcamento) => void; propostaId?: string }) {
  const precos = useConsulta(() => carregarPrecos(), []);
  const condicoes = useConsulta(() => carregarCondicoes().catch(() => []), []);
  const [estado, setEstado] = useState<EstadoGerador>(() => estadoInicial(c.gerador));
  const contexto = useMemo(() => ({ necessidade: c.necessidade, local: c.local, biblioteca, base: c, condicoes: condicoes.dados ?? [] }), [c, biblioteca, condicoes.dados]);
  if (precos.carregando && !precos.dados) return <Carregando />;
  if (precos.erro || !precos.dados) return <Erro mensagem={precos.erro ?? 'Erro ao carregar a tabela de preços.'} />;
  return (
    <div className="stack">
      <p className="muted small" style={{ margin: 0 }}>
        Escolha o tipo de serviço e responda às perguntas. O sistema monta escopo, pacotes, prazos, pagamento e todos os textos da apresentação com a sua tabela de preços.
        Depois você ajusta o que quiser nas outras abas.
      </p>
      <OrcamentoGerador estado={estado} setEstado={setEstado} precos={precos.dados} contexto={contexto} podeFinanceiro={podeFinanceiro} propostaId={propostaId}
        acao={(o) => (
          <button className="btn-primario btn-grande" disabled={o.principal.valor <= 0}
            onClick={() => (c.ambientes.length === 0 || window.confirm('Substituir o escopo, os valores e os textos atuais por este orçamento? A versão em rascunho é sobrescrita.')) && aoAplicar(o)}>
            <Icone nome="varinha" /> {c.gerador ? 'Atualizar a proposta' : 'Montar a proposta'}
          </button>
        )} />
    </div>
  );
}

function AbaGeral({ c, setC, biblioteca, irPara, aditivo }: { c: Conteudo; setC: SetC; biblioteca: ModeloServico[]; irPara: (a: Aba) => void; aditivo: boolean }) {
  const [pedido, setPedido] = useState(c.necessidade);
  const [perguntas, setPerguntas] = useState<string[]>([]);
  const toast = useToast();
  function montar() {
    const r = rascunhoDoTexto(pedido, biblioteca, { ...c, necessidade: c.necessidade || pedido });
    if (!r.usados.length) return toast('Não reconheci nenhum serviço da biblioteca no texto. Monte o escopo manualmente.');
    setC(r.conteudo);
    setPerguntas(r.perguntas);
    toast(`Escopo sugerido com: ${r.usados.map((m) => m.nome).join(', ')}. Revise tudo antes de emitir.`);
  }
  return (
    <div className="stack">
      <div className="grid grid-2">
        <label className="campo">Local da obra<input value={c.local} onChange={(e) => setC({ ...c, local: e.target.value })} /></label>
        {aditivo && <label className="campo">Impacto no prazo (dias) <Ajuda>Quantos dias o aditivo acrescenta (ou tira, com sinal negativo) à previsão de término. 0 = sem impacto.</Ajuda><input inputMode="numeric" value={c.impacto_prazo_dias ?? ''} onChange={(e) => setC({ ...c, impacto_prazo_dias: e.target.value === '' ? null : Number(e.target.value) || 0 })} /></label>}
      </div>
      {aditivo && <label className="campo">Motivo do aditivo (obrigatório) <Ajuda>Ex.: pedido do cliente, condição encontrada na obra, mudança de projeto. Aparece no documento enviado ao cliente.</Ajuda><input value={c.motivo ?? ''} onChange={(e) => setC({ ...c, motivo: e.target.value })} /></label>}
      <label className="campo">
        <span>A necessidade do cliente <Ajuda>Escreva com as palavras do cliente o que ele precisa. Aparece na apresentação como “A sua necessidade”.</Ajuda></span>
        <textarea rows={4} value={c.necessidade} onChange={(e) => setC({ ...c, necessidade: e.target.value })} />
      </label>
      <div className="card destaque-card">
        <h3>Montar o escopo a partir do pedido</h3>
        <p className="muted small" style={{ marginTop: 4 }}>
          Cole a mensagem do cliente. O sistema procura na sua biblioteca os serviços citados, a área e os ambientes, e preenche escopo, inclusos,
          não inclusos, responsabilidades e etapas. É só um ponto de partida: nada é enviado sem a sua revisão.
        </p>
        <textarea rows={3} value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Ex.: Preciso de projeto estrutural para casa de 2 pavimentos, 180 m², com piscina." />
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn-primario" onClick={montar} disabled={!pedido.trim()}>Sugerir escopo</button>
          {c.ambientes.length > 0 && <button className="btn-secundario" onClick={() => irPara('escopo')}>Ir para o escopo</button>}
        </div>
        {perguntas.length > 0 && (
          <div className="aviso info" style={{ marginTop: 10 }}>
            <div><b>Confirme com o cliente:</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{perguntas.map((q) => <li key={q}>{q}</li>)}</ul></div>
          </div>
        )}
      </div>
      <label className="campo">
        Apresentação da ROSAE
        <textarea rows={3} value={c.apresentacao} onChange={(e) => setC({ ...c, apresentacao: e.target.value })} />
      </label>
    </div>
  );
}

/** Andares já usados na proposta, seguidos dos mais comuns. */
function unicosAndares(c: Conteudo): string[] {
  return Array.from(new Set([...c.ambientes.map((a) => a.pavimento?.trim() ?? '').filter(Boolean), ...nomesPavimentos(5, { externa: true, todos: true }), 'Térreo', 'Cobertura', 'Subsolo']));
}

function AbaEscopo({ c, setC, biblioteca }: { c: Conteudo; setC: SetC; biblioteca: ModeloServico[] }) {
  const porId = useMemo(() => new Map(biblioteca.map((m) => [m.id, m])), [biblioteca]);
  const mudarAmb = (id: string, f: (a: Ambiente) => Ambiente) => setC((x) => ({ ...x, ambientes: x.ambientes.map((a) => (a.id === id ? f(a) : a)) }));
  const mudarItem = (aid: string, iid: string, mud: Partial<Item>) =>
    mudarAmb(aid, (a) => ({ ...a, itens: a.itens.map((i) => (i.id === iid ? { ...i, ...mud, total: totalItem({ ...i, ...mud }) } : i)) }));
  function adicionarModelo(aid: string, mid: string) {
    const m = porId.get(mid);
    if (!m) return;
    setC((x) => aplicarModelos({ ...x, ambientes: x.ambientes.map((a) => (a.id === aid ? { ...a, itens: [...a.itens, itemDoModelo(m)] } : a)) }, [m]));
  }
  const grupos = Array.from(new Set(biblioteca.map((m) => m.grupo)));
  return (
    <div className="stack">
      {c.ambientes.length > 0 && <TotalProposta c={c} setC={setC} />}
      <p className="muted small" style={{ margin: 0 }}>Organize por ambiente (sala, cozinha…) ou use um único bloco “Escopo geral”. Em reforma de casa ou prédio, preencha o andar de cada grupo: a proposta sai andar por andar, com o valor de cada um. Ao escolher um serviço da biblioteca, os textos padrão dele entram nas outras partes.</p>
      <datalist id="lista-andares">{unicosAndares(c).map((n) => <option key={n} value={n} />)}</datalist>
      {c.ambientes.map((a, ai) => (
        <div key={a.id} className="bloco-ambiente">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input value={a.pavimento ?? ''} onChange={(e) => mudarAmb(a.id, (x) => ({ ...x, pavimento: e.target.value }))} aria-label="Andar" placeholder="Andar (opcional)" list="lista-andares" style={{ maxWidth: 190 }} />
            <input className="titulo-amb" value={a.nome} onChange={(e) => mudarAmb(a.id, (x) => ({ ...x, nome: e.target.value }))} aria-label="Nome do ambiente" />
            <span className="num muted">{formatar(totalAmbiente(a))}</span>
            <button className="btn-link" aria-label="Remover ambiente" onClick={() => window.confirm(`Remover "${a.nome}" e seus itens?`) && setC((x) => ({ ...x, ambientes: x.ambientes.filter((y) => y.id !== a.id) }))}><Icone nome="fechar" /></button>
          </div>
          {(a.pavimento || a.nota) && <input value={a.nota ?? ''} onChange={(e) => mudarAmb(a.id, (x) => ({ ...x, nota: e.target.value }))} aria-label="Frase do grupo" placeholder="Frase curta para o cliente sobre este grupo (opcional)" />}
          {a.itens.map((i, ii) => {
            const m = i.modelo_id ? porId.get(i.modelo_id) : undefined;
            return (
              <div key={i.id} className="item-escopo">
                <div className="grid" style={{ gridTemplateColumns: '1fr', gap: 6 }}>
                  <div className="row" style={{ flexWrap: 'nowrap' }}>
                    <input value={i.titulo} onChange={(e) => mudarItem(a.id, i.id, { titulo: e.target.value })} aria-label="Serviço" style={{ fontWeight: 600, flex: 1 }} />
                    {a.pavimento && <input value={i.onde ?? ''} onChange={(e) => mudarItem(a.id, i.id, { onde: e.target.value })} aria-label="Onde" placeholder="Onde (ex.: quartos)" style={{ flex: 1 }} />}
                  </div>
                  <textarea rows={2} value={i.descricao ?? ''} onChange={(e) => mudarItem(a.id, i.id, { descricao: e.target.value })} aria-label="Descrição para o cliente" placeholder="Descrição que o cliente vai ler" />
                </div>
                <div className="linha-valores">
                  <label className="campo">Qtd.<input inputMode="decimal" value={String(i.quantidade).replace('.', ',')} onChange={(e) => mudarItem(a.id, i.id, { quantidade: Number(e.target.value.replace(/\./g, '').replace(',', '.')) || 0 })} /></label>
                  <label className="campo">Unidade
                    <select value={i.unidade} onChange={(e) => mudarItem(a.id, i.id, { unidade: e.target.value })}>{Object.entries(UNIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  </label>
                  <label className="campo">Preço unit.<CampoValor valor={paraCentavos(i.preco_unitario)} aoMudar={(v) => mudarItem(a.id, i.id, { preco_unitario: Number(paraBanco(v ?? 0)) })} /></label>
                  {m && m.complexidade.length > 0 && (
                    <label className="campo">Complexidade
                      <select value={i.complexidade ?? ''} onChange={(e) => { const k = m.complexidade.find((x) => x.nivel === e.target.value); mudarItem(a.id, i.id, { complexidade: k?.nivel ?? null, fator: k?.fator ?? 1 }); }}>
                        {m.complexidade.map((k) => <option key={k.nivel} value={k.nivel}>{k.nivel} (×{String(k.fator).replace('.', ',')})</option>)}
                      </select>
                    </label>
                  )}
                  <div className="campo"><span>Total</span><b className="num" style={{ padding: '9px 0' }}>{formatar(paraCentavos(totalItem(i)))}</b></div>
                  <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                    <button className="btn-link" aria-label="Subir serviço" title="Subir" disabled={ii === 0} onClick={() => setC((x) => moverItem(x, ai, ii, -1))}>↑</button>
                    <button className="btn-link" aria-label="Descer serviço" title="Descer" disabled={ii === a.itens.length - 1} onClick={() => setC((x) => moverItem(x, ai, ii, 1))}>↓</button>
                    <button className="btn-link" aria-label="Remover item" title="Tirar este serviço" onClick={() => mudarAmb(a.id, (x) => ({ ...x, itens: x.itens.filter((y) => y.id !== i.id) }))}><Icone nome="fechar" /></button>
                  </div>
                </div>
                {m && m.pontos_conferir.length > 0 && <div className="muted small">Conferir: {m.pontos_conferir.join(' · ')}</div>}
                {m && !(Number(m.preco_base) > 0) && !(paraCentavos(i.preco_unitario) > 0) && <div className="small" style={{ color: 'var(--alerta)' }}>Este serviço ainda não tem preço base na biblioteca. Informe o preço aqui ou cadastre na biblioteca.</div>}
              </div>
            );
          })}
          <div className="row">
            <select value="" onChange={(e) => adicionarModelo(a.id, e.target.value)} aria-label="Adicionar serviço da biblioteca" style={{ maxWidth: 320 }}>
              <option value="">+ Serviço da biblioteca…</option>
              {grupos.map((g) => <optgroup key={g} label={g}>{biblioteca.filter((m) => m.grupo === g).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</optgroup>)}
            </select>
            <button className="btn-secundario" onClick={() => mudarAmb(a.id, (x) => ({ ...x, itens: [...x.itens, { id: novoId(), titulo: '', descricao: '', unidade: 'vb', quantidade: 1, preco_unitario: 0, total: 0 }] }))}>+ Item livre</button>
          </div>
        </div>
      ))}
      <div className="row">
        <button className="btn-secundario" onClick={() => setC((x) => ({ ...x, ambientes: [...x.ambientes, { id: novoId(), nome: x.ambientes.length ? 'Novo ambiente' : 'Escopo geral', itens: [] }] }))}><Icone nome="mais" /> Ambiente</button>
      </div>
    </div>
  );
}

/** Valor total editável: digite o novo total e a diferença é repartida entre os itens. */
function TotalProposta({ c, setC }: { c: Conteudo; setC: SetC }) {
  const total = totalConteudo(c);
  const [aberto, setAberto] = useState(false);
  const [alvo, setAlvo] = useState<Centavos | null>(null);
  const toast = useToast();
  function aplicar() {
    if (!alvo || alvo <= 0) return;
    setC((x) => ajustarTotal(x, alvo));
    setAberto(false);
    toast('Valor ajustado nos itens. Parcelas e pacote acompanharam o novo total.');
  }
  const dif = alvo && total > 0 ? ((alvo - total) / total) * 100 : 0;
  return (
    <div className="total-proposta">
      <div>
        <span className="muted small">Valor da proposta</span>
        <b className="num">{formatar(total)}</b>
      </div>
      {aberto ? (
        <div className="total-proposta-editar">
          <label className="campo"><span>Novo valor total</span><CampoValor valor={alvo} aoMudar={setAlvo} autoFocus /></label>
          {!!alvo && alvo !== total && <span className="small muted">{dif > 0 ? '+' : ''}{dif.toFixed(1).replace('.', ',')}% · repartido entre os itens na proporção de cada um</span>}
          <div className="row">
            <button className="btn-primario" onClick={aplicar} disabled={!alvo || alvo <= 0 || alvo === total}>Aplicar</button>
            <button className="btn-link" onClick={() => setAberto(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <button className="btn-secundario" onClick={() => { setAlvo(total); setAberto(true); }}><Icone nome="editar" /> Mudar o valor total</button>
      )}
    </div>
  );
}

function AbaResponsabilidades({ c, setC }: { c: Conteudo; setC: SetC }) {
  const partesBase = ['ROSAE', 'Cliente', 'Parceiro'];
  const todas = Array.from(new Set([...partesBase, ...c.responsabilidades.map((r) => r.parte)]));
  const itens = (parte: string) => c.responsabilidades.find((r) => r.parte === parte)?.itens ?? [];
  const mudar = (parte: string, v: string[]) =>
    setC((x) => {
      const outras = x.responsabilidades.filter((r) => r.parte !== parte);
      return { ...x, responsabilidades: todas.map((pp) => (pp === parte ? { parte, itens: v } : outras.find((r) => r.parte === pp) ?? { parte: pp, itens: [] })).filter((r) => r.itens.length || partesBase.includes(r.parte)) };
    });
  return (
    <div className="grid grid-3">
      {todas.map((parte) => (
        <ListaTexto key={parte} rotulo={parte === 'Parceiro' ? 'Equipes parceiras' : parte} valor={itens(parte)} aoMudar={(v) => mudar(parte, v)} />
      ))}
    </div>
  );
}

function AbaPrazo({ c, setC, propostaId }: { c: Conteudo; setC: SetC; propostaId: string }) {
  const somaDias = c.etapas.reduce((s, e) => s + (Number(e.prazo_dias) || 0), 0);
  const fila = useFila(propostaId);
  const datas = datasDasEtapas(c);
  const entrega = dataEntrega(c);
  return (
    <div className="stack">
      <p className="muted small" style={{ margin: 0 }}>As etapas e os dias vêm sugeridos pelo orçamento automático. Mude o que quiser: nome, dias, ordem, inclua ou tire etapas. Com a data de início, o sistema calcula a data de cada etapa e da entrega (e você pode mudar o término de qualquer etapa).</p>
      <div className="grid grid-3">
        <label className="campo">Início previsto <Ajuda>Opcional. Aparece na capa e no cronograma, com a data de cada etapa e da entrega.</Ajuda>
          <input type="date" value={c.data_inicio ?? ''} onChange={(e) => setC((x) => ({ ...x, data_inicio: e.target.value || null }))} />
        </label>
        <label className="campo">Prazo total (dias corridos) <Ajuda>Acompanha a soma das etapas quando todas têm dias. Pode ser menor que a soma se etapas andam juntas.</Ajuda>
          <input type="number" min={1} value={c.prazo_total_dias ?? ''} onChange={(e) => setC((x) => ({ ...x, prazo_total_dias: e.target.value ? Math.max(1, Number(e.target.value)) : null }))} placeholder={somaDias ? String(somaDias) : ''} />
        </label>
        <div className="campo"><span>Entrega prevista</span><b style={{ padding: '9px 0' }}>{entrega ? formatarData(entrega) : <span className="muted">informe o início</span>}</b></div>
      </div>
      <EncaixeAgenda fila={fila} dias={Number(c.prazo_total_dias) || somaDias} inicio={c.data_inicio} aoUsar={(d) => setC((x) => ({ ...x, data_inicio: d }))} />
      {c.etapas.map((e, k) => (
        <div key={k} className="linha-valores" style={{ alignItems: 'end' }}>
          <label className="campo" style={{ flex: 2 }}>Etapa {k + 1}<input value={e.nome} onChange={(ev) => setC((x) => mudarEtapa(x, k, { nome: ev.target.value }))} /></label>
          <label className="campo" style={{ flex: 3 }}>Descrição<input value={e.descricao ?? ''} onChange={(ev) => setC((x) => mudarEtapa(x, k, { descricao: ev.target.value }))} /></label>
          <label className="campo" style={{ maxWidth: 90 }}>Dias<input type="number" min={0} value={e.prazo_dias ?? ''} onChange={(ev) => setC((x) => mudarEtapa(x, k, { prazo_dias: ev.target.value ? Number(ev.target.value) : null }))} /></label>
          {datas && <div className="campo" style={{ maxWidth: 110 }}><span>Início</span><span className="num" style={{ padding: '9px 0' }}>{formatarData(datas[k].inicio)}</span></div>}
          {datas && <label className="campo" style={{ maxWidth: 160 }}>Término<input type="date" min={datas[k].inicio} value={datas[k].fim} onChange={(ev) => ev.target.value && setC((x) => definirFimEtapa(x, k, ev.target.value))} /></label>}
          <label className="campo" style={{ maxWidth: 90 }}>% valor<input type="number" min={0} max={100} value={e.percentual ?? ''} onChange={(ev) => setC((x) => mudarEtapa(x, k, { percentual: ev.target.value ? Number(ev.target.value) : null }))} /></label>
          <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
            <button className="btn-link" aria-label="Subir etapa" title="Subir" disabled={k === 0} onClick={() => setC((x) => moverEtapa(x, k, -1))}>↑</button>
            <button className="btn-link" aria-label="Descer etapa" title="Descer" disabled={k === c.etapas.length - 1} onClick={() => setC((x) => moverEtapa(x, k, 1))}>↓</button>
            <button className="btn-link" aria-label="Remover etapa" title="Tirar esta etapa" onClick={() => setC((x) => tirarEtapa(x, k))}><Icone nome="fechar" /></button>
          </div>
        </div>
      ))}
      <div className="row">
        <button className="btn-secundario" onClick={() => setC((x) => incluirEtapa(x, ''))}><Icone nome="mais" /> Etapa</button>
        {somaDias > 0 && <span className="muted small">Soma das etapas: {somaDias} dias</span>}
      </div>
      <label className="campo">
        <span>Prazo (como o cliente vai ler)</span>
        <input value={c.prazo_texto} onChange={(e) => setC({ ...c, prazo_texto: e.target.value })} placeholder={somaDias ? `${somaDias} dias corridos após a aprovação` : 'Ex.: 30 dias corridos após a aprovação'} />
      </label>
    </div>
  );
}

function AbaPagamento({ c, setC }: { c: Conteudo; setC: SetC }) {
  const total = totalConteudo(c);
  const soma = somaParcelas(c);
  const [n, setN] = useState(3);
  const parcelas = c.pagamento.parcelas;
  const mudar = (k: number, m: Partial<(typeof parcelas)[number]>) => setC((x) => ({ ...x, pagamento: { ...x.pagamento, parcelas: x.pagamento.parcelas.map((p, j) => (j === k ? { ...p, ...m } : p)) } }));
  const sugerir = (modo: 'entrada_parcelas' | 'etapas' | 'mensal') => setC((x) => ({ ...x, pagamento: { ...x.pagamento, parcelas: sugerirPagamento(total, modo, n, x.etapas) } }));
  return (
    <div className="stack">
      <div className="row">
        <span className="muted small">Sugerir:</span>
        <button className="btn-secundario" onClick={() => sugerir('entrada_parcelas')} disabled={total <= 0}>Entrada 30% + parcelas</button>
        <button className="btn-secundario" onClick={() => sugerir('etapas')} disabled={total <= 0 || c.etapas.length === 0}>Por etapa</button>
        <button className="btn-secundario" onClick={() => sugerir('mensal')} disabled={total <= 0}>Mensal</button>
        <label className="row small" style={{ gap: 4 }}>em <input type="number" min={1} max={36} value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} style={{ width: 64 }} /> vezes</label>
      </div>
      {parcelas.map((p, k) => (
        <div key={k} className="linha-valores" style={{ alignItems: 'end' }}>
          <label className="campo" style={{ flex: 2 }}>Descrição<input value={p.descricao} onChange={(e) => mudar(k, { descricao: e.target.value })} /></label>
          <label className="campo" style={{ flex: 2 }}>Quando<input value={p.quando ?? ''} onChange={(e) => mudar(k, { quando: e.target.value })} placeholder="Na assinatura, 30 dias, ao concluir…" /></label>
          <label className="campo" style={{ flex: 1 }}>Valor<CampoValor valor={paraCentavos(p.valor)} aoMudar={(v) => mudar(k, { valor: Number(paraBanco(v ?? 0)) })} /></label>
          <button className="btn-link" aria-label="Remover parcela" onClick={() => setC((x) => ({ ...x, pagamento: { ...x.pagamento, parcelas: x.pagamento.parcelas.filter((_, j) => j !== k) } }))}><Icone nome="fechar" /></button>
        </div>
      ))}
      <div className="row">
        <button className="btn-secundario" onClick={() => setC((x) => ({ ...x, pagamento: { ...x.pagamento, parcelas: [...x.pagamento.parcelas, { descricao: `Parcela ${x.pagamento.parcelas.length + 1}`, valor: 0 }] } }))}><Icone nome="mais" /> Parcela</button>
        {parcelas.length > 0 && (
          <span className="small" style={{ color: soma === total ? 'var(--favoravel)' : 'var(--desfavoravel)' }}>
            Soma {formatar(soma)} de {formatar(total)}{soma !== total ? ` · diferença ${formatar(total - soma)}` : ' · confere'}
          </span>
        )}
        {parcelas.length > 0 && soma !== total && total > 0 && <button className="btn-link" onClick={() => setC((x) => parcelasAoTotal(x))}>Ajustar as parcelas ao total</button>}
      </div>
      <label className="campo">Observação sobre pagamento<input value={c.pagamento.descricao} onChange={(e) => setC({ ...c, pagamento: { ...c.pagamento, descricao: e.target.value } })} placeholder="Ex.: PIX ou transferência. Materiais pagos diretamente pelo cliente." /></label>
    </div>
  );
}

function AbaCustos({ custos, setCustos, notas, setNotas, total, carregado, salvar, composicao, custoComposicao }: { custos: Custo[]; setCustos: (c: Custo[]) => void; notas: string; setNotas: (s: string) => void; total: Centavos; carregado: boolean; salvar: () => void; composicao: React.ReactNode; custoComposicao: number }) {
  if (!carregado) return <Carregando />;
  const custoTotal = somar(custos.map((x) => paraCentavos(x.valor))) + Math.round(custoComposicao * 100);
  const margem = total - custoTotal;
  const pct = total > 0 ? Math.round((margem / total) * 1000) / 10 : 0;
  return (
    <div className="stack">
      <div className="aviso info"><span>Só você vê esta parte. Custos e margem nunca vão para a proposta, o link ou o PDF.</span></div>
      {composicao}
      <h2>Outros custos</h2>
      <p className="muted small" style={{ margin: 0 }}>Custos que não estão nas composições: deslocamento, empreiteiro por preço fechado, impostos, taxas.</p>
      {custos.map((x, k) => (
        <div key={k} className="linha-valores" style={{ alignItems: 'end' }}>
          <label className="campo" style={{ flex: 3 }}>Custo<input value={x.descricao} onChange={(e) => setCustos(custos.map((y, j) => (j === k ? { ...y, descricao: e.target.value } : y)))} placeholder="Mão de obra parceira, material, deslocamento, impostos…" /></label>
          <label className="campo" style={{ flex: 1 }}>Valor<CampoValor valor={paraCentavos(x.valor)} aoMudar={(v) => setCustos(custos.map((y, j) => (j === k ? { ...y, valor: Number(paraBanco(v ?? 0)) } : y)))} /></label>
          <button className="btn-link" aria-label="Remover custo" onClick={() => setCustos(custos.filter((_, j) => j !== k))}><Icone nome="fechar" /></button>
        </div>
      ))}
      <div className="row"><button className="btn-secundario" onClick={() => setCustos([...custos, { descricao: '', valor: 0 }])}><Icone nome="mais" /> Custo</button></div>
      <div className="grid grid-3">
        <div className="kpi"><div className="rotulo">Preço</div><div className="valor num">{formatar(total)}</div></div>
        <div className="kpi"><div className="rotulo">Custo previsto</div><div className="valor num">{formatar(custoTotal)}</div></div>
        <div className="kpi"><div className="rotulo">Margem prevista</div><div className="valor num" style={{ color: margem < 0 ? 'var(--desfavoravel)' : undefined }}>{formatar(margem)} · {String(pct).replace('.', ',')}%</div></div>
      </div>
      <label className="campo">Notas internas<textarea value={notas} onChange={(e) => setNotas(e.target.value)} /></label>
      <div className="row"><button className="btn-primario" onClick={salvar}>Salvar custos</button></div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Versão emitida: link, envio e respostas do cliente
// ---------------------------------------------------------------------
function VersaoEmitida({ carga, versao, anterior, ehUltima, aoMudar, aoEditar }: { carga: Carga; versao: PropostaVersao; anterior?: PropostaVersao; ehUltima: boolean; aoMudar: () => void; aoEditar: () => void }) {
  const toast = useToast();
  const p = carga.proposta;
  const { podeFinanceiro } = useAuth();
  const [params, setParams] = useSearchParams();
  const [link, setLink] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [comparar, setComparar] = useState(false);
  // Aditivo recém-criado chega com ?enviar=email: a janela do e-mail já abre.
  const [email, setEmail] = useState(() => params.get('enviar') === 'email' && ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada');
  // Vindo da lista ("Alterar valor"), a janela já abre; depois do reenvio, mostra o aviso do novo valor.
  const [alterar, setAlterar] = useState(() => params.get('alterar') === 'valor' && ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada');
  const [reenviada] = useState(() => (params.get('reenviada') && ehUltima ? params.get('reenviada') : null));
  const ehAditivo = p.tipo === 'aditivo';
  useEffect(() => {
    if (params.get('enviar') || params.get('alterar') || params.get('reenviada')) {
      const n = new URLSearchParams(params); n.delete('enviar'); n.delete('alterar'); n.delete('reenviada'); setParams(n, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [emails, setEmails] = useState(0);
  const [gerando, setGerando] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ blob: Blob; nome: string } | null>(null);
  const [pdfAberto, setPdfAberto] = useState(false);
  const [verLink, setVerLink] = useState(false);
  const c = normalizar(versao.conteudo as Partial<Conteudo>);
  const eventos = carga.eventos.filter((e) => e.versao_id === versao.id);
  const respostas = carga.eventos.filter((e) => ['aceita', 'aceite_registrado', 'ajuste_pedido', 'recusada', 'nao_aceita', 'reaberta'].includes(e.tipo));
  const vencida = versao.validade ? versao.validade < new Date().toISOString().slice(0, 10) : false;
  const doc: DadosDocumento = {
    codigo: p.codigo, tipo: p.tipo, titulo: p.titulo, versao: versao.numero, cliente: p.pessoa?.nome ?? '', emitida_em: versao.emitida_em,
    validade: versao.validade, hash: versao.hash, conteudo: c, empresa: carga.empresa,
  };

  async function gerarLink(): Promise<string | null> {
    setErro(null);
    const r = await supabase.rpc('criar_link_proposta', { p_versao: versao.id, p_dias: 60 });
    if (r.error) { setErro(mensagemErro(r.error)); return null; }
    const url = `${window.location.origin}/p/${r.data as string}`;
    setLink(url);
    return url;
  }

  /** Dados das mensagens de envio: serviço, bairro, validade e quem assina. */
  const dadosMensagem = (extra: { link?: string | null; comPdf?: boolean }) => ({
    cliente: p.pessoa?.nome, titulo: p.titulo, local: c.local || carga.proposta.oportunidade?.local_obra, versao: versao.numero,
    validade: versao.validade, aditivo: ehAditivo, responsavel: carga.empresa?.responsavel, empresa: carga.empresa, ...extra,
  });
  /** Mensagem com o link da proposta e o convite para o site e o Instagram (aditivo vai sem convite). */
  function textoComLink(url: string): string {
    return mensagemWhatsApp(dadosMensagem({ link: url }));
  }

  /** PDF baixado e mandado por outro caminho: conta como enviada (e os lembretes passam a contar daqui). */
  async function jaEnviei() {
    const r = await supabase.rpc('registrar_envio_proposta', { p_versao: versao.id, p_canal: 'manual', p_destinatario: null });
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Marcada como enviada. Se o cliente não responder em 3 dias, aparece em Pendências.');
    aoMudar();
  }

  /** Copia a mensagem pronta (link + convite) para colar no WhatsApp Web ou onde preferir, e marca como enviada. */
  async function copiarMensagem() {
    const url = link ?? (await gerarLink());
    if (!url) return;
    try { await navigator.clipboard.writeText(textoComLink(url)); } catch { return setErro('O navegador não deixou copiar. Use “Mandar só o link”.'); }
    const r = await supabase.rpc('registrar_envio_proposta', { p_versao: versao.id, p_canal: 'whatsapp', p_destinatario: p.pessoa?.telefone || null });
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Mensagem copiada com o link. Cole na conversa do cliente.');
    aoMudar();
  }

  async function enviar(canal: 'whatsapp' | 'email') {
    const url = link ?? (await gerarLink());
    if (!url) return;
    const texto = textoComLink(url);
    const destino = canal === 'whatsapp' ? p.pessoa?.telefone ?? '' : p.pessoa?.email ?? '';
    const alvo = canal === 'whatsapp'
      ? linkWhatsApp(destino, texto) ?? `https://wa.me/?text=${encodeURIComponent(texto)}`
      : `mailto:${encodeURIComponent(destino)}?subject=${encodeURIComponent(assuntoEmail({ codigo: p.codigo, titulo: p.titulo, local: c.local, aditivo: ehAditivo }))}&body=${encodeURIComponent(texto)}`;
    window.open(alvo, '_blank', 'noopener');
    const r = await supabase.rpc('registrar_envio_proposta', { p_versao: versao.id, p_canal: canal, p_destinatario: destino || null });
    if (r.error) return setErro(mensagemErro(r.error));
    toast(canal === 'whatsapp' ? 'Mensagem preparada no WhatsApp. Confira e toque em enviar.' : 'E-mail preparado no seu aplicativo de e-mail. Confira e envie.');
    aoMudar();
  }

  /** Gera o PDF deitado com o botão de aceite apontando para o link seguro desta versão. */
  async function gerarPdf(): Promise<{ blob: Blob; nome: string } | null> {
    if (pdf) return pdf;
    setErro(null);
    const url = link ?? (await gerarLink());
    if (!url) return null;
    setGerando('Preparando o PDF…');
    try {
      const blob = await gerarPdfProposta(doc, { aceite: url, aoProgredir: (f, t) => setGerando(`Preparando o PDF… página ${f} de ${t}`) });
      const pronto = { blob, nome: nomeDoPdf(doc) };
      setPdf(pronto);
      return pronto;
    } catch (e) {
      setErro(`Não consegui gerar o PDF: ${e instanceof Error ? e.message : 'erro inesperado'}. Tente de novo.`);
      return null;
    } finally { setGerando(null); }
  }

  const textoPdf = () => mensagemWhatsApp(dadosMensagem({ link: link, comPdf: true }));

  /** Compartilha o arquivo pronto. No celular abre a lista de apps com o PDF anexado. */
  async function compartilharPdf(arquivo: { blob: Blob; nome: string }) {
    const texto = textoPdf();
    const r = await compartilharArquivo(arquivo.blob, arquivo.nome, texto);
    if (r === 'cancelado') return;
    if (r === 'sem-suporte') {
      baixarArquivo(arquivo.blob, arquivo.nome);
      window.open(linkWhatsApp(p.pessoa?.telefone ?? '', texto) ?? `https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
      toast('PDF salvo. No WhatsApp, toque no clipe, anexe o arquivo e envie.');
    } else toast('Proposta enviada com o PDF.');
    await supabase.rpc('registrar_envio_proposta', { p_versao: versao.id, p_canal: 'whatsapp', p_destinatario: p.pessoa?.telefone || null });
    aoMudar();
  }

  async function revogar() {
    if (!window.confirm('Desativar todos os links desta versão? O cliente não conseguirá mais abrir os links já enviados.')) return;
    const r = await supabase.rpc('revogar_links_proposta', { p_versao: versao.id });
    if (r.error) return setErro(mensagemErro(r.error));
    setLink(null);
    toast('Links desativados.');
    aoMudar();
  }

  return (
    <div className="grid editor-emitida">
      <div className="stack">
        <div className="card">
          <h2 style={{ marginBottom: 6 }}>Versão {versao.numero} · {formatar(doBanco(versao.valor_total))}</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Emitida em {formatarDataHora(versao.emitida_em)} · válida até {formatarData(versao.validade)}{vencida ? ' (vencida)' : ''} · código {versao.hash?.slice(0, 16).toUpperCase()}
          </p>
          {p.versao_aprovada_id === versao.id && (
            <>
              <div className="aviso ok" style={{ marginTop: 10 }}><Icone nome="check" /><span>Aprovada por <b>{p.aprovada_por_nome}</b> em {formatarDataHora(p.aprovada_em)}.</span></div>
              {p.tipo === 'proposta'
                ? <ContratoDoAceite proposta={p} versaoId={versao.id} conteudo={versao.conteudo as Partial<Conteudo>} />
                : <Converter proposta={p} versaoId={versao.id} />}
            </>
          )}
          {!ehUltima && <div className="aviso info" style={{ marginTop: 10 }}><span>Existe versão mais nova. Esta continua guardada como histórico, mas não pode mais ser aceita.</span></div>}
          {reenviada && (
            <div className="aviso ok" style={{ marginTop: 10 }}><Icone nome="check" /><span>Novo valor pronto na versão {versao.numero}{reenviada !== '1' ? ` (antes ${formatar(Number(reenviada))})` : ''}, com validade renovada. Agora envie ao cliente pelo WhatsApp ou e-mail aqui embaixo. O link antigo passa a avisar que existe uma versão mais nova.</span></div>
          )}
          {ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada' && (
            <div className="editar-emitida">
              <div>
                <b>Negociou com o cliente?</b>
                <span className="muted small">“Alterar valor e reenviar” cria a versão {versao.numero + 1} só com o novo total (itens e parcelas acompanham), já emitida e pronta para enviar. A versão {versao.numero} fica guardada como enviada. Para mudar itens, prazo ou texto, use “Editar orçamento”.</span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn-primario" onClick={() => setAlterar(true)}><Icone nome="editar" /> Alterar valor e reenviar</button>
                <button className="btn-secundario" onClick={aoEditar}>Editar orçamento</button>
              </div>
            </div>
          )}
          {p.estado === 'aprovada' && p.versao_aprovada_id === versao.id && (
            <div className="aviso info" style={{ marginTop: 10 }}>
              <span>{p.tipo === 'aditivo'
                ? 'Aditivo aceito pelo cliente, então não muda mais. Para acrescentar outra coisa, lance um novo aditivo no orçamento original.'
                : <>Já aprovada pelo cliente, então não muda mais. Serviço a mais entra como <b>aditivo</b> aqui embaixo, com itens e valor próprios. Para reaproveitar este orçamento em outro cliente, use Duplicar.</>}</span>
            </div>
          )}
          <Erro mensagem={erro} />
          {ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada' && (
            <div className="stack" style={{ marginTop: 12 }}>
              <div className="row">
                {ehAditivo && <button className="btn-primario" disabled={!!gerando} onClick={() => setEmail(true)}><Icone nome="documento" /> Enviar aditivo por e-mail</button>}
                <button className={ehAditivo ? 'btn-secundario' : 'btn-primario'} disabled={!!gerando} onClick={async () => { const a = await gerarPdf(); if (a) setPdfAberto(true); }}><Icone nome="mensagem" /> Enviar PDF pelo WhatsApp</button>
                {!ehAditivo && <button className="btn-secundario" disabled={!!gerando} onClick={() => setEmail(true)}><Icone nome="documento" /> Enviar por e-mail</button>}
              </div>
              {gerando && <div className="aviso info"><span className="girando" aria-hidden="true">◌</span><span>{gerando}</span></div>}
              {link && verLink && (
                <div className="aviso info" style={{ wordBreak: 'break-all' }}>
                  <span>{link} <button className="btn-link" onClick={() => { navigator.clipboard.writeText(link); toast('Link copiado.'); }}>Copiar</button></span>
                </div>
              )}
              <p className="muted small" style={{ margin: 0 }}>O cliente recebe o arquivo PDF deitado, como uma apresentação. Dentro dele há o botão “Aceitar esta proposta”, que abre a página segura de aceite (válida por 60 dias). Ninguém precisa copiar link.</p>
            </div>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn-secundario" disabled={!!gerando} onClick={async () => { const a = await gerarPdf(); if (a) baixarArquivo(a.blob, a.nome); }}><Icone nome="baixar" /> Baixar PDF</button>
            {ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada' && <button className="btn-link" onClick={() => enviar('whatsapp')}>Mandar só o link</button>}
            {ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada' && !carga.eventos.some((e) => e.versao_id === versao.id && (e.tipo === 'enviada_email' || e.tipo === 'enviada_whatsapp')) && (
              <button className="btn-link" onClick={jaEnviei}>Já enviei por outro caminho</button>
            )}
            {ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada' && <button className="btn-link" onClick={copiarMensagem}>Copiar mensagem</button>}
            {ehUltima && p.estado !== 'aprovada' && p.estado !== 'recusada' && !verLink && <button className="btn-link" onClick={async () => { if (link || (await gerarLink())) setVerLink(true); }}>Ver link</button>}
            {anterior && <button className="btn-link" onClick={() => setComparar(true)}>Comparar com v{anterior.numero}</button>}
            {ehUltima && <button className="btn-link" onClick={revogar}>Desativar links</button>}
          </div>
        </div>
        {p.tipo === 'proposta' && p.estado === 'aprovada' && p.versao_aprovada_id === versao.id && podeFinanceiro && <QuadroRecebido propostaId={p.id} aoMudar={aoMudar} compacto />}
        {p.tipo === 'proposta' && p.estado === 'aprovada' && p.versao_aprovada_id === versao.id && <AditivosDoOrcamento proposta={p} />}
        <HistoricoEmails key={emails} versaoId={versao.id} versao={versao.numero} />
        {respostas.length > 0 && (
          <div className="card">
            <h2 style={{ marginBottom: 8 }}>Respostas do cliente</h2>
            <ul className="linha-tempo">
              {respostas.map((e) => (
                <li key={e.id} className={e.tipo}>
                  <div className="small muted">{formatarDataHora(e.em)} · {EVENTO_PROPOSTA[e.tipo]} · v{carga.versoes.find((v) => v.id === e.versao_id)?.numero}</div>
                  <div><b>{e.nome}</b>{e.email ? ` · ${e.email}` : ''}{e.documento ? ` · doc. ${e.documento}` : ''}</div>
                  {e.comentario && <div style={{ whiteSpace: 'pre-wrap' }}>{e.comentario}</div>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Histórico desta versão</h2>
          {eventos.length === 0 ? <p className="muted">Sem eventos.</p> : (
            <ul className="linha-tempo">
              {eventos.map((e) => (
                <li key={e.id} className={e.tipo}>
                  <div className="small muted">{formatarDataHora(e.em)}</div>
                  <div>{EVENTO_PROPOSTA[e.tipo] ?? e.tipo}{e.email ? ` · ${e.email}` : ''}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="card"><PropostaDocumento d={doc} /></div>
      {comparar && anterior && <Comparacao a={normalizar(anterior.conteudo as Partial<Conteudo>)} b={c} na={anterior.numero} nb={versao.numero} aoFechar={() => setComparar(false)} />}
      {alterar && <AlterarValor proposta={p} versao={versao} conteudo={c} aoFechar={() => setAlterar(false)} aoConcluir={(nova, antes) => { setAlterar(false); setParams({ v: nova, reenviada: String(antes) }); aoMudar(); }} />}
      {email && (
        <EnviarEmail aditivo={ehAditivo} versaoId={versao.id} codigo={p.codigo} versao={versao.numero} titulo={p.titulo} cliente={p.pessoa?.nome ?? ''} emailCliente={p.pessoa?.email ?? null}
          aoFechar={() => setEmail(false)} aoEnviar={() => { setEmails((n) => n + 1); aoMudar(); }} abrirNoAplicativo={() => enviar('email')}
          anexo={async () => { const a = await gerarPdf(); return a ? { nome: a.nome, base64: await paraBase64(a.blob) } : null; }} empresa={carga.empresa}
          mensagemPadrao={(comPdf) => mensagemEmail(dadosMensagem({ comPdf }))}
          assuntoPadrao={assuntoEmail({ codigo: p.codigo, titulo: p.titulo, local: c.local || carga.proposta.oportunidade?.local_obra, aditivo: ehAditivo })} />
      )}
      {pdfAberto && pdf && (
        <Modal titulo="PDF pronto para enviar" aoFechar={() => setPdfAberto(false)}
          rodape={<><button className="btn-link" onClick={() => baixarArquivo(pdf.blob, pdf.nome)}>Só baixar</button><button className="btn-primario" onClick={() => { setPdfAberto(false); compartilharPdf(pdf); }}><Icone nome="mensagem" /> Enviar pelo WhatsApp</button></>}>
          <div className="pdf-pronto">
            <span className="pdf-pronto-icone" aria-hidden="true">PDF</span>
            <div><b>{pdf.nome}</b><span className="muted small">{(pdf.blob.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB · páginas deitadas 16:9 · botão de aceite clicável</span></div>
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>No celular, escolha o WhatsApp e a conversa do cliente: o arquivo vai anexado. No computador, o arquivo é salvo e o WhatsApp abre na conversa para você anexar.</p>
        </Modal>
      )}
    </div>
  );
}

/**
 * Depois de uma negociação: novo total numa versão nova, já emitida e pronta para reenviar.
 * Só o valor muda (itens, parcelas, pacote escolhido e à vista acompanham); o resto da proposta fica igual.
 */
function AlterarValor({ proposta: p, versao, conteudo, aoFechar, aoConcluir }: { proposta: Proposta; versao: PropostaVersao; conteudo: Conteudo; aoFechar: () => void; aoConcluir: (novaVersao: string, valorAntes: number) => void }) {
  const toast = useToast();
  const atual = totalConteudo(conteudo);
  const [alvo, setAlvo] = useState<Centavos | null>(null);
  const [modo, setModo] = useState<'valor' | 'desconto'>('valor');
  const [pct, setPct] = useState('');
  const [motivo, setMotivo] = useState('');
  const [rodando, setRodando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const pedido = modo === 'valor' ? alvo : (() => { const x = Number(pct.replace(',', '.')); return x > 0 && x < 100 ? Math.round(atual * (1 - x / 100)) : null; })();
  const r = useMemo(() => (pedido && pedido > 0 && pedido !== atual ? reajustarValor(conteudo, pedido) : null), [conteudo, pedido, atual]);

  async function confirmar() {
    if (!r) return;
    setErro(null);
    setRodando('Criando a nova versão…');
    try {
      const nv = await supabase.rpc('nova_versao_proposta', { p_proposta: p.id });
      if (nv.error) throw nv.error;
      const id = nv.data as string;
      const pr = prepararParaSalvar(r.conteudo);
      const up = await supabase.from('proposta_versao').update({ conteudo: pr.conteudo, valor_total: pr.valor_total }).eq('id', id);
      if (up.error) throw up.error;
      setRodando('Emitindo com validade renovada…');
      const em = await supabase.rpc('emitir_versao', { p_versao: id });
      if (em.error) {
        // A versão fica salva como rascunho: dá para conferir e emitir pelo editor.
        setRodando(null);
        setErro(`O novo valor foi salvo na versão ${versao.numero + 1}, mas ela não pôde ser emitida: ${mensagemErro(em.error)} Abra a versão, confira e emita.`);
        return;
      }
      if (p.oportunidade_id) {
        await supabase.from('interacao').insert({ oportunidade_id: p.oportunidade_id, tipo: 'nota', texto: textoReajuste(r, versao.numero + 1, motivo) });
      }
      toast(`Versão ${versao.numero + 1} emitida com ${formatar(r.depois)}. Agora é só enviar.`);
      aoConcluir(id, r.antes);
    } catch (e) {
      setRodando(null);
      setErro(mensagemErro(e));
    }
  }

  return (
    <Modal titulo="Alterar valor e reenviar" aoFechar={aoFechar}
      rodape={<><button className="btn-link" onClick={aoFechar}>Cancelar</button><button className="btn-primario" disabled={!r || !!rodando} onClick={confirmar}>{rodando ?? `Criar versão ${versao.numero + 1} e emitir`}</button></>}>
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>Valor atual (versão {versao.numero}): <b>{formatar(atual)}</b>. A proposta continua igual; só o valor muda, e a validade recomeça a contar.</p>
        <div className="segmentado">
          <button className={modo === 'valor' ? 'ativo' : ''} onClick={() => setModo('valor')}>Novo valor</button>
          <button className={modo === 'desconto' ? 'ativo' : ''} onClick={() => setModo('desconto')}>Desconto em %</button>
        </div>
        {modo === 'valor' ? (
          <label className="campo"><span>Novo valor total</span><CampoValor valor={alvo} aoMudar={setAlvo} autoFocus /></label>
        ) : (
          <label className="campo"><span>Desconto sobre {formatar(atual)}</span><input inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="Ex.: 5" autoFocus /></label>
        )}
        <label className="campo"><span>O que foi negociado <span className="muted small">(só para você, vai para o histórico)</span></span><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente pediu desconto para fechar à vista" /></label>
        {r && (
          <div className="card" style={{ padding: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span>{formatar(r.antes)} → <b>{formatar(r.depois)}</b></span>
              <span className={`selo ${r.diferenca < 0 ? 'alerta' : 'ok'}`}>{r.diferenca < 0 ? '−' : '+'}{formatar(Math.abs(r.diferenca))} ({r.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</span>
            </div>
            {r.parcelas.length > 0 && (
              <table className="tabela" style={{ marginTop: 8 }}>
                <thead><tr><th>Pagamento</th><th className="right">Antes</th><th className="right">Agora</th></tr></thead>
                <tbody>{r.parcelas.map((x, k) => <tr key={k}><td>{x.descricao}</td><td className="right muted">{formatar(x.antes)}</td><td className="right">{formatar(x.depois)}</td></tr>)}</tbody>
              </table>
            )}
            {r.outrosPacotes && <p className="muted small" style={{ marginBottom: 0 }}>O pacote escolhido passa a {formatar(r.depois)}. Os outros pacotes da comparação continuam com os valores de antes; para mudá-los, use “Editar orçamento”.</p>}
          </div>
        )}
        <Erro mensagem={erro} />
      </div>
    </Modal>
  );
}

// Proposta aprovada vira obra (ou o aditivo entra na obra). Repetir não duplica.
function Converter({ proposta, versaoId }: { proposta: Proposta; versaoId: string }) {
  const navegar = useNavigate();
  const toast = useToast();
  const [erro, setErro] = useState<string | null>(null);
  const [rodando, setRodando] = useState(false);
  const existente = useConsulta(async () => {
    if (proposta.tipo === 'aditivo') return ok(await supabase.from('servico').select('obra_id').eq('origem_versao_id', versaoId).limit(1)) as { obra_id: string }[];
    return ok(await supabase.from('obra').select('id').eq('proposta_versao_id', versaoId).limit(1)) as { id: string }[];
  }, [versaoId]);
  const feito = (existente.dados?.length ?? 0) > 0;
  const obraId = proposta.tipo === 'aditivo' ? proposta.obra_id : (existente.dados?.[0] as { id?: string } | undefined)?.id;
  async function converter() {
    setErro(null);
    setRodando(true);
    const r = await supabase.rpc('converter_proposta', { p_versao: versaoId });
    if (r.error) { setRodando(false); return setErro(mensagemErro(r.error)); }
    // Aditivos já aceitos deste orçamento entram junto na obra nova.
    let nAd = 0;
    if (proposta.tipo === 'proposta') {
      const ads = await supabase.from('proposta').select('versao_aprovada_id').eq('proposta_origem_id', proposta.id).eq('estado', 'aprovada');
      for (const a of (ads.data ?? []) as { versao_aprovada_id: string | null }[]) {
        if (!a.versao_aprovada_id) continue;
        const x = await supabase.rpc('converter_proposta', { p_versao: a.versao_aprovada_id });
        if (x.error) { setRodando(false); return setErro(`Obra criada, mas um aditivo não entrou: ${mensagemErro(x.error)}`); }
        nAd += 1;
      }
    }
    setRodando(false);
    // Materiais das composições de custo viram a lista de compras da obra (para conferir).
    let lista = 0;
    if (proposta.tipo !== 'aditivo') {
      const l = await supabase.rpc('gerar_lista_compras', { p_obra: r.data as string });
      if (!l.error) lista = Number(l.data) || 0;
    }
    toast(proposta.tipo === 'aditivo' ? 'Aditivo incorporado à obra.' : `Obra criada: ambientes, serviços, etapas, materiais sugeridos e previsão de recebimento${nAd ? `, com ${nAd} aditivo(s) aceito(s)` : ''}.${lista ? ` Lista de compras com ${lista} materiais em Materiais, para conferir.` : ''} Revise cada parte.`);
    navegar(`/obras/${r.data as string}${proposta.tipo === 'aditivo' ? '?aba=contrato' : ''}`);
  }
  if (existente.carregando && !existente.dados) return null;
  if (proposta.tipo === 'aditivo' && !proposta.obra_id) {
    return <p className="muted small" style={{ marginTop: 10, marginBottom: 0 }}>Este aditivo entra na obra junto com o orçamento original: quando você tocar em “Converter em obra” no orçamento, os aditivos aceitos vão juntos.</p>;
  }
  return (
    <div className="stack" style={{ marginTop: 10 }}>
      {feito ? (
        <>
          <div className="aviso ok" style={{ margin: 0 }}>
            <span>O valor aceito já está em <b>A receber</b>, com as parcelas das condições aprovadas. Gerar contrato é opcional.</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn-secundario" to="/financeiro?tipo=receber&situacao=abertas">Ver em A receber</Link>
            <Link className="btn-secundario" to={`/obras/${obraId}`}>{proposta.tipo === 'aditivo' ? 'Abrir a obra' : 'Abrir o serviço / obra'}</Link>
          </div>
        </>
      ) : (
        <>
          <button className="btn-primario" onClick={converter} disabled={rodando}>{proposta.tipo === 'aditivo' ? 'Incorporar aditivo à obra' : 'Converter em obra'}</button>
          <p className="muted small" style={{ margin: 0 }}>{proposta.tipo === 'aditivo'
            ? 'Cria os serviços, etapas e a previsão de recebimento do aditivo na obra. O contrato original fica como está.'
            : 'Normalmente isto acontece sozinho no aceite. Se não aconteceu, este botão cria a obra com os serviços, as etapas e o valor em A receber. Pode clicar de novo: não duplica.'}</p>
        </>
      )}
      <Erro mensagem={erro} />
    </div>
  );
}

type ResumoOrcamento = {
  valor_original: number | string | null; aditivos_aprovados: number | string; aditivos_em_aberto: number | string; total_consolidado: number | string;
  obra_id: string | null;
  aditivos: { id: string; codigo: string; titulo: string; estado: EstadoProposta; aprovada_em: string | null; valor: number | string; versao: number | null; incorporado: boolean }[];
};

/** Aditivos lançados direto no orçamento aceito: histórico, total consolidado e botão para lançar outro. */
function AditivosDoOrcamento({ proposta }: { proposta: Proposta }) {
  const toast = useToast();
  const [novo, setNovo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { dados, recarregar } = useConsulta(async () => ok(await supabase.rpc('resumo_orcamento', { p_proposta: proposta.id })) as ResumoOrcamento | null, [proposta.id]);

  async function incorporar(id: string) {
    const v = await supabase.from('proposta').select('versao_aprovada_id').eq('id', id).single();
    const vid = (v.data as { versao_aprovada_id: string | null } | null)?.versao_aprovada_id;
    if (!vid) return;
    const r = await supabase.rpc('converter_proposta', { p_versao: vid });
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Aditivo incorporado à obra: serviços, etapas e previsão de recebimento criados.');
    recarregar();
  }

  const ads = dados?.aditivos ?? [];
  const aprovados = doBanco(dados?.aditivos_aprovados ?? 0);
  const abertos = doBanco(dados?.aditivos_em_aberto ?? 0);
  return (
    <div className="card">
      <div className="topo" style={{ marginBottom: 10 }}>
        <h2>Aditivos deste orçamento <Ajuda>Serviço acrescentado depois do aceite vira um aditivo ligado a este orçamento, com itens, valor, motivo e impacto no prazo próprios. O cliente recebe por e-mail e aceita pelo botão, o que formaliza o aditivo. Este orçamento e o contrato não mudam: o total consolidado soma o original com os aditivos aceitos.</Ajuda></h2>
        <button className="btn-primario" onClick={() => setNovo(true)}><Icone nome="mais" /> Adicionar aditivo</button>
      </div>
      {dados && (
        <div className="numeros-compactos" style={{ marginBottom: 12 }}>
          <div className="kpi"><div className="rotulo">Orçamento original</div><div className="valor num">{formatar(doBanco(dados.valor_original ?? 0))}</div><div className="det">Versão aceita, sem mudança</div></div>
          <div className="kpi"><div className="rotulo">Aditivos aceitos</div><div className="valor num">{formatar(aprovados)}</div><div className="det">{abertos ? `Em aberto: ${formatar(abertos)}` : `${ads.filter((a) => a.estado === 'aprovada').length} aceito(s)`}</div></div>
          <div className="kpi"><div className="rotulo">Total consolidado</div><div className="valor num">{formatar(doBanco(dados.total_consolidado))}</div><div className="det">Original + aditivos aceitos</div></div>
        </div>
      )}
      {ads.length === 0 ? <p className="muted small" style={{ margin: 0 }}>Nenhum aditivo ainda. Se o cliente pedir algo a mais, toque em “Adicionar aditivo”.</p> : (
        <div className="tabela-wrap">
          <table className="tabela">
            <thead><tr><th>Aditivo</th><th>Situação</th><th className="right">Valor</th><th /></tr></thead>
            <tbody>
              {ads.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/propostas/${a.id}`}><b>{a.titulo}</b></Link><div className="muted small">{a.codigo}{a.versao ? ` · v${a.versao}` : ''}{a.aprovada_em ? ` · aceito em ${formatarData(a.aprovada_em)}` : ''}</div></td>
                  <td><span className={`selo ${ESTADO_PROPOSTA[a.estado].classe}`}>{ESTADO_PROPOSTA[a.estado].rotulo}</span>{a.incorporado && <span className="selo ok" style={{ marginLeft: 6 }}>Na obra</span>}</td>
                  <td className="right num">{formatar(doBanco(a.valor))}</td>
                  <td className="right">
                    {a.estado === 'aprovada' && !a.incorporado && dados?.obra_id
                      ? <button className="btn-secundario" onClick={() => incorporar(a.id)}>Incorporar à obra</button>
                      : <Link className="btn-link" to={`/propostas/${a.id}`}>Abrir</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dados && !dados.obra_id && ads.some((a) => a.estado === 'aprovada') && <p className="muted small" style={{ marginBottom: 0 }}>Os aditivos aceitos entram na obra junto com o orçamento quando você tocar em “Converter em obra”.</p>}
      <Erro mensagem={erro} />
      {novo && <NovoAditivo origemId={proposta.id} codigoOrigem={proposta.codigo} aoFechar={() => setNovo(false)} />}
    </div>
  );
}

// Página só com a apresentação: gera o PDF deitado (16:9) e baixa; imprimir fica como alternativa.
export function PropostaImprimir() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [estado, setEstado] = useState<string>('Preparando o PDF…');
  const { dados, erro, carregando } = useConsulta(async () => {
    const [p, v, emp] = await Promise.all([
      supabase.from('proposta').select('*, pessoa:pessoa(nome)').eq('id', id!).single(),
      supabase.from('proposta_versao').select('*').eq('id', params.get('v')!).single(),
      supabase.rpc('empresa_publica'),
    ]);
    return { p: ok(p) as Proposta, v: ok(v) as PropostaVersao, empresa: ok(emp) as EmpresaPublica | null };
  }, [id, params]);
  const doc: DadosDocumento | null = dados ? {
    codigo: dados.p.codigo, tipo: dados.p.tipo, titulo: dados.p.titulo, versao: dados.v.numero, cliente: dados.p.pessoa?.nome ?? '', emitida_em: dados.v.emitida_em,
    validade: dados.v.validade, hash: dados.v.hash, conteudo: normalizar(dados.v.conteudo as Partial<Conteudo>), empresa: dados.empresa, rascunho: !dados.v.emitida,
  } : null;
  const baixar = useCallback(async (d: DadosDocumento) => {
    setEstado('Preparando o PDF…');
    try {
      const blob = await gerarPdfProposta(d, { aoProgredir: (f, t) => setEstado(`Preparando o PDF… página ${f} de ${t}`) });
      baixarArquivo(blob, nomeDoPdf(d));
      setEstado('PDF salvo. Confira a pasta de downloads.');
    } catch {
      setEstado('Não consegui gerar o PDF aqui. Use Imprimir e escolha “Salvar como PDF”.');
    }
  }, []);
  const iniciado = useRef(false);
  useEffect(() => {
    if (!doc || iniciado.current) return;
    iniciado.current = true;
    document.title = tituloDaProposta(doc);
    baixar(doc);
  }, [doc, baixar]);
  if (carregando) return <Carregando />;
  if (erro || !dados || !doc) return <Erro mensagem={erro ?? 'Não encontrado.'} />;
  return (
    <div className="pagina-impressao">
      <div className="nao-imprimir aviso info" style={{ margin: 16 }}>
        <span>{estado}</span>
        <span className="spacer" />
        <button className="btn-secundario" onClick={() => baixar(doc)}><Icone nome="baixar" /> Baixar de novo</button>
        <button className="btn-link" onClick={() => window.print()}>Imprimir</button>
      </div>
      <PropostaDocumento d={doc} />
    </div>
  );
}

/** Cor da apresentação: qualquer paleta de Aparência. Capa, destaques e gráficos acompanham. */
function CorProposta({ cor, aoMudar }: { cor?: string; aoMudar: (cor: string | undefined) => void }) {
  const atual = (cor ?? COR_MARCA).toLowerCase();
  const nome = PALETAS.find((p) => p.cor === atual)?.nome ?? 'Personalizada';
  return (
    <div className="cor-proposta card">
      <div className="cor-proposta-topo">
        <Icone nome="paleta" />
        <b>Cor desta proposta</b>
        <span className="muted small">{nome} · capa, destaques e gráficos mudam juntos</span>
      </div>
      <div className="cor-proposta-lista" role="radiogroup" aria-label="Cor desta proposta">
        {PALETAS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={atual === p.cor}
            aria-label={p.nome}
            title={p.nome}
            className={`cor-bolinha${atual === p.cor ? ' marcada' : ''}`}
            style={{ background: `linear-gradient(90deg, ${p.cor} 0 50%, ${p.series[1]} 50% 75%, ${p.series[2]} 75%)` }}
            onClick={() => aoMudar(p.cor === COR_MARCA ? undefined : p.cor)}
          />
        ))}
      </div>
    </div>
  );
}

/** Confere os elementos que mais convencem o cliente e mostra o que falta, com a dica de cada um. */
function ForcaProposta({ c }: { c: Conteudo }) {
  const { nota, itens } = useMemo(() => forcaDaProposta(c), [c]);
  const faltam = itens.filter((i) => !i.ok);
  return (
    <details className="forca-proposta card">
      <summary>
        <span className={`forca-nota${nota >= 8 ? ' alta' : nota >= 5 ? ' media' : ''}`}><b>{nota}</b>/10</span>
        <span><b>Força da proposta</b><span className="muted small"> · {faltam.length ? `${faltam.length} ${faltam.length === 1 ? 'ponto' : 'pontos'} para convencer ainda mais` : 'todos os gatilhos de decisão presentes'}</span></span>
        <Icone nome="chevron" />
      </summary>
      <ul>
        {itens.map((i) => (
          <li key={i.titulo} className={i.ok ? 'ok' : ''}>
            <span className="forca-marca" aria-hidden="true">{i.ok ? '✓' : '○'}</span>
            <span><b>{i.titulo}</b>{!i.ok && <span className="muted small"> {i.dica}</span>}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
