// Atualização rápida da obra, pensada para o celular no canteiro: escolher a etapa,
// dizer se começou, terminou ou só andou, escrever uma linha e tirar foto. Um toque
// grava a etapa, o diário e as fotos juntos.
import { useState } from 'react';
import { supabase, mensagemErro } from '../lib/supabase';
import { novaChave } from '../lib/consulta';
import { Erro, Modal, useToast } from './ui';
import { Icone } from './Icone';
import { enviarFotos } from '../pages/ObraRegistros';
import { hoje } from '../core/datas';

type EtapaRapida = { id: string; nome: string; estado: string };
type Acao = 'andou' | 'comecou' | 'terminou';
const FEITAS = ['executado', 'conferido', 'cancelado'];

/** Etapa que faz sentido sugerir: a em execução, senão a primeira por fazer. */
export function etapaSugerida(etapas: EtapaRapida[]): EtapaRapida | null {
  return etapas.find((e) => e.estado === 'em_execucao') ?? etapas.find((e) => !FEITAS.includes(e.estado)) ?? null;
}

/** Novo estado da etapa para a ação escolhida (null = não muda). */
export function estadoApos(acao: Acao, atual: string): string | null {
  if (acao === 'terminou') return 'executado';
  if (acao === 'comecou' || (acao === 'andou' && !['em_execucao', ...FEITAS].includes(atual))) return 'em_execucao';
  return null;
}

export function AtualizacaoRapida({ obraId, etapas, aoFechar, aoSalvar }: { obraId: string; etapas: EtapaRapida[]; aoFechar: () => void; aoSalvar: () => void }) {
  const toast = useToast();
  const abertas = etapas.filter((e) => !FEITAS.includes(e.estado));
  const sug = etapaSugerida(abertas);
  const [etapaId, setEtapaId] = useState(sug?.id ?? '');
  const [acao, setAcao] = useState<Acao>(sug?.estado === 'em_execucao' ? 'andou' : 'comecou');
  const [texto, setTexto] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const etapa = abertas.find((e) => e.id === etapaId) ?? null;

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro(null);
    if (!etapa && !texto.trim() && !fotos.length) return setErro('Escolha a etapa, escreva o que aconteceu ou tire uma foto.');
    setSalvando(true);
    try {
      const novo = etapa ? estadoApos(acao, etapa.estado) : null;
      if (etapa && novo) {
        const r = await supabase.from('etapa').update({ estado: novo }).eq('id', etapa.id);
        if (r.error) throw r.error;
      }
      const titulo = etapa ? `${etapa.nome}: ${acao === 'terminou' ? 'concluída' : acao === 'comecou' ? 'iniciada' : 'em andamento'}` : null;
      const id = novaChave();
      if (texto.trim() || fotos.length || titulo) {
        const r = await supabase.from('registro').insert({ id, obra_id: obraId, tipo: 'andamento', data: hoje(), etapa_id: etapa?.id ?? null, titulo, texto: texto.trim() || null });
        if (r.error) throw r.error;
      }
      if (fotos.length) await enviarFotos(obraId, fotos, { registro_id: id, etapa_id: etapa?.id ?? null, momento: acao === 'terminou' ? 'depois' : 'durante' });
      toast(`Obra atualizada${fotos.length ? ` com ${fotos.length} foto(s)` : ''}.`);
      aoSalvar();
    } catch (x) {
      setErro(mensagemErro(x));
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Atualizar a obra" aoFechar={aoFechar}
      rodape={<><button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" form="form-rapida" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button></>}>
      <form id="form-rapida" className="stack" onSubmit={salvar}>
        {abertas.length > 0 ? (
          <>
            <label className="campo">Etapa
              <select value={etapaId} onChange={(e) => { setEtapaId(e.target.value); const x = abertas.find((y) => y.id === e.target.value); setAcao(x?.estado === 'em_execucao' ? 'andou' : 'comecou'); }}>
                <option value="">Nenhuma (só anotar)</option>
                {abertas.map((e) => <option key={e.id} value={e.id}>{e.nome}{e.estado === 'em_execucao' ? ' · em andamento' : ''}</option>)}
              </select>
            </label>
            {etapa && (
              <div className="segmentado" role="group" aria-label="O que aconteceu">
                {etapa.estado !== 'em_execucao' && <button type="button" className={acao === 'comecou' ? 'ativo' : ''} onClick={() => setAcao('comecou')}>Começou</button>}
                {etapa.estado === 'em_execucao' && <button type="button" className={acao === 'andou' ? 'ativo' : ''} onClick={() => setAcao('andou')}>Andou</button>}
                <button type="button" className={acao === 'terminou' ? 'ativo' : ''} onClick={() => setAcao('terminou')}>Terminou</button>
              </div>
            )}
          </>
        ) : <p className="muted small" style={{ margin: 0 }}>Sem etapas em aberto no cronograma: a anotação vai direto para o diário.</p>}
        <label className="campo">O que aconteceu hoje<textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: concretagem da laje do 2º andar, equipe de 3 pessoas" /></label>
        <label className="btn-secundario" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}>
          <Icone nome="camera" /> {fotos.length ? `${fotos.length} foto(s)` : 'Tirar ou escolher fotos'}
          <input type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => setFotos([...fotos, ...Array.from(e.target.files ?? [])])} />
        </label>
        <Erro mensagem={erro} />
      </form>
    </Modal>
  );
}
