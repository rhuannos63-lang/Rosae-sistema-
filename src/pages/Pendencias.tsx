// Central de pendências: tudo que pede ação, com prioridade e link para o registro.
// Cada pessoa vê só o que suas permissões permitem (a consulta roda com elas).
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase, mensagemErro } from '../lib/supabase';
import { useConsulta, ok } from '../lib/consulta';
import { Topo } from '../components/Layout';
import { Carregando, Erro, Modal, Vazio, useToast } from '../components/ui';
import { Icone } from '../components/Icone';
import { formatarData, formatarDataHora, hoje, somarDias } from '../core/datas';
import { HistoricoChamado, RegistrarChamado } from '../components/Chamados';
import { RESPONSAVEL_PENDENCIA, TIPO_PENDENCIA, type Pendencia } from '../lib/tipos';

export type ItemPendencia = { chave: string; tipo: string; prioridade: number; titulo: string; detalhe: string; link: string; data: string | null; obra: string | null };

export const TIPOS_PENDENCIA: Record<string, string> = {
  proposta: 'Propostas', comercial: 'Comercial', nota: 'Notas', pagamento: 'Pagamentos', recebimento: 'Recebimentos', material: 'Materiais',
  obra: 'Obras', decisao: 'Decisões do cliente', pendencia: 'Pendências de obra', portal: 'Portal', documento: 'Documentos', medicao: 'Medições',
};
const PRIORIDADE: Record<number, [string, string]> = { 1: ['Urgente', 'erro'], 2: ['Atenção', 'alerta'], 3: ['Quando puder', 'neutro'] };

export function usePendencias() {
  return useConsulta(async () => ok(await supabase.rpc('central_pendencias')) as ItemPendencia[], []);
}

export function Pendencias() {
  const [params, setParams] = useSearchParams();
  const aba = params.get('aba') === 'chamados' ? 'chamados' : 'tudo';
  return (
    <>
      <Topo titulo="Pendências" sub="O que precisa da sua ação, do mais urgente para o menos." />
      <div className="segmentado" role="group" aria-label="Ver" style={{ marginBottom: 12 }}>
        <button className={aba === 'tudo' ? 'ativo' : ''} onClick={() => setParams({}, { replace: true })}>Tudo que pede ação</button>
        <button className={aba === 'chamados' ? 'ativo' : ''} onClick={() => setParams({ aba: 'chamados' }, { replace: true })}>Chamados das obras</button>
      </div>
      {aba === 'chamados' ? <ChamadosObras /> : <TudoPendente />}
    </>
  );
}

function TudoPendente() {
  const toast = useToast();
  const { dados, erro, carregando, recarregar } = usePendencias();
  const [filtro, setFiltro] = useState<string>('todos');
  async function dispensar(i: ItemPendencia, dias: number | null) {
    const r = await supabase.from('aviso_dispensado').upsert({ chave: i.chave, ate: dias === null ? null : somarDias(hoje(), dias) }, { onConflict: 'usuario_id,chave' });
    if (r.error) return toast(mensagemErro(r.error));
    toast(dias === null ? 'Aviso dispensado.' : `Aviso adiado por ${dias} dias.`);
    recarregar();
  }
  const tipos = [...new Set((dados ?? []).map((i) => i.tipo))];
  const lista = (dados ?? []).filter((i) => filtro === 'todos' || i.tipo === filtro);
  return (
    <>
      {carregando && !dados ? <Carregando /> : erro ? <Erro mensagem={erro} /> : !dados?.length ? (
        <Vazio titulo="Nada pendente">Quando algo precisar de ação (proposta sem resposta, pagamento vencendo, material atrasado, mensagem de cliente), aparece aqui.</Vazio>
      ) : (
        <>
          <div className="portal-filtros" role="group" aria-label="Filtrar por tipo" style={{ marginBottom: 12 }}>
            <button className={filtro === 'todos' ? 'ativo' : ''} aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todas ({dados.length})</button>
            {tipos.map((t) => (
              <button key={t} className={filtro === t ? 'ativo' : ''} aria-pressed={filtro === t} onClick={() => setFiltro(t)}>
                {TIPOS_PENDENCIA[t] ?? t} ({dados.filter((i) => i.tipo === t).length})
              </button>
            ))}
          </div>
          <div className="card">
            <ul className="lista-adm">
              {lista.map((i) => <LinhaPendencia key={i.chave} i={i} dispensar={dispensar} />)}
            </ul>
          </div>
        </>
      )}
    </>
  );
}

export function LinhaPendencia({ i, dispensar }: { i: ItemPendencia; dispensar?: (i: ItemPendencia, dias: number | null) => void }) {
  const atrasada = i.data && i.data < hoje();
  return (
    <li className="row" style={{ justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
      <div style={{ minWidth: 0 }}>
        <span className={`selo ${PRIORIDADE[i.prioridade]?.[1] ?? 'neutro'}`}>{PRIORIDADE[i.prioridade]?.[0]}</span>{' '}
        <Link to={i.link}><strong>{i.titulo}</strong></Link>
        <div className="small muted">{i.detalhe}{i.obra && ` · ${i.obra}`}{i.data && <span className={atrasada ? 'desfavoravel' : ''}> · {formatarData(i.data)}</span>}</div>
      </div>
      <div className="row" style={{ gap: 6, flex: 'none' }}>
        <Link className="btn-secundario" to={i.link} aria-label={`Abrir: ${i.titulo}`}><Icone nome="seta" /></Link>
        {dispensar && (
          <details className="menu-dispensar">
            <summary className="btn-link">Dispensar</summary>
            <div className="menu-dispensar-op">
              <button className="btn-link" onClick={() => dispensar(i, 3)}>Lembrar em 3 dias</button>
              <button className="btn-link" onClick={() => dispensar(i, 7)}>Lembrar em 7 dias</button>
              <button className="btn-link" onClick={() => dispensar(i, null)}>Não mostrar mais</button>
            </div>
          </details>
        )}
      </div>
    </li>
  );
}

type Chamado = Pendencia & { obra: { id: string; nome: string; codigo: string } | null };

/** Todos os chamados das obras num lugar só: próxima ação, prazo, registrar o que foi feito. */
function ChamadosObras() {
  const [ver, setVer] = useState<'abertos' | 'encerrados'>('abertos');
  const [registrar, setRegistrar] = useState<Chamado | null>(null);
  const [novo, setNovo] = useState(false);
  const { dados, erro, carregando, recarregar } = useConsulta(async () => ok(await supabase.from('pendencia')
    .select('*, obra:obra_id(id, nome, codigo)').neq('estado', 'cancelada').order('estado').order('prazo', { nullsFirst: false }).order('criado_em', { ascending: false }).limit(300)) as unknown as Chamado[], []);
  const h = hoje();
  const todos = dados ?? [];
  const abertos = todos.filter((c) => c.estado === 'aberta');
  const lista = ver === 'abertos' ? abertos : todos.filter((c) => c.estado !== 'aberta');
  const atrasados = abertos.filter((c) => c.prazo && c.prazo < h).length;
  const semAcao = abertos.filter((c) => !c.acao).length;
  return (
    <>
      <div className="bi-faixa card" style={{ '--colunas': 3 } as React.CSSProperties}>
        <button className="bi-faixa-item" onClick={() => setVer('abertos')}><span className="bi-faixa-rotulo">Abertos</span><b className="num">{abertos.length}</b></button>
        <button className="bi-faixa-item" onClick={() => setVer('abertos')}><span className="bi-faixa-rotulo">Atrasados</span><b className="num">{atrasados}</b>{atrasados > 0 && <span className="bi-faixa-det alerta">passaram do prazo</span>}</button>
        <button className="bi-faixa-item" onClick={() => setVer('abertos')}><span className="bi-faixa-rotulo">Sem próxima ação</span><b className="num">{semAcao}</b>{semAcao > 0 && <span className="bi-faixa-det">defina o que fazer</span>}</button>
      </div>
      <div className="row" style={{ margin: '12px 0', gap: 8 }}>
        <div className="segmentado pequeno" role="group">
          <button className={ver === 'abertos' ? 'ativo' : ''} onClick={() => setVer('abertos')}>Abertos ({abertos.length})</button>
          <button className={ver === 'encerrados' ? 'ativo' : ''} onClick={() => setVer('encerrados')}>Resolvidos</button>
        </div>
        <span className="spacer" />
        <button className="btn-primario" onClick={() => setNovo(true)}><Icone nome="mais" /> Novo chamado</button>
      </div>
      {carregando && !dados ? <Carregando /> : erro ? <Erro mensagem={erro} /> : lista.length === 0 ? (
        <Vazio titulo={ver === 'abertos' ? 'Nenhum chamado aberto' : 'Nenhum chamado resolvido ainda'}>Problemas na obra, decisões do cliente e impedimentos entram aqui, com a próxima ação e o que foi feito.</Vazio>
      ) : (
        <ul className="lista-pendencias">
          {lista.map((c) => (
            <li key={c.id} className={`pend ${c.prioridade} ${c.estado}`}>
              <div className="pend-cab">
                <span className={`selo ${c.prioridade === 'alta' ? 'erro' : c.prioridade === 'media' ? 'alerta' : 'neutro'}`}>{c.prioridade === 'alta' ? 'Alta' : c.prioridade === 'media' ? 'Média' : 'Baixa'}</span>
                {c.obra && <Link className="small" to={`/obras/${c.obra.id}?aba=diario`}>{c.obra.nome}</Link>}
                <span className="small muted">{TIPO_PENDENCIA[c.tipo]} · com {RESPONSAVEL_PENDENCIA[c.responsavel]}{c.prazo ? ` · até ${formatarData(c.prazo)}` : ''}</span>
                {c.estado === 'aberta' && c.prazo && c.prazo < h && <span className="selo erro">Atrasado</span>}
              </div>
              <b>{c.titulo}</b>
              {c.descricao && <div className="small">{c.descricao}</div>}
              {c.estado === 'aberta' ? (
                c.acao ? <div className="small chamado-acao"><Icone nome="seta" /> Próxima ação: <b>{c.acao}</b></div> : <div className="small muted">Sem próxima ação definida.</div>
              ) : <div className="small muted">Resolvido em {formatarDataHora(c.resolvida_em)}: {c.resolucao}</div>}
              {c.estado !== 'aberta' && <HistoricoChamado id={c.id} />}
              {c.estado === 'aberta' && (
                <div className="row" style={{ marginTop: 6 }}>
                  <button className="btn-secundario" onClick={() => setRegistrar(c)}><Icone nome="check" /> Registrar o que foi feito</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {registrar && <RegistrarChamado chamado={registrar} aoFechar={() => setRegistrar(null)} aoSalvar={() => { setRegistrar(null); recarregar(); }} />}
      {novo && <NovoChamado aoFechar={() => setNovo(false)} aoSalvar={() => { setNovo(false); setVer('abertos'); recarregar(); }} />}
    </>
  );
}

function NovoChamado({ aoFechar, aoSalvar }: { aoFechar: () => void; aoSalvar: () => void }) {
  const obras = useConsulta(async () => ok(await supabase.from('obra').select('id, nome, codigo').eq('arquivado', false).not('status', 'in', '(cancelada,encerrada_financeiramente)').order('nome')) as { id: string; nome: string; codigo: string }[], []);
  const [f, setF] = useState({ obra_id: '', titulo: '', acao: '', prazo: '', prioridade: 'media' as Pendencia['prioridade'], responsavel: 'rosae' as Pendencia['responsavel'] });
  const [erro, setErro] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!f.obra_id) return setErro('Escolha a obra.');
    const r = await supabase.from('pendencia').insert({ obra_id: f.obra_id, titulo: f.titulo.trim(), acao: f.acao.trim() || null, prazo: f.prazo || null, prioridade: f.prioridade, responsavel: f.responsavel });
    if (r.error) return setErro(mensagemErro(r.error));
    aoSalvar();
  }
  return (
    <Modal titulo="Novo chamado" aoFechar={aoFechar}
      rodape={<><button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" form="form-novo-chamado">Salvar</button></>}>
      <form id="form-novo-chamado" className="stack" onSubmit={salvar}>
        <label className="campo">Obra<select value={f.obra_id} onChange={(e) => set('obra_id', e.target.value)} required><option value="">Escolha…</option>{(obras.dados ?? []).map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</select></label>
        <label className="campo">O que aconteceu<input value={f.titulo} onChange={(e) => set('titulo', e.target.value)} required placeholder="Ex.: infiltração no teto da sala" /></label>
        <label className="campo">Próxima ação<input value={f.acao} onChange={(e) => set('acao', e.target.value)} placeholder="Ex.: visita técnica na terça" /></label>
        <div className="grid grid-3">
          <label className="campo">Prazo<input type="date" value={f.prazo} onChange={(e) => set('prazo', e.target.value)} /></label>
          <label className="campo">Com quem<select value={f.responsavel} onChange={(e) => set('responsavel', e.target.value as Pendencia['responsavel'])}>{Object.entries(RESPONSAVEL_PENDENCIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="campo">Prioridade<select value={f.prioridade} onChange={(e) => set('prioridade', e.target.value as Pendencia['prioridade'])}><option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option></select></label>
        </div>
        <Erro mensagem={erro} />
      </form>
    </Modal>
  );
}
