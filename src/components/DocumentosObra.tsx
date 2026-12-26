// Documentos da obra numa tela só: contrato, ART, projeto, laudo, arquivos entregues ao
// cliente, medições, fichas e fotos. Junta o que já está guardado em cada aba (nada é
// copiado) e permite enviar um documento solto (ex.: ART paga, contrato assinado escaneado).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, mensagemErro } from '../lib/supabase';
import { useConsulta, ok, novaChave } from '../lib/consulta';
import { urlAssinada } from '../lib/arquivos';
import { formatarData } from '../core/datas';
import { Carregando, Erro, Modal, Vazio, useToast } from './ui';
import { Icone } from './Icone';

export const NATUREZA_DOC: Record<string, string> = {
  art: 'ART', projeto: 'Projeto', laudo: 'Laudo', memorial: 'Memorial', contrato: 'Contrato assinado',
  nota_fiscal: 'Nota fiscal', recibo: 'Recibo', comprovante: 'Comprovante', outro: 'Outro',
};
const ENVIAVEIS = ['art', 'contrato', 'projeto', 'laudo', 'memorial', 'outro'];
const ESTADO_CONTRATO: Record<string, string> = { rascunho: 'rascunho', emitido: 'aguardando assinatura', assinado: 'assinado', cancelado: 'cancelado' };

type Arquivo = { id: string; caminho: string; nome_original: string; natureza: string; criado_em: string; tamanho: number | null };
type Entrega = { id: string; titulo: string; criado_em: string; arquivos: { id: string; caminho: string; nome: string }[] };
type Dados = {
  contratos: { id: string; codigo: string; estado: string; assinado_em: string | null; criado_em: string }[];
  arquivos: Arquivo[]; entregas: Entrega[];
  medicoes: { estado: string }[]; fichas: number; fotos: number;
};

/** Ordem de exibição: o que mais se procura primeiro (ART e contrato). */
export function ordenarDocumentos<T extends { natureza: string; criado_em: string }>(lista: T[]): T[] {
  const ordem = ['art', 'contrato', 'projeto', 'laudo', 'memorial'];
  const pos = (n: string) => { const i = ordem.indexOf(n); return i < 0 ? ordem.length : i; };
  return [...lista].sort((a, b) => pos(a.natureza) - pos(b.natureza) || b.criado_em.localeCompare(a.criado_em));
}

export function DocumentosObra({ obraId }: { obraId: string }) {
  const [enviar, setEnviar] = useState(false);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [erroAbrir, setErroAbrir] = useState<string | null>(null);
  const { dados, erro, carregando, recarregar } = useConsulta(async (): Promise<Dados> => {
    const [c, a, e, m, f, fo] = await Promise.all([
      supabase.from('contrato').select('id, codigo, estado, assinado_em, criado_em').eq('obra_id', obraId).order('criado_em', { ascending: false }),
      supabase.from('arquivo').select('id, caminho, nome_original, natureza, criado_em, tamanho').eq('obra_id', obraId).order('criado_em', { ascending: false }),
      supabase.from('entrega').select('id, titulo, criado_em, arquivos:entrega_arquivo(id, caminho, nome)').eq('obra_id', obraId).order('criado_em', { ascending: false }),
      supabase.from('medicao').select('estado').eq('obra_id', obraId),
      supabase.from('ficha').select('id', { count: 'exact', head: true }).eq('obra_id', obraId).neq('estado', 'substituida'),
      supabase.from('foto').select('id', { count: 'exact', head: true }).eq('obra_id', obraId),
    ]);
    return {
      contratos: ok(c) ?? [], arquivos: (ok(a) ?? []) as Arquivo[], entregas: (ok(e) ?? []) as Entrega[], medicoes: ok(m) ?? [],
      fichas: f.count ?? 0, fotos: fo.count ?? 0,
    };
  }, [obraId]);

  async function abrir(caminho: string) {
    setErroAbrir(null);
    setAbrindo(caminho);
    const url = await urlAssinada(caminho, 600);
    setAbrindo(null);
    if (!url) return setErroAbrir('Não foi possível abrir o arquivo agora. Tente de novo em instantes.');
    window.open(url, '_blank', 'noopener');
  }

  if (carregando && !dados) return <Carregando />;
  if (erro) return <Erro mensagem={erro} />;
  if (!dados) return null;
  const contrato = dados.contratos.find((c) => c.estado !== 'cancelado') ?? null;
  const temArt = dados.arquivos.some((a) => a.natureza === 'art') || dados.entregas.some((e) => e.arquivos.some((x) => /\bart\b/i.test(x.nome)));
  const medAprov = dados.medicoes.filter((m) => m.estado === 'aprovada').length;
  const arquivos = ordenarDocumentos(dados.arquivos);

  return (
    <div className="stack">
      <div className="doc-resumo">
        <Link to="?aba=contrato" className="doc-cartao">
          <span className="doc-cartao-rot">Contrato</span>
          <b>{contrato ? contrato.codigo : 'Não gerado'}</b>
          <span className={`selo ${contrato?.estado === 'assinado' ? 'ok' : contrato ? 'alerta' : 'neutro'}`}>{contrato ? ESTADO_CONTRATO[contrato.estado] : 'pendente'}</span>
        </Link>
        <div className="doc-cartao">
          <span className="doc-cartao-rot">ART</span>
          <b>{temArt ? 'Guardada' : 'Não enviada'}</b>
          <span className={`selo ${temArt ? 'ok' : 'alerta'}`}>{temArt ? 'ok' : 'enviar'}</span>
        </div>
        <Link to="?aba=medicoes" className="doc-cartao"><span className="doc-cartao-rot">Medições</span><b>{dados.medicoes.length}</b><span className="muted small">{medAprov} aprovada(s)</span></Link>
        <Link to="?aba=fichas" className="doc-cartao"><span className="doc-cartao-rot">Fichas</span><b>{dados.fichas}</b><span className="muted small">em vigor</span></Link>
        <Link to="?aba=diario" className="doc-cartao"><span className="doc-cartao-rot">Fotos</span><b>{dados.fotos}</b><span className="muted small">no diário</span></Link>
      </div>

      <div className="card">
        <div className="card-titulo">
          <div><h2>Arquivos da obra</h2><div className="sub">ART, contrato assinado, projeto, laudo e o que mais for guardado aqui.</div></div>
          <button className="btn-primario" onClick={() => setEnviar(true)}><Icone nome="mais" /> Enviar documento</button>
        </div>
        <Erro mensagem={erroAbrir} />
        {arquivos.length === 0 && dados.entregas.length === 0 && !contrato ? (
          <Vazio titulo="Nenhum documento guardado ainda"><p>Envie a ART, o contrato assinado ou o projeto. Fica guardado por 10 anos com o resto da obra.</p></Vazio>
        ) : (
          <ul className="doc-lista">
            {contrato && (
              <li>
                <span className="selo neutro">Contrato</span>
                <span className="doc-nome">{contrato.codigo} · {ESTADO_CONTRATO[contrato.estado]}{contrato.assinado_em ? ` em ${formatarData(contrato.assinado_em.slice(0, 10))}` : ''}</span>
                <a className="btn-link" href={`/contratos/${contrato.id}/imprimir`} target="_blank" rel="noreferrer">Abrir</a>
              </li>
            )}
            {arquivos.map((a) => (
              <li key={a.id}>
                <span className={`selo ${a.natureza === 'art' ? 'ok' : 'neutro'}`}>{NATUREZA_DOC[a.natureza] ?? a.natureza}</span>
                <span className="doc-nome">{a.nome_original}<span className="muted small"> · {formatarData(a.criado_em.slice(0, 10))}</span></span>
                <button className="btn-link" disabled={abrindo === a.caminho} onClick={() => abrir(a.caminho)}>{abrindo === a.caminho ? 'Abrindo…' : 'Abrir'}</button>
              </li>
            ))}
            {dados.entregas.flatMap((e) => e.arquivos.map((x) => (
              <li key={x.id}>
                <span className="selo info">Entregue</span>
                <span className="doc-nome">{x.nome}<span className="muted small"> · {e.titulo} · {formatarData(e.criado_em.slice(0, 10))}</span></span>
                <button className="btn-link" disabled={abrindo === x.caminho} onClick={() => abrir(x.caminho)}>{abrindo === x.caminho ? 'Abrindo…' : 'Abrir'}</button>
              </li>
            )))}
          </ul>
        )}
      </div>
      {enviar && <EnviarDocumento obraId={obraId} aoFechar={() => setEnviar(false)} aoSalvar={() => { setEnviar(false); recarregar(); }} />}
    </div>
  );
}

function EnviarDocumento({ obraId, aoFechar, aoSalvar }: { obraId: string; aoFechar: () => void; aoSalvar: () => void }) {
  const toast = useToast();
  const [natureza, setNatureza] = useState('art');
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro(null);
    if (!arquivos.length) return setErro('Escolha o arquivo.');
    if (arquivos.some((a) => a.size > 25 * 1024 * 1024)) return setErro('Cada arquivo pode ter até 25 MB.');
    setSalvando(true);
    try {
      for (const a of arquivos) {
        const limpo = a.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').slice(-80);
        const caminho = `obras/${obraId}/documentos/${novaChave()}-${limpo}`;
        const up = await supabase.storage.from('documentos').upload(caminho, a, { contentType: a.type || 'application/octet-stream', upsert: false });
        if (up.error) throw up.error;
        const r = await supabase.from('arquivo').insert({ caminho, nome_original: a.name, mime: a.type || null, tamanho: a.size, natureza, obra_id: obraId });
        if (r.error) throw r.error;
      }
      toast(arquivos.length > 1 ? `${arquivos.length} documentos guardados.` : 'Documento guardado.');
      aoSalvar();
    } catch (x) {
      setErro(mensagemErro(x));
      setSalvando(false);
    }
  }
  return (
    <Modal titulo="Enviar documento da obra" aoFechar={aoFechar}
      rodape={<><button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" form="form-doc" disabled={salvando}>{salvando ? 'Enviando…' : 'Guardar'}</button></>}>
      <form id="form-doc" className="stack" onSubmit={salvar}>
        <div className="campo">O que é
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {ENVIAVEIS.map((n) => <button key={n} type="button" className={`chip-link${natureza === n ? ' ativo' : ''}`} onClick={() => setNatureza(n)}>{NATUREZA_DOC[n]}</button>)}
          </div>
        </div>
        <label className="campo">Arquivo (PDF, imagem ou outro)
          <input type="file" multiple accept=".pdf,image/*,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.zip" onChange={(e) => setArquivos(Array.from(e.target.files ?? []))} />
        </label>
        <Erro mensagem={erro} />
      </form>
    </Modal>
  );
}
