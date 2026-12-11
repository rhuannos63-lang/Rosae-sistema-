// Fechado × recebido de cada contrato e o registro do que de fato entrou.
// O aceite da proposta só cria a previsão; recebido é sempre um movimento real, com valor e data livres.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, mensagemErro } from '../lib/supabase';
import { useConsulta, ok, novaChave } from '../lib/consulta';
import { Ajuda, CampoValor, Erro, Modal, useToast } from './ui';
import { Icone } from './Icone';
import { arredondarValores, dividirEmParcelas, doBanco, temCentavos, formatar, paraBanco, type Centavos } from '../core/dinheiro';
import { formatarData, hoje, somarDias, somarMeses } from '../core/datas';
import type { ContaBancaria, VMovimento } from '../lib/tipos';
import { agruparRecebimentos, faltaReceber, percentualRecebido } from '../core/recebimentos';

export type Contrato = {
  proposta_id: string | null; codigo: string; titulo: string; cliente: string | null;
  obra_id: string | null; obra_codigo: string | null; obra_nome: string | null;
  data_fechamento: string | null; valor_orcamento: number | string; aditivos: number | string; fechado: number | string;
  recebido: number | string; falta_receber: number | string; previsto_aberto: number | string; previsto_vencido: number | string;
  ultimo_recebimento: string | null; ajustado?: boolean;
};

export async function carregarContratos(): Promise<Contrato[]> {
  return (ok(await supabase.rpc('contratos_recebimentos')) as Contrato[] | null) ?? [];
}

/** Janela "Registrar recebimento": valor e data livres, abate da previsão sozinho. */
export function RegistrarRecebimento({ contrato, aoFechar, aoSalvar }: { contrato: Contrato; aoFechar: () => void; aoSalvar: (obraId: string) => void }) {
  const toast = useToast();
  const contas = useConsulta(async () => ok(await supabase.from('conta_bancaria').select('*').eq('ativa', true).order('ordem')) as ContaBancaria[], []);
  const falta = faltaReceber(contrato);
  const vencido = doBanco(contrato.previsto_vencido);
  const [valor, setValor] = useState<Centavos | null>(null);
  const [data, setData] = useState(hoje());
  const [conta, setConta] = useState('');
  const [forma, setForma] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // Uma chave por abertura: clique duplo ou nova tentativa não duplicam.
  const [chave] = useState(novaChave);
  const contaEscolhida = conta || contas.dados?.[0]?.id || '';
  const passa = valor !== null && valor > 0 && valor > doBanco(contrato.previsto_aberto);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!valor || valor <= 0) return setErro('Informe quanto entrou.');
    if (data > hoje()) return setErro('A data não pode ser no futuro. Registre quando o dinheiro de fato entrar.');
    setSalvando(true);
    const r = await supabase.rpc('registrar_recebimento_contrato', {
      p_proposta: contrato.proposta_id, p_obra: contrato.obra_id, p_conta: contaEscolhida || null,
      p_valor: paraBanco(valor), p_data: data, p_descricao: forma.trim() || null, p_chave: chave,
    });
    setSalvando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    const d = r.data as { obra_id: string; obra_criada?: boolean; repetido?: boolean };
    toast(d.repetido ? 'Esse recebimento já estava registrado. Nada foi duplicado.'
      : d.obra_criada ? `Recebimento de ${formatar(valor)} registrado. O orçamento virou obra para guardar o caixa.` : `Recebimento de ${formatar(valor)} registrado.`);
    aoSalvar(d.obra_id);
  }

  return (
    <Modal titulo="Registrar recebimento" aoFechar={aoFechar}
      rodape={<><button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" form="form-rec" disabled={salvando}>{salvando ? 'Registrando…' : 'Confirmar recebimento'}</button></>}>
      <form id="form-rec" className="stack" onSubmit={salvar}>
        <div className="aviso info"><span><b>{contrato.titulo}</b>{contrato.cliente ? ` · ${contrato.cliente}` : ''}<br />Fechado {formatar(doBanco(contrato.fechado))} · já recebido {formatar(doBanco(contrato.recebido))} · falta {formatar(falta)}</span></div>
        <label className="campo">Quanto entrou<CampoValor valor={valor} aoMudar={setValor} obrigatorio autoFocus /></label>
        {falta > 0 && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: -6 }}>
            {vencido > 0 && vencido < falta && <button type="button" className={`chip-link${valor === vencido ? ' ativo' : ''}`} onClick={() => setValor(vencido)}>Parcela vencida ({formatar(vencido)})</button>}
            <button type="button" className={`chip-link${valor === falta ? ' ativo' : ''}`} onClick={() => setValor(falta)}>Tudo o que falta ({formatar(falta)})</button>
            {falta >= 200 && <button type="button" className={`chip-link${valor === Math.round(falta / 2) ? ' ativo' : ''}`} onClick={() => setValor(Math.round(falta / 2))}>Metade ({formatar(Math.round(falta / 2))})</button>}
          </div>
        )}
        <div className="campo">
          Quando entrou
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className={`chip-link${data === hoje() ? ' ativo' : ''}`} onClick={() => setData(hoje())}>Hoje</button>
            <button type="button" className={`chip-link${data === somarDias(hoje(), -1) ? ' ativo' : ''}`} onClick={() => setData(somarDias(hoje(), -1))}>Ontem</button>
            <input type="date" aria-label="Outra data" value={data} max={hoje()} onChange={(e) => setData(e.target.value || hoje())} required style={{ maxWidth: 170 }} />
          </div>
        </div>
        {(contas.dados?.length ?? 0) > 1 && <label className="campo">
          Entrou em qual conta?
          <select value={contaEscolhida} onChange={(e) => setConta(e.target.value)}>
            {(contas.dados ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}{c.instituicao ? ` (${c.instituicao})` : ''}</option>)}
          </select>
        </label>}
        <label className="campo">Forma / observação<input value={forma} onChange={(e) => setForma(e.target.value)} placeholder="PIX, transferência, dinheiro, entrada combinada…" /></label>
        <p className="muted small" style={{ margin: 0 }}>
          Vale o que foi combinado com o cliente, mesmo que seja diferente das parcelas da proposta. O valor abate da previsão em aberto, da mais antiga para a mais nova.
          {passa && <> <b>Passa do que estava previsto:</b> a diferença entra como recebimento extra deste contrato.</>}
          {!contrato.obra_id && <> Como o orçamento ainda não virou obra, ele vira agora, para o caixa ficar guardado nela.</>}
        </p>
        <Erro mensagem={erro} />
      </form>
    </Modal>
  );
}

/** Três números lado a lado e a barra do quanto já entrou. */
export function NumerosContrato({ c, compacto }: { c: Contrato; compacto?: boolean }) {
  const pct = percentualRecebido(c);
  const vencido = doBanco(c.previsto_vencido);
  return (
    <>
      <div className={compacto ? 'numeros-compactos' : 'grid grid-3'}>
        <div className="kpi"><div className="rotulo">Fechado no orçamento</div><div className="valor num">{formatar(doBanco(c.fechado))}</div>
          <div className="det">{doBanco(c.aditivos) ? `Orçamento ${formatar(doBanco(c.valor_orcamento))} + aditivos ${formatar(doBanco(c.aditivos))}` : c.data_fechamento ? `Aceito em ${formatarData(c.data_fechamento)}` : 'Valor contratado'}</div></div>
        <div className="kpi"><div className="rotulo">Recebido de fato</div><div className="valor num">{formatar(doBanco(c.recebido))}</div>
          <div className="det">{c.ultimo_recebimento ? `Último em ${formatarData(c.ultimo_recebimento)}` : 'Nada registrado ainda'}</div></div>
        <div className="kpi"><div className="rotulo">Falta receber</div><div className="valor num">{formatar(faltaReceber(c))}</div>
          <div className="det">{vencido > 0 ? `${formatar(vencido)} previsto já venceu` : `${pct}% recebido`}</div></div>
      </div>
      <div className="barra-meta" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Quanto do fechado já entrou"><div style={{ width: `${Math.min(pct, 100)}%` }} /></div>
    </>
  );
}

/**
 * Quadro "Fechado × recebido" de um contrato (orçamento aceito ou obra), com o botão para registrar
 * o que entrou e a lista dos recebimentos (com desfazer).
 */
export function QuadroRecebido({ propostaId, obraId, aoMudar, compacto }: { propostaId?: string | null; obraId?: string | null; aoMudar?: () => void; compacto?: boolean }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [ajustar, setAjustar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { dados, recarregar } = useConsulta(async () => {
    const lista = await carregarContratos();
    const c = lista.find((x) => (propostaId && x.proposta_id === propostaId) || (!propostaId && obraId && x.obra_id === obraId)) ?? null;
    const movs = c?.obra_id
      ? ok(await supabase.from('v_movimento').select('*').eq('obra_id', c.obra_id).not('parcela_id', 'is', null).eq('natureza', 'entrada')
          .in('categoria_natureza', ['receita_servico', 'reembolso_cliente']).order('data', { ascending: false }).order('criado_em', { ascending: false })) as VMovimento[]
      : [];
    return { c, movs };
  }, [propostaId, obraId]);
  const grupos = useMemo(() => agruparRecebimentos(dados?.movs ?? []), [dados?.movs]);
  if (!dados?.c) return null;
  const c = dados.c;

  async function desfazer(ids: string[], total: Centavos) {
    const motivo = window.prompt(`Desfazer o recebimento de ${formatar(total)}? Diga o motivo (fica no histórico):`, 'Lançado errado');
    if (!motivo?.trim()) return;
    setErro(null);
    for (const id of ids) {
      const r = await supabase.rpc('estornar_movimento', { p_movimento: id, p_data: hoje(), p_motivo: motivo.trim() });
      if (r.error) return setErro(mensagemErro(r.error));
    }
    toast('Recebimento desfeito. O original fica no histórico com o estorno.');
    recarregar(); aoMudar?.();
  }

  return (
    <div className="card">
      <div className="topo" style={{ marginBottom: 10 }}>
        <h2>Fechado × recebido <Ajuda>Fechado é o valor do orçamento aceito mais os aditivos aceitos. Recebido é só o dinheiro que você registrou como entrado: o aceite da proposta não conta como recebido. A previsão das parcelas da proposta serve de lembrete e é abatida a cada recebimento.</Ajuda></h2>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn-secundario" onClick={() => setAjustar(true)} title="Mudou o valor, já recebeu por fora ou mudou as parcelas"><Icone nome="editar" /> Ajustar negociação</button>
          <button className="btn-primario" onClick={() => setAberto(true)}><Icone nome="mais" /> Registrar recebimento</button>
        </div>
      </div>
      {ajustar && <AjustarRecebiveis contrato={c} aoFechar={() => setAjustar(false)} aoSalvar={() => { setAjustar(false); recarregar(); aoMudar?.(); }} />}
      <NumerosContrato c={c} compacto={compacto} />
      {grupos.length > 0 && (
        <div className="tabela-wrap" style={{ marginTop: 14 }}>
          <table className="tabela">
            <thead><tr><th>Data</th><th>Forma</th>{!compacto && <th>Conta</th>}<th className="right">Valor</th><th /></tr></thead>
            <tbody>
              {grupos.map((g) => (
                <tr key={g.chave} className={g.estornado ? 'muted' : ''}>
                  <td>{formatarData(g.data)}</td>
                  <td>{g.descricao || '—'}{g.estornado && <span className="selo neutro" style={{ marginLeft: 6 }}>Desfeito</span>}</td>
                  {!compacto && <td>{g.conta}</td>}
                  <td className="right num">{formatar(g.valor)}</td>
                  <td className="right">{!g.estornado && <button className="btn-link" title="Desfazer" aria-label="Desfazer este recebimento" onClick={() => desfazer(g.ids, g.valor)}>{compacto ? <Icone nome="desfazer" /> : 'Desfazer'}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {grupos.length === 0 && <p className="muted small" style={{ marginBottom: 0, marginTop: 12 }}>Quando o cliente pagar, toque em “Registrar recebimento” e coloque o valor e a data que de fato entraram.</p>}
      <p className="small" style={{ marginBottom: 0, marginTop: 10 }}><Link to="/recebimentos">Ver todos os contratos <Icone nome="seta" /></Link></p>
      <Erro mensagem={erro} />
      {aberto && <RegistrarRecebimento contrato={c} aoFechar={() => setAberto(false)} aoSalvar={() => { setAberto(false); recarregar(); aoMudar?.(); }} />}
    </div>
  );
}

/**
 * "Registrar recebimento" em qualquer lugar: com a obra (ou o orçamento) já sabida, abre direto;
 * sem, pergunta de qual contrato foi, com os que têm saldo primeiro.
 */
export function BotaoRecebimento({ obraId, propostaId, aoMudar, rotulo = 'Registrar recebimento', classe = 'btn-primario' }: {
  obraId?: string | null; propostaId?: string | null; aoMudar?: (obraId: string) => void; rotulo?: string; classe?: string;
}) {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [escolhido, setEscolhido] = useState<Contrato | null>(null);
  const [lista, setLista] = useState<Contrato[] | null>(null);
  const [busca, setBusca] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function abrir() {
    setErro(null);
    const todos = await carregarContratos().catch((e) => { setErro(mensagemErro(e)); return null; });
    if (!todos) return;
    const direto = todos.find((c) => (propostaId && c.proposta_id === propostaId) || (!propostaId && obraId && c.obra_id === obraId));
    if (obraId || propostaId) {
      if (!direto) return toast('Esta obra ainda não tem valor fechado. Lance o valor do contrato no Financeiro da obra.');
      setEscolhido(direto);
    } else {
      setLista([...todos].sort((a, b) => Number(faltaReceber(b) > 0) - Number(faltaReceber(a) > 0) || (b.data_fechamento ?? '').localeCompare(a.data_fechamento ?? '')));
      setAberto(true);
    }
  }
  const b = busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtrados = (lista ?? []).filter((c) => !b || [c.titulo, c.codigo, c.cliente, c.obra_nome].some((x) => x?.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(b)));

  return (
    <>
      <button type="button" className={classe} onClick={abrir}><Icone nome="mais" /> {rotulo}</button>
      <Erro mensagem={erro} />
      {aberto && !escolhido && (
        <Modal titulo="De quem você recebeu?" aoFechar={() => setAberto(false)}>
          <div className="stack">
            <input type="search" placeholder="Buscar cliente ou obra" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
            {filtrados.length === 0 ? <p className="muted">Nenhum contrato encontrado. Quando o cliente aceita um orçamento, ele aparece aqui.</p> : (
              <ul className="lista-escolha">
                {filtrados.slice(0, 40).map((c) => (
                  <li key={c.proposta_id ?? c.obra_id}>
                    <button type="button" onClick={() => setEscolhido(c)}>
                      <span><b>{c.cliente ?? c.titulo}</b><span className="muted small"> · {c.obra_nome ?? c.titulo}</span></span>
                      <span className="small num">{faltaReceber(c) > 0 ? <>falta <b>{formatar(faltaReceber(c))}</b></> : <span className="muted">quitado</span>}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Modal>
      )}
      {escolhido && (
        <RegistrarRecebimento contrato={escolhido} aoFechar={() => { setEscolhido(null); setAberto(false); }}
          aoSalvar={(id) => { setEscolhido(null); setAberto(false); aoMudar?.(id); }} />
      )}
    </>
  );
}

type Situacao = { recebido: number | string; abertas: { id: string; valor: number | string; vencimento: string; descricao: string }[]; ajustes: { em: string; motivo: string | null; antes: number; depois: number }[] };
type LinhaParcela = { valor: Centavos | null; vencimento: string };
const INTERVALOS: [string, string][] = [['mensal', 'Todo mês'], ['15', 'A cada 15 dias'], ['7', 'Toda semana']];

function gerarParcelas(falta: Centavos, n: number, primeira: string, intervalo: string): LinhaParcela[] {
  if (falta <= 0 || n < 1) return [];
  const valores = dividirEmParcelas(falta, Math.min(120, n));
  return valores.map((v, i) => ({ valor: v, vencimento: intervalo === 'mensal' ? somarMeses(primeira, i) : somarDias(primeira, i * Number(intervalo)) }));
}

/**
 * "Ajustar negociação": quando o combinado mudou (valor diferente, já recebeu parte por fora, outro
 * número de parcelas ou outras datas), refaz a previsão num passo. O que já foi recebido nunca muda
 * e a previsão anterior fica guardada no histórico.
 */
export function AjustarRecebiveis({ contrato, aoFechar, aoSalvar }: { contrato: Contrato; aoFechar: () => void; aoSalvar: () => void }) {
  const toast = useToast();
  const obraId = contrato.obra_id;
  const sit = useConsulta(async () => (obraId ? (ok(await supabase.rpc('recebiveis_da_obra', { p_obra: obraId })) as Situacao) : null), [obraId]);
  const contas = useConsulta(async () => ok(await supabase.from('conta_bancaria').select('*').eq('ativa', true).order('ordem')) as ContaBancaria[], []);
  const recebidoAtual = doBanco(contrato.recebido);
  const [total, setTotal] = useState<Centavos | null>(doBanco(contrato.fechado));
  const [jaRecebi, setJaRecebi] = useState<Centavos | null>(recebidoAtual);
  const [dataRec, setDataRec] = useState(hoje());
  const [conta, setConta] = useState('');
  const [n, setN] = useState(1);
  const [primeira, setPrimeira] = useState(somarDias(hoje(), 7));
  const [intervalo, setIntervalo] = useState('mensal');
  const [linhas, setLinhas] = useState<LinhaParcela[] | null>(null);
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [chave] = useState(novaChave);

  const falta = Math.max(0, (total ?? 0) - (jaRecebi ?? 0));
  // Ao abrir: as parcelas em aberto de hoje, para editar a partir delas.
  const abertas = sit.dados?.abertas ?? null;
  if (linhas === null && abertas) {
    setLinhas(abertas.map((a) => ({ valor: doBanco(a.valor), vencimento: a.vencimento })));
    setN(Math.max(1, abertas.length));
    if (abertas[0]) setPrimeira(abertas[0].vencimento);
  }
  const lista = linhas ?? [];
  const soma = lista.reduce((s, l) => s + (l.valor ?? 0), 0);
  const fecha = soma === falta;
  const refazer = (nn = n, pri = primeira, iv = intervalo) => setLinhas(gerarParcelas(falta, nn, pri, iv));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!obraId) return setErro('Registre um primeiro recebimento (ou converta o orçamento em obra) para ajustar a previsão.');
    if ((jaRecebi ?? 0) < recebidoAtual) return setErro(`Já há ${formatar(recebidoAtual)} registrado. Para diminuir, use "Desfazer" no recebimento lançado errado.`);
    if (!fecha) return setErro(`As parcelas somam ${formatar(soma)}, mas faltam ${formatar(falta)}. Toque em "Dividir igual" ou corrija os valores.`);
    if (lista.some((l) => !l.valor || l.valor <= 0 || !l.vencimento)) return setErro('Cada parcela precisa de valor e data.');
    if ((jaRecebi ?? 0) > recebidoAtual && dataRec > hoje()) return setErro('A data do que já recebeu não pode ser no futuro.');
    setSalvando(true);
    const r = await supabase.rpc('ajustar_recebiveis_obra', {
      p_obra: obraId,
      p: {
        total: paraBanco(total ?? 0), ja_recebido: paraBanco(jaRecebi ?? 0), data_recebido: dataRec, conta_id: conta || contas.dados?.[0]?.id || null,
        parcelas: lista.map((l) => ({ valor: paraBanco(l.valor ?? 0), vencimento: l.vencimento })), motivo: motivo.trim() || null, chave,
      },
    });
    setSalvando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    toast(`Negociação ajustada: ${formatar(total ?? 0)} no total, ${lista.length} parcela(s) a receber. A previsão anterior ficou guardada.`);
    aoSalvar();
  }

  return (
    <Modal titulo="Ajustar negociação" largo aoFechar={aoFechar}
      rodape={<><button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" form="form-ajuste" disabled={salvando || !obraId}>{salvando ? 'Salvando…' : 'Salvar ajuste'}</button></>}>
      <form id="form-ajuste" className="stack" onSubmit={salvar}>
        <div className="aviso info"><span><b>{contrato.titulo}</b>{contrato.cliente ? ` · ${contrato.cliente}` : ''}<br />Hoje: fechado {formatar(doBanco(contrato.fechado))} · recebido {formatar(recebidoAtual)} · falta {formatar(faltaReceber(contrato))}</span></div>
        {!obraId && <div className="aviso"><Icone nome="alerta" /><span>Este orçamento ainda não virou obra. Registre o primeiro recebimento e depois ajuste aqui.</span></div>}
        <div className="grid grid-2">
          <label className="campo">Valor total combinado<CampoValor valor={total} aoMudar={(v) => { setTotal(v); }} obrigatorio /></label>
          <label className="campo">Já recebi no total<CampoValor valor={jaRecebi} aoMudar={setJaRecebi} obrigatorio /></label>
        </div>
        {(jaRecebi ?? 0) > recebidoAtual && (
          <div className="grid grid-2">
            <label className="campo">Quando recebeu os {formatar((jaRecebi ?? 0) - recebidoAtual)} que faltam registrar<input type="date" value={dataRec} max={hoje()} onChange={(e) => setDataRec(e.target.value || hoje())} /></label>
            {(contas.dados?.length ?? 0) > 1 ? (
              <label className="campo">Em qual conta<select value={conta || contas.dados?.[0]?.id || ''} onChange={(e) => setConta(e.target.value)}>
                {(contas.dados ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select></label>
            ) : <span />}
          </div>
        )}
        <div className="ajuste-falta"><span>Falta receber</span><b className="num">{formatar(falta)}</b></div>
        <div className="campo">
          Em quantas vezes
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {[1, 2, 3, 4, 5, 6, 10, 12].map((x) => <button key={x} type="button" className={`chip-link${n === x ? ' ativo' : ''}`} onClick={() => { setN(x); refazer(x); }}>{x === 1 ? 'À vista' : `${x}x`}</button>)}
            <input type="number" min={1} max={120} value={n} aria-label="Outro número de parcelas" style={{ width: 70 }} onChange={(e) => { const x = Math.max(1, Math.min(120, Number(e.target.value) || 1)); setN(x); refazer(x); }} />
          </div>
        </div>
        <div className="grid grid-2">
          <label className="campo">Primeira parcela em<input type="date" value={primeira} onChange={(e) => { const d = e.target.value || hoje(); setPrimeira(d); refazer(n, d); }} /></label>
          <label className="campo">Intervalo<select value={intervalo} onChange={(e) => { setIntervalo(e.target.value); refazer(n, primeira, e.target.value); }}>
            {INTERVALOS.map(([k, r]) => <option key={k} value={k}>{r}</option>)}
          </select></label>
        </div>
        {lista.length > 0 && (
          <div className="ajuste-parcelas">
            {lista.map((l, i) => (
              <div key={i} className="ajuste-parcela">
                <span className="muted small num">{i + 1}ª</span>
                <CampoValor valor={l.valor} aoMudar={(v) => setLinhas(lista.map((x, j) => (j === i ? { ...x, valor: v } : x)))} />
                <input type="date" value={l.vencimento} onChange={(e) => setLinhas(lista.map((x, j) => (j === i ? { ...x, vencimento: e.target.value } : x)))} />
                <button type="button" className="btn-link" aria-label="Tirar esta parcela" onClick={() => setLinhas(lista.filter((_, j) => j !== i))}><Icone nome="fechar" /></button>
              </div>
            ))}
          </div>
        )}
        <div className="row" style={{ gap: 8 }}>
          <span className={`selo ${fecha ? 'ok' : 'alerta'}`}>{fecha ? 'Parcelas fecham o que falta' : `Parcelas somam ${formatar(soma)} de ${formatar(falta)}`}</span>
          <span className="spacer" />
          {!fecha && <button type="button" className="btn-link" onClick={() => refazer()}>Dividir igual</button>}
          {fecha && lista.filter((l) => l.valor && temCentavos(l.valor)).length > 1 && (
            <button type="button" className="btn-link" title="Deixa cada parcela em reais inteiros; a diferença vai para a última"
              onClick={() => { const v = arredondarValores(lista.map((l) => l.valor ?? 0)); setLinhas(lista.map((l, j) => ({ ...l, valor: v[j] }))); if (!motivo) setMotivo('Parcelas arredondadas (sem centavos quebrados)'); }}>
              Arredondar centavos
            </button>
          )}
          <button type="button" className="btn-link" onClick={() => setLinhas([...lista, { valor: Math.max(0, falta - soma) || null, vencimento: lista.length ? somarMeses(lista[lista.length - 1].vencimento, 1) : primeira }])}><Icone nome="mais" /> Parcela</button>
        </div>
        <label className="campo">O que mudou (opcional)<input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: desconto combinado, pagou parte em dinheiro, mudou para 3x…" /></label>
        {(sit.dados?.ajustes.length ?? 0) > 0 && (
          <p className="muted small" style={{ margin: 0 }}>Ajustes anteriores: {sit.dados!.ajustes.slice(0, 3).map((a) => `${formatarData(a.em.slice(0, 10))} (${formatar(doBanco(a.antes))} → ${formatar(doBanco(a.depois))})`).join(' · ')}</p>
        )}
        <p className="muted small" style={{ margin: 0 }}>O que já foi recebido não muda. A previsão anterior fica guardada no histórico da obra.</p>
        <Erro mensagem={erro} />
      </form>
    </Modal>
  );
}
