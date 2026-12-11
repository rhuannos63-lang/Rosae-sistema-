import { useEffect, useMemo, useState } from 'react';
import { textoLimpo } from '../core/textoArquivo';
import { useSearchParams } from 'react-router-dom';
import { supabase, mensagemErro } from '../lib/supabase';
import { useConsulta, ok, todas, useAosPoucos } from '../lib/consulta';
import { Topo } from '../components/Layout';
import { Carregando, Erro, Modal, Vazio, useToast } from '../components/ui';
import { Icone } from '../components/Icone';
import { BotaoExcluir } from '../components/Excluir';
import type { Pessoa } from '../lib/tipos';
import { useAuth } from '../auth/AuthProvider';
import { HistoricoParceiro } from './ObraFinanceiro';
import { pendenciasCadastro } from '../core/cadastro';
import { avisoDocumento, cnpjValido, digitos, formatarDocumento } from '../core/documentos';
import { buscarCep, buscarCnpj } from '../lib/brasilapi';

type Filtro = 'todos' | 'cliente' | 'prestador' | 'fornecedor' | 'conferir' | 'arquivados';

function papeis(p: Pessoa): string[] {
  return [p.eh_cliente && 'Cliente', p.eh_prestador && 'Parceiro/prestador', p.eh_fornecedor && 'Fornecedor'].filter(Boolean) as string[];
}

export function Pessoas() {
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [params] = useSearchParams();
  const [busca, setBusca] = useState(params.get('busca') ?? '');
  useEffect(() => { const b = params.get('busca'); if (b !== null) setBusca(b); }, [params]);
  const [editando, setEditando] = useState<Pessoa | 'nova' | null>(null);
  const [mesclar, setMesclar] = useState<{ a?: string; b?: string } | null>(null);
  const { ehAdmin } = useAuth();
  const { dados, erro, carregando, recarregar } = useConsulta(
    async () => todas<Pessoa>((de, ate) => supabase.from('pessoa').select('*').order('nome').order('id').range(de, ate)),
    [],
  );
  const duplicados = useConsulta(async () => (ehAdmin ? ok(await supabase.rpc('pessoas_duplicadas')) as Duplicado[] : []), [ehAdmin, dados]);

  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return (dados ?? []).filter((p) => {
      if (filtro === 'arquivados') { if (!p.arquivado) return false; } else if (p.arquivado) return false;
      if (filtro === 'cliente' && !p.eh_cliente) return false;
      if (filtro === 'prestador' && !p.eh_prestador) return false;
      if (filtro === 'fornecedor' && !p.eh_fornecedor) return false;
      if (filtro === 'conferir' && !pendenciasCadastro(p).length) return false;
      if (!b) return true;
      return [p.nome, p.email, p.telefone, p.documento, p.codigo, p.especialidade].some((v) => v?.toLowerCase().includes(b));
    });
  }, [dados, filtro, busca]);
  const { visiveis, resta, mais } = useAosPoucos(lista);
  const aConferir = useMemo(() => (dados ?? []).filter((p) => pendenciasCadastro(p).length > 0).length, [dados]);

  return (
    <>
      <Topo titulo="Cadastros" sub="Clientes, parceiros e fornecedores.">
        {ehAdmin && <button className="btn-secundario" onClick={() => setMesclar({})}>Mesclar cadastros</button>}
        <button className="btn-primario" onClick={() => setEditando('nova')}>
          <Icone nome="mais" /> Nova pessoa
        </button>
      </Topo>
      {!!duplicados.dados?.length && (
        <div className="card duplicados" style={{ marginBottom: 16 }}>
          <div className="row"><Icone nome="pessoas" /><h2 style={{ margin: 0 }}>Possíveis cadastros repetidos</h2></div>
          <p className="muted small" style={{ margin: '4px 0 10px' }}>Contatos que chegaram pelo site ou WhatsApp às vezes já existiam. Mesclar junta propostas, obras e contas num cadastro só.</p>
          <ul className="lista-duplicados">
            {duplicados.dados.slice(0, 8).map((d) => (
              <li key={d.a + d.b}>
                <span><b>{d.a_nome}</b> e <b>{d.b_nome}</b> <span className="muted small">· {d.motivo}</span></span>
                <button className="btn-link" onClick={() => setMesclar({ a: d.a, b: d.b })}>Conferir e mesclar</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <div className="segmentado" role="group" aria-label="Filtrar">
            {(['todos', 'cliente', 'prestador', 'fornecedor', 'conferir', 'arquivados'] as Filtro[]).filter((f) => f !== 'conferir' || aConferir > 0 || filtro === 'conferir').map((f) => (
              <button key={f} className={filtro === f ? 'ativo' : ''} onClick={() => setFiltro(f)}>
                {{ todos: 'Todos', cliente: 'Clientes', prestador: 'Parceiros', fornecedor: 'Fornecedores', conferir: `A conferir (${aConferir})`, arquivados: 'Arquivados' }[f]}
              </button>
            ))}
          </div>
          <div className="spacer" />
          <input placeholder="Buscar por nome, telefone, e-mail…" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ maxWidth: 300 }} />
        </div>
        <Erro mensagem={erro} />
        {carregando && !dados ? (
          <Carregando />
        ) : lista.length === 0 ? (
          <Vazio titulo="Nenhum cadastro aqui ainda">
            <p>Cadastre clientes, parceiros de campo e fornecedores. Eles aparecem depois nas obras e nas contas.</p>
          </Vazio>
        ) : (
          <>
            <div className="tabela-wrap so-desktop">
              <table className="tabela">
                <thead>
                  <tr><th>Nome</th><th>Papéis</th><th>CPF/CNPJ</th><th>Telefone</th><th>E-mail</th><th>Código</th></tr>
                </thead>
                <tbody>
                  {visiveis.map((p) => (
                    <tr key={p.id} className="clicavel" onClick={() => setEditando(p)}>
                      <td><b>{p.nome}</b>{p.especialidade && <div className="muted small">{p.especialidade}</div>}</td>
                      <td>{papeis(p).map((r) => <span key={r} className="selo" style={{ marginRight: 4 }}>{r}</span>)}</td>
                      <td className="num">{p.documento ? formatarDocumento(p.documento) : null}{pendenciasCadastro(p).map((x) => <div key={x}><span className="selo alerta">{x}</span></div>)}</td>
                      <td className="num">{p.telefone}</td>
                      <td>{p.email}</td>
                      <td className="muted small">{p.codigo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {resta > 0 && <button type="button" className="btn-secundario mostrar-mais" onClick={mais}>Mostrar mais {Math.min(resta, 240)} de {resta}</button>}
            </div>
            <div className="lista-cartoes">
              {visiveis.map((p) => (
                <button key={p.id} className="item-cartao" style={{ textAlign: 'left', fontWeight: 400 }} onClick={() => setEditando(p)}>
                  <div>
                    <div className="titulo">{p.nome}</div>
                    <div className="muted small">{papeis(p).join(' · ')}{p.telefone ? ` · ${p.telefone}` : ''}</div>
                    {pendenciasCadastro(p).length > 0 && <div className="small" style={{ color: 'var(--desfavoravel)' }}>{pendenciasCadastro(p).join(' · ')}</div>}
                  </div>
                </button>
              ))}
              {resta > 0 && <button type="button" className="btn-secundario mostrar-mais" onClick={mais}>Mostrar mais {Math.min(resta, 240)} de {resta}</button>}
            </div>
          </>
        )}
      </div>
      {editando && (
        <PessoaForm
          pessoa={editando === 'nova' ? null : editando}
          aoFechar={() => setEditando(null)}
          aoSalvar={() => { setEditando(null); recarregar(); }}
          aoExcluir={() => { setEditando(null); recarregar(); }}
        />
      )}
      {mesclar && dados && <MesclarPessoas pessoas={dados} inicial={mesclar} aoFechar={() => setMesclar(null)} aoMesclar={() => { setMesclar(null); recarregar(); }} />}
    </>
  );
}

type Duplicado = { a: string; a_nome: string; b: string; b_nome: string; motivo: string };

/** Junta dois cadastros da mesma pessoa: escolhe qual fica; o outro passa tudo para ele e é apagado. */
function MesclarPessoas({ pessoas, inicial, aoFechar, aoMesclar }: { pessoas: Pessoa[]; inicial: { a?: string; b?: string }; aoFechar: () => void; aoMesclar: () => void }) {
  const toast = useToast();
  const [a, setA] = useState(inicial.a ?? '');
  const [b, setB] = useState(inicial.b ?? '');
  const [fica, setFica] = useState<'a' | 'b'>('a');
  const [erro, setErro] = useState<string | null>(null);
  const [rodando, setRodando] = useState(false);
  const pa = pessoas.find((p) => p.id === a);
  const pb = pessoas.find((p) => p.id === b);
  const manter = fica === 'a' ? pa : pb;
  const remover = fica === 'a' ? pb : pa;
  async function confirmar() {
    if (!manter || !remover) return;
    if (!window.confirm(`Mesclar "${remover.nome}" em "${manter.nome}"? Tudo de "${remover.nome}" passa para "${manter.nome}" e o cadastro repetido é apagado.`)) return;
    setErro(null); setRodando(true);
    const r = await supabase.rpc('mesclar_pessoas', { p_manter: manter.id, p_remover: remover.id });
    setRodando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    const n = (r.data as { total?: number } | null)?.total ?? 0;
    toast(`Cadastros mesclados. ${n} registro(s) passaram para "${manter.nome}".`);
    aoMesclar();
  }
  const opcoes = pessoas.filter((p) => !p.arquivado || p.id === a || p.id === b);
  const cartao = (p: Pessoa | undefined, lado: 'a' | 'b') => p && (
    <label className={`mesclar-cartao${fica === lado ? ' ativo' : ''}`}>
      <input type="radio" name="fica" checked={fica === lado} onChange={() => setFica(lado)} />
      <span>
        <span className="row" style={{ gap: 8 }}><b>{p.nome}</b>{fica === lado ? <span className="selo ok">fica</span> : <span className="selo neutro">some</span>}</span>
        <span className="muted small">{[papeis(p).join(', '), p.telefone, p.email, p.documento, p.codigo].filter(Boolean).join(' · ') || 'Sem outros dados'}</span>
      </span>
    </label>
  );
  return (
    <Modal titulo="Mesclar cadastros" aoFechar={aoFechar}
      rodape={<><button className="btn-link" onClick={aoFechar}>Cancelar</button><button className="btn-primario" disabled={!manter || !remover || a === b || rodando} onClick={confirmar}>{rodando ? 'Mesclando…' : 'Mesclar'}</button></>}>
      <div className="stack">
        <div className="grid grid-2">
          <label className="campo">Cadastro 1<select value={a} onChange={(e) => setA(e.target.value)}><option value="">Escolha…</option>{opcoes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
          <label className="campo">Cadastro 2<select value={b} onChange={(e) => setB(e.target.value)}><option value="">Escolha…</option>{opcoes.filter((p) => p.id !== a).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        </div>
        {pa && pb && (
          <>
            <span className="muted small">Qual cadastro fica?</span>
            {cartao(pa, 'a')}
            {cartao(pb, 'b')}
            <p className="muted small" style={{ margin: 0 }}>Oportunidades, propostas, obras, contas, contratações e materiais passam para o que fica. Telefone, e-mail e documento vazios são completados com os do outro. Quem já usa o portal do cliente não pode ser apagado: nesse caso, mantenha esse cadastro.</p>
          </>
        )}
        <Erro mensagem={erro} />
      </div>
    </Modal>
  );
}

const vazia = {
  tipo_pessoa: 'fisica' as 'fisica' | 'juridica', nome: '', documento: '', telefone: '', email: '', eh_cliente: true, eh_fornecedor: false,
  eh_prestador: false, especialidade: '', chave_pix: '', endereco: '', observacoes: '', arquivado: false,
};

export function PessoaForm({ pessoa, aoFechar, aoSalvar, aoExcluir, padrao }: { pessoa: Pessoa | null; aoFechar: () => void; aoSalvar: (p: Pessoa) => void; aoExcluir?: () => void; padrao?: Partial<typeof vazia> }) {
  const toast = useToast();
  const { podeFinanceiro, ehAdmin } = useAuth();
  const [f, setF] = useState(() => (pessoa ? { ...vazia, ...Object.fromEntries(Object.entries(pessoa).map(([k, v]) => [k, v ?? ''])) } : { ...vazia, ...padrao }) as typeof vazia);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [semelhantes, setSemelhantes] = useState<Pessoa[]>([]);
  const set = <K extends keyof typeof vazia>(k: K, v: (typeof vazia)[K]) => setF((x) => ({ ...x, [k]: v }));
  const [buscando, setBuscando] = useState<'cnpj' | 'cep' | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const aviso = avisoDocumento(f.documento, f.tipo_pessoa);
  const cepNoEndereco = /^\s*\d{5}-?\d{3}\s*$/.test(f.endereco);

  async function preencherCnpj() {
    setBuscando('cnpj'); setNota(null);
    const c = await buscarCnpj(f.documento);
    setBuscando(null);
    if (!c) return setNota('Não consegui consultar o CNPJ agora. Preencha à mão ou tente de novo.');
    // Só completa o que está vazio: nada digitado é trocado.
    setF((x) => ({ ...x, nome: x.nome.trim() ? x.nome : c.nome, telefone: x.telefone || c.telefone, email: x.email || c.email, endereco: x.endereco || c.endereco,
      observacoes: x.observacoes || (c.razao_social && c.razao_social !== c.nome.toUpperCase() ? `Razão social: ${c.razao_social}` : '') }));
    setNota(c.situacao && c.situacao.toUpperCase() !== 'ATIVA' ? `Atenção: situação na Receita = ${c.situacao}.` : 'Dados da Receita preenchidos nos campos vazios.');
  }

  async function completarCep() {
    setBuscando('cep'); setNota(null);
    const e = await buscarCep(f.endereco);
    setBuscando(null);
    if (!e) return setNota('CEP não encontrado agora. Escreva o endereço à mão.');
    set('endereco', e.replace(/^ · /, ''));
    setNota('Endereço completado pelo CEP. Acrescente o número.');
  }

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!f.email && !f.telefone && !f.documento) return setSemelhantes([]);
      const { data } = await supabase.rpc('pessoas_semelhantes', { p_email: f.email, p_telefone: f.telefone, p_documento: f.documento, p_ignorar: pessoa?.id ?? null });
      setSemelhantes((data as Pessoa[]) ?? []);
    }, 400);
    return () => clearTimeout(t);
  }, [f.email, f.telefone, f.documento, pessoa?.id]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!f.eh_cliente && !f.eh_prestador && !f.eh_fornecedor) return setErro('Marque ao menos um papel.');
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErro('E-mail com formato inválido.');
    setSalvando(true);
    const limpo = Object.fromEntries(
      (Object.keys(vazia) as (keyof typeof vazia)[]).map((k) => [k, typeof f[k] === 'string' ? (f[k] as string).trim() || null : f[k]]),
    );
    limpo.nome = textoLimpo(f.nome);
    const r = pessoa
      ? await supabase.from('pessoa').update(limpo).eq('id', pessoa.id).select().single()
      : await supabase.from('pessoa').insert(limpo).select().single();
    setSalvando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    toast(pessoa ? 'Cadastro atualizado.' : 'Pessoa cadastrada.');
    aoSalvar(r.data as Pessoa);
  }

  return (
    <Modal
      titulo={pessoa ? pessoa.nome : 'Nova pessoa'}
      aoFechar={aoFechar}
      rodape={
        <>
          <button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button>
          <button className="btn-primario" form="form-pessoa" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </>
      }
    >
      <form id="form-pessoa" className="stack" onSubmit={salvar}>
        <label className="campo">
          Nome
          <input value={f.nome} onChange={(e) => set('nome', e.target.value)} required autoFocus />
        </label>
        <fieldset>
          <legend>Papéis</legend>
          <div className="row" style={{ gap: 18 }}>
            <label className="check"><input type="checkbox" checked={f.eh_cliente} onChange={(e) => set('eh_cliente', e.target.checked)} /> Cliente</label>
            <label className="check"><input type="checkbox" checked={f.eh_prestador} onChange={(e) => set('eh_prestador', e.target.checked)} /> Parceiro/prestador</label>
            <label className="check"><input type="checkbox" checked={f.eh_fornecedor} onChange={(e) => set('eh_fornecedor', e.target.checked)} /> Fornecedor</label>
          </div>
        </fieldset>
        <div className="grid grid-2">
          <label className="campo">
            Telefone / WhatsApp
            <input type="tel" value={f.telefone} onChange={(e) => set('telefone', e.target.value)} placeholder="(21) 9…" />
          </label>
          <label className="campo">
            E-mail
            <input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
          </label>
        </div>
        {semelhantes.length > 0 && (
          <div className="aviso">
            <Icone nome="alerta" />
            <span>
              Possível cadastro repetido: {semelhantes.map((s) => `${s.nome} (${s.codigo})`).join(', ')}. Confira antes de salvar para não duplicar.
            </span>
          </div>
        )}
        {pessoa && f.eh_prestador && podeFinanceiro && <HistoricoParceiro pessoaId={pessoa.id} />}
        {pessoa && ehAdmin && !pessoa.nome.startsWith('Cadastro anonimizado') && (
          <details className="privacidade">
            <summary>Privacidade (LGPD)</summary>
            <p className="muted small">Se a pessoa pedir a exclusão dos dados pessoais, anonimize: nome, documento, telefone, e-mail, endereço e Pix saem do cadastro e do histórico, e os acessos ao portal são desativados. Propostas, contratos, contas e obras continuam guardados com os valores e datas, porque fazem parte da história da empresa e das obrigações fiscais.</p>
            <button type="button" className="btn-secundario" onClick={async () => {
              if (!window.confirm(`Anonimizar "${pessoa.nome}"? Não dá para desfazer.`)) return;
              const r = await supabase.rpc('anonimizar_pessoa', { p_pessoa: pessoa.id });
              if (r.error) return setErro(mensagemErro(r.error));
              toast('Cadastro anonimizado.');
              aoSalvar({ ...pessoa, nome: 'Cadastro anonimizado' });
            }}>Anonimizar cadastro</button>
          </details>
        )}
        {pessoa && aoExcluir && (
          <div className="zona-excluir"><span className="muted small">Cadastro criado por engano ou repetido? Excluir tira o cadastro e tudo ligado a ele (fica na lixeira para restaurar).</span><BotaoExcluir tabela="pessoa" id={pessoa.id} nome={pessoa.nome} aoExcluir={aoExcluir} /></div>
        )}
        {f.eh_prestador && (
          <label className="campo">
            Especialidade
            <input value={f.especialidade} onChange={(e) => set('especialidade', e.target.value)} placeholder="Pedreiro, eletricista, serralheiro…" />
          </label>
        )}
        <details className="avancado" open={Boolean(pessoa && (pessoa.documento || pessoa.endereco || pessoa.chave_pix || pessoa.observacoes))}>
          <summary>Mais dados</summary>
          <div className="stack" style={{ marginTop: 10 }}>
            <div className="grid grid-2">
              <label className="campo">
                Tipo
                <select value={f.tipo_pessoa} onChange={(e) => set('tipo_pessoa', e.target.value as 'fisica' | 'juridica')}>
                  <option value="fisica">Pessoa física</option>
                  <option value="juridica">Empresa</option>
                </select>
              </label>
              <label className="campo">
                {f.tipo_pessoa === 'juridica' ? 'CNPJ' : 'CPF'}
                <input value={f.documento} onChange={(e) => { set('documento', e.target.value); setNota(null); }} onBlur={() => set('documento', formatarDocumento(f.documento))} inputMode="numeric" />
                {aviso && <span className="small aviso-campo">{aviso}</span>}
                {f.tipo_pessoa === 'juridica' && cnpjValido(f.documento) && (
                  <button type="button" className="btn-link small" onClick={preencherCnpj} disabled={buscando !== null}>
                    {buscando === 'cnpj' ? 'Consultando a Receita…' : 'Preencher com os dados da Receita'}
                  </button>
                )}
              </label>
            </div>
            <label className="campo">
              Endereço
              <input value={f.endereco} onChange={(e) => { set('endereco', e.target.value); setNota(null); }} placeholder="Rua, número · bairro, cidade (ou digite só o CEP)" />
              {cepNoEndereco && digitos(f.endereco).length === 8 && (
                <button type="button" className="btn-link small" onClick={completarCep} disabled={buscando !== null}>
                  {buscando === 'cep' ? 'Buscando o CEP…' : 'Completar o endereço pelo CEP'}
                </button>
              )}
            </label>
            {nota && <p className="small muted" role="status" style={{ margin: 0 }}>{nota}</p>}
            <label className="campo">
              Chave PIX
              <input value={f.chave_pix} onChange={(e) => set('chave_pix', e.target.value)} />
            </label>
            <label className="campo">
              Observações
              <textarea value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} />
            </label>
            {pessoa && (
              <label className="check">
                <input type="checkbox" checked={f.arquivado} onChange={(e) => set('arquivado', e.target.checked)} /> Arquivar (some das listas, histórico preservado)
              </label>
            )}
          </div>
        </details>
        <Erro mensagem={erro} />
      </form>
    </Modal>
  );
}
