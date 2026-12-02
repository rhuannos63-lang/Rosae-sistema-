// Orçamento na visita: dite ou escreva o que viu no local (e, se quiser, fotografe o croqui).
// A IA preenche as perguntas do orçamento; sem IA ligada, uma leitura local pega o básico.
// Nada é gravado aqui: as respostas entram no formulário para você conferir.
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Icone } from './Icone';
import { camposDe, respostasPadrao, DEFINICOES, type Respostas, type TipoServico } from '../core/orcamento';
import { descreverCampos, juntarRespostas, lerAnotacoes, validarRespostas } from '../core/visita';

type Reconhecimento = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
const Reconhecedor = (): (new () => Reconhecimento) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => Reconhecimento; webkitSpeechRecognition?: new () => Reconhecimento };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

async function fotoBase64(arquivo: File): Promise<{ mime: string; base64: string }> {
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return { mime: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.8).split(',')[1] };
}

export function AnotacoesVisita({ tipo, respostas, aoPreencher, aoContexto }: {
  tipo: TipoServico; respostas: Respostas;
  aoPreencher: (r: Respostas) => void; aoContexto?: (c: { necessidade?: string; local?: string }) => void;
}) {
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState<File | null>(null);
  const [ouvindo, setOuvindo] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [resultado, setResultado] = useState<{ campos: string[]; incertos: string[]; ia: boolean } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const rec = useRef<Reconhecimento | null>(null);
  const podeDitar = Reconhecedor() !== null;
  useEffect(() => () => rec.current?.stop(), []);

  function ditar() {
    if (ouvindo) { rec.current?.stop(); return; }
    const R = Reconhecedor();
    if (!R) return;
    const r = new R();
    r.lang = 'pt-BR'; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => {
      let novo = '';
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) novo += e.results[i][0].transcript;
      if (novo.trim()) setTexto((t) => `${t}${t && !/\s$/.test(t) ? ' ' : ''}${novo.trim()}.`);
    };
    r.onend = () => setOuvindo(false);
    r.onerror = () => setOuvindo(false);
    rec.current = r; r.start(); setOuvindo(true);
  }

  async function preencher() {
    setErro(null); setResultado(null);
    if (!texto.trim() && !foto) return setErro('Escreva, dite ou fotografe as anotações da visita.');
    setLendo(true);
    const campos = camposDe(tipo);
    const padrao = respostasPadrao(tipo);
    let lidas: Respostas = {}; let incertos: string[] = []; let ia = false;
    try {
      const imagem = foto ? await fotoBase64(foto) : null;
      const { data, error } = await supabase.functions.invoke('assistente', { body: { acao: 'ler_visita', servico: DEFINICOES[tipo].nome, campos: descreverCampos(campos), texto, imagem } });
      if (!error && data?.leitura) {
        const l = data.leitura as { respostas?: unknown; necessidade?: string; local?: string; incertos?: string[] };
        lidas = validarRespostas(l.respostas, campos);
        incertos = Array.isArray(l.incertos) ? l.incertos.filter((x) => typeof x === 'string').slice(0, 8) : [];
        aoContexto?.({ necessidade: typeof l.necessidade === 'string' ? l.necessidade : undefined, local: typeof l.local === 'string' ? l.local : undefined });
        ia = true;
      }
    } catch { /* sem rede ou IA desligada: segue com a leitura local */ }
    // A leitura local sempre completa o básico (e é tudo o que há quando a IA está desligada).
    const local = lerAnotacoes(texto, campos);
    for (const [k, v] of Object.entries(local)) if (!(k in lidas)) lidas[k] = v;
    const { respostas: novas, preenchidos } = juntarRespostas(respostas, lidas, padrao);
    aoPreencher(novas);
    const rot = new Map(campos.map((c) => [c.id, c.rotulo]));
    setResultado({ campos: preenchidos.map((k) => rot.get(k) ?? k), incertos, ia });
    setLendo(false);
  }

  return (
    <div className="card visita">
      <div className="visita-cab">
        <span className="visita-icone"><Icone nome="varinha" /></span>
        <div><h2>Anotações da visita</h2><p className="muted small">Fale ou escreva o que viu: medidas, andares, estrutura, acesso, prazo. O orçamento se preenche sozinho e você confere.</p></div>
      </div>
      <textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: Casa térreo + 1, uns 180 m², laje maciça, escada em L, piscina no fundo. Terreno em declive. Cliente quer começar em 30 dias." aria-label="Anotações da visita" />
      <div className="visita-acoes">
        {podeDitar && <button type="button" className={`btn-secundario${ouvindo ? ' gravando' : ''}`} onClick={ditar}><Icone nome="mensagem" /> {ouvindo ? 'Parar de ouvir' : 'Ditar'}</button>}
        <label className="btn-secundario"><Icone nome="camera" /> {foto ? 'Trocar foto' : 'Foto do croqui'}<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => setFoto(e.target.files?.[0] ?? null)} /></label>
        {foto && <span className="small muted">{foto.name} <button type="button" className="btn-link" onClick={() => setFoto(null)}>tirar</button></span>}
        <span className="spacer" />
        <button type="button" className="btn-primario" disabled={lendo} onClick={preencher}><Icone nome="varinha" /> {lendo ? 'Lendo…' : 'Preencher o orçamento'}</button>
      </div>
      {erro && <p className="small desfavoravel" style={{ margin: 0 }}>{erro}</p>}
      {resultado && (
        <div className={`aviso ${resultado.campos.length ? 'ok' : 'info'}`}>
          <span>
            {resultado.campos.length ? <>Preenchido{resultado.ia ? ' pela IA' : ''}: <b>{resultado.campos.join(', ')}</b>. Confira abaixo.</> : 'Nada novo para preencher com essas anotações. O que você já tinha escrito no formulário foi mantido.'}
            {!resultado.ia && <> Leitura simples, sem IA (ligue a IA em Empresa › Assistente IA para entender mais coisas).</>}
            {resultado.incertos.length > 0 && <><br />Confira: {resultado.incertos.join('; ')}.</>}
          </span>
        </div>
      )}
    </div>
  );
}
