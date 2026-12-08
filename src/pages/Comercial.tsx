import { useMemo, useState } from 'react';
import { textoLimpo } from '../core/textoArquivo';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase, supabaseUrl, supabaseChave, mensagemErro } from '../lib/supabase';
import { useConsulta, ok, todas } from '../lib/consulta';
import { Topo } from '../components/Layout';
import { Ajuda, CampoValor, Carregando, Dinheiro, Erro, Modal, Vazio, useToast } from '../components/ui';
import { Icone } from '../components/Icone';
import { BotaoExcluir } from '../components/Excluir';
import { useAuth } from '../auth/AuthProvider';
import { doBanco, formatar, paraBanco, type Centavos } from '../core/dinheiro';
import { FASES, FASES_ATIVAS, NOME_FASE, ordenar, resumir, type FaseFunil, type Negocio } from '../core/funil';
import { carregarFunil, converterEmObra } from '../lib/funil';
import { MenuAcoes } from '../components/MenuAcoes';
import { formatarData, formatarDataHora, hoje } from '../core/datas';
import {
  ORIGEM, TIPOS_SERVICO, TIPO_INTERACAO,
  type EstadoFunil, type Interacao, type Oportunidade, type Origem, type Pessoa, type Proposta,
} from '../lib/tipos';
import { PessoaForm } from './Pessoas';
import { SITUACAO_PROPOSTA, situacaoDa, valorDe } from '../core/situacaoProposta';

const SELECT_OP = '*, pessoa:pessoa(nome, telefone, email)';

function diasDesde(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

export function linkWhatsApp(telefone: string | null | undefined, texto?: string): string | null {
  let d = (telefone ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  if (!d.startsWith('55')) d = `55${d}`;
  return `https://wa.me/${d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}

function ProximaAcao({ o }: { o: Oportunidade }) {
  if (!o.proxima_acao && !o.proxima_acao_data) return <span className="muted small">Sem próxima ação</span>;
  const atrasada = o.proxima_acao_data && o.proxima_acao_data < hoje();
  return (
    <span className="small" style={{ color: atrasada ? 'var(--desfavoravel)' : undefined }}>
      {atrasada && <b>Atrasada · </b>}
      {o.proxima_acao}{o.proxima_acao_data ? ` · ${formatarData(o.proxima_acao_data)}` : ''}
    </span>
  );
}

export function Comercial() {
  const navegar = useNavigate();
  const toast = useToast();
  const [ver, setVer] = useState<'ativos' | 'entregue' | 'perdido'>('ativos');
  const [fase, setFase] = useState<FaseFunil | null>(null);
  const [soAcao, setSoAcao] = useState(false);
  const [busca, setBusca] = useState('');
  const [nova, setNova] = useState(false);
  const [site, setSite] = useState(false);
  const [rodando, setRodando] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const largo = typeof window !== 'undefined' && window.innerWidth > 860;
  const { dados, erro, carregando, recarregar } = useConsulta(() => carregarFunil(), []);
  const [excluir, setExcluir] = useState<Negocio | null>(null);
  const { ehAdmin } = useAuth();
  const estadosOp = useConsulta(async () => ok(await supabase.from('estado_funil').select('*').eq('ativo', true).order('ordem')) as EstadoFunil[], []);

  const negocios = dados?.negocios ?? [];
  const resumo = useMemo(() => resumir(negocios, hoje()), [negocios]);
  const b = busca.trim().toLowerCase();
  const filtrados = negocios.filter((n) => {
    if (ver === 'ativos' ? !FASES_ATIVAS.includes(n.fase) : n.fase !== ver) return false;
    if (fase && n.fase !== fase) return false;
    if (soAcao && !(n.atrasado || n.alertas.some((a) => a.texto.startsWith('Parado')))) return false;
    return !b || [n.cliente, n.titulo, n.codigo, n.servico, n.telefone].some((v) => v?.toLowerCase().includes(b));
  });
  const colunas = ver === 'ativos' ? FASES.filter((f) => FASES_ATIVAS.includes(f.id) && (!fase || f.id === fase)) : [];

  async function fazer(n: Negocio) {
    const p = n.passo;
    if (!p) return navegar(n.abrir);
    setErroAcao(null);
    if (p.acao === 'whatsapp') {
      const wa = linkWhatsApp(n.telefone, `Olá, ${n.cliente.split(' ')[0]}! Aqui é o Rhuann, da ROSAE Engenharia. Conseguiu ver a proposta? Fico à disposição para qualquer ajuste.`);
      if (wa) {
        window.open(wa, '_blank', 'noreferrer');
        if (n.oportunidadeId) await supabase.from('interacao').insert({ oportunidade_id: n.oportunidadeId, tipo: 'whatsapp', texto: 'Cobrou retorno da proposta pelo WhatsApp.' });
        return;
      }
      return navegar(p.para);
    }
    if (p.acao === 'converter' && n.propostaId && n.versaoAprovadaId) {
      setRodando(n.chave);
      try {
        const obra = await converterEmObra(n.propostaId, n.versaoAprovadaId);
        toast('Obra criada com serviços, etapas e recebimentos. Agora é só gerar o contrato.');
        navegar(`/obras/${obra}?aba=contrato`);
      } catch (e) { setErroAcao(mensagemErro(e)); } finally { setRodando(null); }
      return;
    }
    navegar(p.para);
  }

  const cartao = (n: Negocio) => (
    <div key={n.chave} className={`negocio${n.atrasado ? ' atrasado' : ''}`}>
      <button className="negocio-abrir" onClick={() => navegar(n.abrir)} title="Abrir o negócio">
        <span className="negocio-topo"><b>{n.cliente}</b>{n.valor > 0 && <Dinheiro valor={n.valor} />}</span>
        <span className="small">{n.titulo}</span>
        {(n.alertas.length > 0 || n.aditivos > 0) && (
          <span className="negocio-alertas">
            {n.alertas.map((a) => <span key={a.texto} className={`selo ${a.nivel === 'bom' ? 'ok' : 'alerta'}`}>{a.texto}</span>)}
            {n.aditivos > 0 && <span className="selo neutro">+{n.aditivos} aditivo(s)</span>}
          </span>
        )}
        <span className="muted small">{ver === 'ativos' ? `${n.dias === 0 ? 'hoje' : `há ${n.dias} d`} nesta fase` : NOME_FASE[n.fase]}{n.servico ? ` · ${n.servico}` : ''}</span>
      </button>
      <div className="negocio-acoes">
        {n.passo && ver === 'ativos' && (
          <button className="negocio-passo" disabled={rodando === n.chave} onClick={() => fazer(n)}>
            {rodando === n.chave ? 'Criando a obra…' : n.passo.rotulo} <Icone nome="seta" />
          </button>
        )}
        {ehAdmin && <button className="negocio-excluir" title="Excluir (lançado errado)" aria-label={`Excluir ${n.cliente}`} onClick={() => setExcluir(n)}><Icone nome="lixeira" /></button>}
      </div>
    </div>
  );

  return (
    <>
      <Topo titulo="Funil" sub="Cada negócio na fase em que está, com o próximo passo.">
        <MenuAcoes>
          <button role="menuitem" onClick={() => setSite(true)}><Icone nome="link" /> Formulário do site</button>
        </MenuAcoes>
        <button className="btn-secundario" onClick={() => setNova(true)}><Icone nome="pessoas" /> Novo cliente</button>
        <Link className="btn-primario" to="/orcamento"><Icone nome="varinha" /> Novo orçamento</Link>
      </Topo>
      <div className="grid grid-kpi" style={{ marginBottom: 14 }}>
        <div className="kpi"><div className="rotulo">Em negociação</div><div className="valor"><Dinheiro valor={resumo.emAberto} /></div><div className="det">{resumo.porFase.contato.qtd + resumo.porFase.orcamento.qtd + resumo.porFase.enviada.qtd} negócio(s) abertos</div></div>
        <div className="kpi"><div className="rotulo">Com o cliente</div><div className="valor"><Dinheiro valor={resumo.aguardandoCliente} /></div><div className="det">{resumo.porFase.enviada.qtd} proposta(s) aguardando aceite</div></div>
        <div className="kpi"><div className="rotulo">Fechado no mês</div><div className="valor"><Dinheiro valor={resumo.fechadoMes} /></div><div className="det">{resumo.qtdFechadoMes} aceite(s) · conversão {resumo.conversao === null ? '—' : `${Math.round(resumo.conversao * 100)}%`} em 90 dias</div></div>
        <button className={`kpi${soAcao ? ' ativo' : ''}`} style={{ textAlign: 'left', font: 'inherit' }} aria-pressed={soAcao} onClick={() => { setVer('ativos'); setSoAcao(!soAcao); }}>
          <div className="rotulo">Precisam de você</div><div className="valor" style={{ color: resumo.precisamAcao ? 'var(--alerta)' : undefined }}>{resumo.precisamAcao}</div>
          <div className="det">{soAcao ? 'Mostrando só estes · tocar para ver todos' : 'Atrasados ou parados · tocar para filtrar'}</div>
        </button>
      </div>
      {ver === 'ativos' && !largo && (
        <div className="trilha-funil" role="group" aria-label="Fases do funil: toque numa fase para ver só ela">
          {FASES.filter((f) => FASES_ATIVAS.includes(f.id)).map((f) => {
            const x = resumo.porFase[f.id];
            return (
              <button key={f.id} className={fase === f.id ? 'ativo' : ''} aria-pressed={fase === f.id} title={f.dica} onClick={() => setFase(fase === f.id ? null : f.id)}>
                <span className="f-nome">{f.nome}</span>
                <span className="f-num num">{x.qtd}</span>
                <span className="f-valor small">{x.valor > 0 ? formatar(x.valor) : '—'}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <div className="segmentado" role="group" aria-label="Ver">
            {(['ativos', 'entregue', 'perdido'] as const).map((v) => (
              <button key={v} className={ver === v ? 'ativo' : ''} onClick={() => { setVer(v); setFase(null); setSoAcao(false); }}>
                {{ ativos: 'Em andamento', entregue: `Entregues (${resumo.porFase.entregue.qtd})`, perdido: `Não aceitos (${resumo.porFase.perdido.qtd})` }[v]}
              </button>
            ))}
          </div>
          {(fase || soAcao) && <button className="chip-link ativo" onClick={() => { setFase(null); setSoAcao(false); }}>{fase ? NOME_FASE[fase] : 'Precisam de você'} <Icone nome="fechar" /></button>}
          <div className="spacer" />
          <input placeholder="Buscar cliente, telefone, código…" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ maxWidth: 260 }} />
        </div>
        <Erro mensagem={erro ?? erroAcao} />
        {carregando && !dados ? (
          <Carregando />
        ) : filtrados.length === 0 ? (
          <Vazio titulo={soAcao ? 'Nada esperando por você' : 'Nenhum negócio aqui'}>
            <p>Toque em “Novo” para registrar um contato ou começar um orçamento. Os pedidos do formulário do site entram sozinhos.</p>
          </Vazio>
        ) : ver === 'ativos' && largo ? (
          <div className="quadro funil-quadro">
            {colunas.map((c) => {
              const itens = ordenar(filtrados.filter((n) => n.fase === c.id));
              return (
                <div key={c.id} className="coluna">
                  <div className="coluna-cab" title={c.dica}><span>{c.nome}</span><span className="muted">{itens.length}</span></div>
                  {itens.map(cartao)}
                  {itens.length === 0 && <span className="muted small" style={{ padding: '4px 6px' }}>{c.dica}</span>}
                </div>
              );
            })}
          </div>
        ) : ver === 'ativos' ? (
          <div className="stack" style={{ gap: 14 }}>
            {colunas.map((c) => {
              const itens = ordenar(filtrados.filter((n) => n.fase === c.id));
              if (!itens.length) return null;
              return (
                <section key={c.id} className="stack" style={{ gap: 8 }}>
                  <h3 className="fase-titulo">{c.nome} <span className="muted">{itens.length}</span></h3>
                  {itens.map(cartao)}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="grade-negocios">{ordenar(filtrados).map(cartao)}</div>
        )}
      </div>
      {nova && <OportunidadeForm estados={estadosOp.dados ?? []} aoFechar={() => setNova(false)} aoSalvar={(id) => { setNova(false); navegar(`/comercial/${id}`); }} />}
      {site && <FormularioSite aoFechar={() => setSite(false)} />}
      {excluir && <ExcluirNegocio n={excluir} aoFechar={() => setExcluir(null)} aoExcluir={() => { setExcluir(null); void recarregar(); }} />}
    </>
  );
}

/** Excluir direto do funil: só o negócio, ou o cliente inteiro (lançado errado). Tudo vai para a lixeira e pode voltar. */
function ExcluirNegocio({ n, aoFechar, aoExcluir }: { n: Negocio; aoFechar: () => void; aoExcluir: () => void }) {
  const alvoNegocio = n.oportunidadeId ? { tabela: 'oportunidade', id: n.oportunidadeId } : n.propostaId ? { tabela: 'proposta', id: n.propostaId } : null;
  return (
    <Modal titulo={`Excluir ${n.cliente}`} aoFechar={aoFechar} rodape={<button className="btn-link" onClick={aoFechar}>Cancelar</button>}>
      <div className="stack">
        <p style={{ margin: 0 }}>O que você quer tirar do sistema? Tudo vai para a lixeira (Empresa › Lixeira) e pode ser restaurado.</p>
        {alvoNegocio && (
          <div className="excluir-opcao">
            <div><b>Só este negócio</b><div className="muted small">{n.titulo || n.codigo}. O cadastro do cliente continua.</div></div>
            <BotaoExcluir tabela={alvoNegocio.tabela} id={alvoNegocio.id} nome={n.titulo || n.codigo || 'Negócio'} rotulo="Excluir negócio" aoExcluir={aoExcluir} />
          </div>
        )}
        {n.pessoaId && (
          <div className="excluir-opcao">
            <div><b>O cliente inteiro</b><div className="muted small">Cadastro de {n.cliente} e tudo ligado a ele (negócios, propostas). Use quando o cliente foi lançado errado.</div></div>
            <BotaoExcluir tabela="pessoa" id={n.pessoaId} nome={n.cliente} rotulo="Excluir cliente" aoExcluir={aoExcluir} />
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Onde o negócio está no caminho todo (contato → obra) e o único próximo passo. */
function JornadaNegocio({ opId, recarga }: { opId: string; recarga: number }) {
  const navegar = useNavigate();
  const toast = useToast();
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { dados } = useConsulta(() => carregarFunil(opId), [opId, recarga]);
  const n = dados?.negocios[0];
  if (!n) return null;
  const idx = FASES.findIndex((f) => f.id === n.fase);
  async function passo() {
    if (!n?.passo) return;
    if (n.passo.acao === 'converter' && n.propostaId && n.versaoAprovadaId) {
      setRodando(true); setErro(null);
      try { const o = await converterEmObra(n.propostaId, n.versaoAprovadaId); toast('Obra criada. Agora é só gerar o contrato.'); navegar(`/obras/${o}?aba=contrato`); }
      catch (e) { setErro(mensagemErro(e)); } finally { setRodando(false); }
      return;
    }
    if (n.passo.acao === 'whatsapp') {
      const wa = linkWhatsApp(n.telefone, `Olá, ${n.cliente.split(' ')[0]}! Aqui é o Rhuann, da ROSAE Engenharia. Conseguiu ver a proposta? Fico à disposição para qualquer ajuste.`);
      if (wa) { window.open(wa, '_blank', 'noreferrer'); return; }
    }
    navegar(n.passo.para);
  }
  return (
    <div className="card">
      <ol className="jornada-negocio" aria-label="Caminho do negócio">
        {FASES.map((f, i) => (
          <li key={f.id} className={n.fase === 'perdido' ? '' : i < idx ? 'feito' : i === idx ? 'atual' : ''} title={f.dica}>
            <span className="bolinha">{i < idx && n.fase !== 'perdido' ? <Icone nome="check" /> : i + 1}</span>
            <span className="small">{f.nome}</span>
          </li>
        ))}
      </ol>
      <div className="row" style={{ marginTop: 12 }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <b>{n.fase === 'perdido' ? 'Não aceito: arquivado, sem lembretes' : FASES[idx]?.dica}</b>
          {n.alertas.length > 0 && <div className="negocio-alertas" style={{ marginTop: 4 }}>{n.alertas.map((a) => <span key={a.texto} className={`selo ${a.nivel === 'bom' ? 'ok' : 'alerta'}`}>{a.texto}</span>)}</div>}
        </div>
        {n.passo && n.fase !== 'perdido' && <button className="btn-primario" disabled={rodando} onClick={passo}>{rodando ? 'Criando a obra…' : n.passo.rotulo} <Icone nome="seta" /></button>}
      </div>
      <Erro mensagem={erro} />
    </div>
  );
}

const opVazia = {
  titulo: '', origem: 'indicacao' as Origem, indicado_por: '', tipo_servico: '', local_obra: '', resumo: '', proxima_acao: 'Retornar contato',
  proxima_acao_data: hoje(),
};

export function OportunidadeForm({ estados, op, aoFechar, aoSalvar }: { estados: EstadoFunil[]; op?: Oportunidade; aoFechar: () => void; aoSalvar: (id: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState(() => (op ? { ...opVazia, ...Object.fromEntries(Object.keys(opVazia).map((k) => [k, (op as Record<string, unknown>)[k] ?? ''])) } : opVazia) as typeof opVazia);
  const [valor, setValor] = useState<Centavos | null>(op?.valor_estimado != null ? doBanco(op.valor_estimado) : null);
  const [pessoaId, setPessoaId] = useState<string>(op?.pessoa_id ?? '');
  const [novaPessoa, setNovaPessoa] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const pessoas = useConsulta(async () => (await todas((de, ate) => supabase.from('pessoa').select('id, nome, telefone, codigo').eq('arquivado', false).order('nome').order('id').range(de, ate))) as Pessoa[], []);
  const set = <K extends keyof typeof opVazia>(k: K, v: (typeof opVazia)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!pessoaId) return setErro('Escolha ou cadastre a pessoa.');
    setSalvando(true);
    const pessoa = pessoas.dados?.find((p) => p.id === pessoaId);
    const reg = {
      pessoa_id: pessoaId,
      titulo: textoLimpo(f.titulo) || textoLimpo(`${f.tipo_servico || 'Contato'} · ${pessoa?.nome ?? ''}`),
      origem: f.origem,
      indicado_por: f.indicado_por.trim() || null,
      tipo_servico: f.tipo_servico || null,
      local_obra: f.local_obra.trim() || null,
      resumo: f.resumo.trim() || null,
      proxima_acao: f.proxima_acao.trim() || null,
      proxima_acao_data: f.proxima_acao_data || null,
      valor_estimado: valor === null ? null : paraBanco(valor),
    };
    const r = op
      ? await supabase.from('oportunidade').update(reg).eq('id', op.id).select('id').single()
      : await supabase.from('oportunidade').insert({ ...reg, estado_id: estados.find((x) => x.nome === 'Novo contato')?.id ?? estados[0]?.id }).select('id').single();
    setSalvando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    toast(op ? 'Oportunidade atualizada.' : 'Contato registrado.');
    aoSalvar((r.data as { id: string }).id);
  }

  return (
    <Modal
      titulo={op ? 'Editar oportunidade' : 'Novo contato'}
      aoFechar={aoFechar}
      rodape={<><button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" form="form-op" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button></>}
    >
      <form id="form-op" className="stack" onSubmit={salvar}>
        <label className="campo">
          Pessoa
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <select value={pessoaId} onChange={(e) => setPessoaId(e.target.value)} required style={{ flex: 1 }}>
              <option value="">Escolha…</option>
              {(pessoas.dados ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}{p.telefone ? ` · ${p.telefone}` : ''}</option>)}
            </select>
            <button type="button" className="btn-secundario" onClick={() => setNovaPessoa(true)}><Icone nome="mais" /> Nova</button>
          </div>
        </label>
        <div className="grid grid-2">
          <label className="campo">
            Serviço
            <select value={f.tipo_servico} onChange={(e) => set('tipo_servico', e.target.value)}>
              <option value="">—</option>
              {TIPOS_SERVICO.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label className="campo">
            Origem
            <select value={f.origem} onChange={(e) => set('origem', e.target.value as Origem)}>
              {Object.entries(ORIGEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        {f.origem === 'indicacao' && (
          <label className="campo">Indicado por<input value={f.indicado_por} onChange={(e) => set('indicado_por', e.target.value)} /></label>
        )}
        <label className="campo">Título (opcional)<input value={f.titulo} onChange={(e) => set('titulo', e.target.value)} placeholder="Ex.: Reforço de laje da garagem" /></label>
        <label className="campo">Local da obra<input value={f.local_obra} onChange={(e) => set('local_obra', e.target.value)} placeholder="Bairro, cidade" /></label>
        <label className="campo">
          O que o cliente pediu
          <textarea value={f.resumo} onChange={(e) => set('resumo', e.target.value)} placeholder="Cole aqui a mensagem do cliente. Ela ajuda a montar o escopo da proposta." />
        </label>
        <div className="grid grid-2">
          <label className="campo">Próxima ação<input value={f.proxima_acao} onChange={(e) => set('proxima_acao', e.target.value)} /></label>
          <label className="campo">Até<input type="date" value={f.proxima_acao_data} onChange={(e) => set('proxima_acao_data', e.target.value)} /></label>
        </div>
        <label className="campo">
          <span>Valor estimado (opcional) <Ajuda>Só para você ter noção do tamanho da oportunidade. Não entra em nenhum total de vendas.</Ajuda></span>
          <CampoValor valor={valor} aoMudar={setValor} />
        </label>
        <Erro mensagem={erro} />
      </form>
      {novaPessoa && (
        <PessoaForm pessoa={null} aoFechar={() => setNovaPessoa(false)} aoSalvar={(p) => { setNovaPessoa(false); pessoas.recarregar(); setPessoaId(p.id); }} />
      )}
    </Modal>
  );
}

export function OportunidadeDetalhe() {
  const { id } = useParams();
  const navegar = useNavigate();
  const toast = useToast();
  const [editar, setEditar] = useState(false);
  const [perda, setPerda] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [nota, setNota] = useState({ tipo: 'nota', texto: '' });
  const [erro, setErro] = useState<string | null>(null);
  const { dados, erro: erroCarga, carregando, recarregar } = useConsulta(async () => {
    const [o, e, h, p] = await Promise.all([
      supabase.from('oportunidade').select(SELECT_OP).eq('id', id!).maybeSingle(),
      supabase.from('estado_funil').select('*').eq('ativo', true).order('ordem'),
      supabase.from('interacao').select('*').eq('oportunidade_id', id!).order('em', { ascending: false }),
      supabase.from('proposta').select('*, versoes:proposta_versao!proposta_versao_proposta_id_fkey(numero, valor_total, emitida, validade)').eq('oportunidade_id', id!).order('criado_em', { ascending: false }),
    ]);
    return {
      op: ok(o) as Oportunidade | null, estados: ok(e) as EstadoFunil[], historico: ok(h) as Interacao[],
      propostas: ok(p) as (Proposta & { versoes: { numero: number; valor_total: string; emitida: boolean; validade: string | null }[] })[],
    };
  }, [id]);

  if (carregando && !dados) return <Carregando />;
  if (erroCarga) return <Erro mensagem={erroCarga} />;
  if (!dados?.op) return <Vazio titulo="Oportunidade não encontrada ou sem acesso" />;
  const { op, estados } = dados;
  const estado = estados.find((e) => e.id === op.estado_id);
  const wa = linkWhatsApp(op.pessoa?.telefone, `Olá, ${op.pessoa?.nome?.split(' ')[0] ?? ''}! Aqui é o Rhuann, da ROSAE Engenharia.`);

  async function mudarEstado(novo: string, motivoPerda?: string) {
    setErro(null);
    const alvo = estados.find((e) => e.id === novo);
    if (alvo?.tipo === 'perdido' && !motivoPerda) { setPerda(novo); return; }
    const { error } = await supabase.from('oportunidade').update({ estado_id: novo, ...(motivoPerda ? { motivo_perda: motivoPerda } : {}) }).eq('id', op.id);
    if (error) return setErro(mensagemErro(error));
    setPerda(null); setMotivo('');
    toast(`Etapa: ${alvo?.nome}`);
    recarregar();
  }

  async function registrar(e: React.FormEvent) {
    e.preventDefault();
    if (!nota.texto.trim()) return;
    const { error } = await supabase.from('interacao').insert({ oportunidade_id: op.id, tipo: nota.tipo, texto: nota.texto.trim() });
    if (error) return setErro(mensagemErro(error));
    setNota({ tipo: nota.tipo, texto: '' });
    recarregar();
  }

  async function arquivar() {
    if (!window.confirm('Arquivar esta oportunidade? Ela some do quadro, mas o histórico fica guardado.')) return;
    const { error } = await supabase.from('oportunidade').update({ arquivado: true }).eq('id', op.id);
    if (error) return setErro(mensagemErro(error));
    navegar('/comercial');
  }

  async function novaProposta() {
    setErro(null);
    const r = await supabase.from('proposta').insert({ oportunidade_id: op.id, pessoa_id: op.pessoa_id, titulo: op.titulo }).select('id').single();
    if (r.error) return setErro(mensagemErro(r.error));
    const pid = (r.data as { id: string }).id;
    const v = await supabase.rpc('nova_versao_proposta', { p_proposta: pid });
    if (v.error) return setErro(mensagemErro(v.error));
    if (estado && estado.tipo === 'aberto' && estado.ordem < 4) {
      const prep = estados.find((x) => x.nome === 'Proposta em preparação');
      if (prep) await supabase.from('oportunidade').update({ estado_id: prep.id }).eq('id', op.id);
    }
    navegar(`/propostas/${pid}`);
  }

  return (
    <>
      <Topo titulo={op.pessoa?.nome ?? op.titulo} sub={<>{op.codigo} · {op.titulo}</>}>
        <button className="btn-secundario" onClick={() => navegar('/comercial')}><Icone nome="voltar" /> Funil</button>
        <MenuAcoes>
          <button role="menuitem" onClick={() => setEditar(true)}><Icone nome="editar" /> Editar dados</button>
          <Link role="menuitem" to={`/orcamento?oportunidade=${op.id}`}><Icone nome="varinha" /> Novo orçamento automático</Link>
          <button role="menuitem" onClick={novaProposta}><Icone nome="documento" /> Proposta em branco</button>
          <button role="menuitem" onClick={arquivar}><Icone nome="caixa" /> Arquivar</button>
          <BotaoExcluir tabela="oportunidade" id={op.id} nome={op.titulo} aoExcluir={() => navegar('/comercial')} classe="" />
        </MenuAcoes>
      </Topo>
      <Erro mensagem={erro} />
      <div className="grid grid-2">
        <div className="stack">
          <JornadaNegocio opId={op.id} recarga={dados.propostas.length} />
          <div className="card">
            <div className="row">
              <label className="campo" style={{ flex: 1, minWidth: 200 }}>
                <span>Etapa da conversa <Ajuda>Detalhe da negociação antes do aceite. Quando a proposta é aceita, o negócio avança sozinho para contrato e obra.</Ajuda></span>
                <select value={op.estado_id} onChange={(e) => mudarEstado(e.target.value)}>
                  {estados.filter((e) => e.tipo !== 'arquivado').map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select>
              </label>
            </div>
            <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>Nesta etapa há {diasDesde(op.estado_desde)} dia(s).{op.motivo_perda && estado?.tipo === 'perdido' ? ` Motivo da perda: ${op.motivo_perda}` : ''}</p>
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 10 }}>Contato</h2>
            <dl className="dl">
              <dt>Telefone</dt><dd>{op.pessoa?.telefone ?? '—'} {wa && <a href={wa} target="_blank" rel="noreferrer" className="chip-link">Abrir WhatsApp</a>}</dd>
              <dt>E-mail</dt><dd>{op.pessoa?.email ? <a href={`mailto:${op.pessoa.email}`}>{op.pessoa.email}</a> : '—'}</dd>
              <dt>Origem</dt><dd>{ORIGEM[op.origem]}{op.indicado_por ? ` · ${op.indicado_por}` : ''}{op.campanha ? ` · campanha ${op.campanha}` : ''}</dd>
              <dt>Serviço</dt><dd>{op.tipo_servico ?? '—'}</dd>
              <dt>Local</dt><dd>{op.local_obra ?? '—'}</dd>
              <dt>Próxima ação</dt><dd><ProximaAcao o={op} /></dd>
              {op.valor_estimado != null && <><dt>Estimativa</dt><dd><Dinheiro valor={doBanco(op.valor_estimado)} /></dd></>}
            </dl>
            {op.resumo && <><h3 style={{ margin: '12px 0 4px' }}>Pedido</h3><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{op.resumo}</p></>}
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 10 }}>Propostas</h2>
            {dados.propostas.length === 0 ? (
              <p className="muted">Nenhuma proposta ainda. Use “Fazer orçamento” acima: o sistema monta a proposta a partir do pedido.</p>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                {dados.propostas.map((p) => {
                  const ultima = [...p.versoes].sort((a, b) => b.numero - a.numero)[0];
                  const sit = SITUACAO_PROPOSTA[situacaoDa({ estado: p.estado, enviada: p.enviada_em !== null, versoes: p.versoes, negocio: estado?.tipo ?? null }, hoje())];
                  const valor = valorDe(p.versoes.map((v) => ({ numero: v.numero, emitida: v.emitida, valor: doBanco(v.valor_total) })));
                  return (
                    <Link key={p.id} to={`/propostas/${p.id}`} className="item-cartao">
                      <div>
                        <div className="titulo">{p.codigo} · {p.titulo}</div>
                        <div className="small muted">versão {ultima?.numero ?? 1} · <span className={`selo ${sit.classe}`} title={sit.dica}>{sit.rotulo}</span></div>
                      </div>
                      {ultima && <Dinheiro valor={valor} />}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <h2 style={{ marginBottom: 10 }}>Histórico</h2>
          <form className="stack" onSubmit={registrar} style={{ marginBottom: 14 }}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <select value={nota.tipo} onChange={(e) => setNota({ ...nota, tipo: e.target.value })} style={{ width: 130 }} aria-label="Tipo">
                {Object.entries(TIPO_INTERACAO).filter(([k]) => k !== 'sistema' && k !== 'site').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input value={nota.texto} onChange={(e) => setNota({ ...nota, texto: e.target.value })} placeholder="O que aconteceu?" style={{ flex: 1 }} />
              <button className="btn-primario" disabled={!nota.texto.trim()}>Registrar</button>
            </div>
          </form>
          <ul className="linha-tempo">
            {dados.historico.map((h) => (
              <li key={h.id} className={h.tipo}>
                <div className="small muted">{formatarDataHora(h.em)} · {TIPO_INTERACAO[h.tipo] ?? h.tipo}</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{h.texto}</div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {editar && <OportunidadeForm estados={estados} op={op} aoFechar={() => setEditar(false)} aoSalvar={() => { setEditar(false); recarregar(); }} />}
      {perda && (
        <Modal titulo="Motivo da perda" aoFechar={() => setPerda(null)}
          rodape={<><button className="btn-secundario" onClick={() => setPerda(null)}>Cancelar</button><button className="btn-primario" disabled={!motivo.trim()} onClick={() => mudarEstado(perda, motivo.trim())}>Confirmar</button></>}>
          <div className="stack">
            <p className="muted" style={{ margin: 0 }}>Saber por que perdemos ajuda a ajustar preço e proposta.</p>
            <div className="row">
              {['Preço', 'Prazo', 'Fechou com outro', 'Desistiu da obra', 'Sem resposta'].map((m) => (
                <button key={m} type="button" className={`chip-link${motivo === m ? ' ativo' : ''}`} onClick={() => setMotivo(m)}>{m}</button>
              ))}
            </div>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ou escreva o motivo" autoFocus />
          </div>
        </Modal>
      )}
    </>
  );
}

function FormularioSite({ aoFechar }: { aoFechar: () => void }) {
  const codigo = `<!-- Formulário de contato ROSAE: cole no site (rosaeengenharia.com) -->
<form id="rosae-contato">
  <input name="nome" placeholder="Seu nome" required>
  <input name="telefone" placeholder="WhatsApp">
  <input name="email" type="email" placeholder="E-mail">
  <select name="tipo_servico">
    <option>Projeto estrutural</option><option>Projeto arquitetônico</option><option>Regularização de imóvel</option><option>Reforço estrutural</option><option>Laudo / vistoria</option>
    <option>Reforma</option><option>Construção</option><option>Gestão de obra</option>
  </select>
  <input name="local" placeholder="Bairro / cidade da obra">
  <textarea name="mensagem" placeholder="Conte o que precisa"></textarea>
  <input name="site" style="display:none" tabindex="-1" autocomplete="off">
  <button>Enviar</button>
  <p id="rosae-msg"></p>
</form>
<script>
(function () {
  var URL = '${supabaseUrl}/rest/v1/rpc/', CHAVE = '${supabaseChave}';
  var q = new URLSearchParams(location.search);
  var utm = { source: q.get('utm_source'), medium: q.get('utm_medium'), campaign: q.get('utm_campaign') };
  function chamar(fn, corpo) {
    return fetch(URL + fn, { method: 'POST', headers: { apikey: CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify({ p: corpo }) });
  }
  document.getElementById('rosae-contato').addEventListener('submit', function (e) {
    e.preventDefault();
    var d = Object.fromEntries(new FormData(e.target)); d.pagina = location.pathname; d.utm = utm;
    chamar('site_registrar_contato', d).then(function (r) {
      document.getElementById('rosae-msg').textContent = r.ok ? 'Recebemos sua mensagem. Responderemos em breve.' : 'Não foi possível enviar. Chame no WhatsApp.';
      if (r.ok) e.target.reset();
    });
  });
  // Conta cliques nos botões de WhatsApp (não cria contato).
  document.querySelectorAll('a[href*="wa.me"], a[href*="whatsapp"]').forEach(function (a) {
    a.addEventListener('click', function () { chamar('site_registrar_clique', { pagina: location.pathname, utm: utm }); });
  });
})();
</script>`;
  const toast = useToast();
  return (
    <Modal titulo="Formulário do site" aoFechar={aoFechar} largo
      rodape={<><button className="btn-secundario" onClick={aoFechar}>Fechar</button><button className="btn-primario" onClick={() => { navigator.clipboard.writeText(codigo); toast('Código copiado.'); }}>Copiar código</button></>}>
      <div className="stack">
        <p style={{ margin: 0 }}>
          Quando o site rosaeengenharia.com for publicado, cole este trecho na página de contato. Cada mensagem vira um contato em “Novo contato”,
          sem duplicar quem já está cadastrado. Cliques no botão de WhatsApp só são contados (não viram contato, porque ninguém escreveu nada ainda).
        </p>
        <div className="aviso info"><span>A chave que aparece no código é pública por natureza. Ela só permite enviar mensagens; ler dados exige login.</span></div>
        <pre className="codigo">{codigo}</pre>
      </div>
    </Modal>
  );
}
