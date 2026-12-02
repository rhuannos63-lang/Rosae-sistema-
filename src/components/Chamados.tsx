// Chamados de obra (pendências): definir a próxima ação, registrar o que foi feito e dizer
// se resolveu. Cada tentativa fica no histórico do chamado; nada é apagado.
import { useState } from 'react';
import { supabase, mensagemErro } from '../lib/supabase';
import { useConsulta, ok } from '../lib/consulta';
import { Erro, Modal, useToast } from './ui';
import { Icone } from './Icone';
import { formatarData, formatarDataHora } from '../core/datas';
import type { Pendencia } from '../lib/tipos';

export type Andamento = { id: number; feito: string; resolveu: boolean; proxima_acao: string | null; criado_em: string };

/** Histórico de tentativas do chamado, da mais nova para a mais antiga. */
export function HistoricoChamado({ id }: { id: string }) {
  const { dados } = useConsulta(async () => ok(await supabase.from('pendencia_andamento').select('id, feito, resolveu, proxima_acao, criado_em').eq('pendencia_id', id).order('criado_em', { ascending: false })) as Andamento[], [id]);
  if (!dados?.length) return null;
  return (
    <ol className="chamado-historico">
      {dados.map((a) => (
        <li key={a.id} className={a.resolveu ? 'resolveu' : ''}>
          <span className="muted small">{formatarDataHora(a.criado_em)} · {a.resolveu ? 'Resolveu' : 'Não resolveu'}</span>
          <span>{a.feito}</span>
          {a.proxima_acao && <span className="small">Próxima ação: {a.proxima_acao}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Janela "Registrar": o que foi feito, resolveu ou não, e a próxima ação quando não resolveu. */
export function RegistrarChamado({ chamado, aoFechar, aoSalvar }: { chamado: Pick<Pendencia, 'id' | 'titulo' | 'prazo'> & { acao?: string | null }; aoFechar: () => void; aoSalvar: () => void }) {
  const toast = useToast();
  const [feito, setFeito] = useState('');
  const [resolveu, setResolveu] = useState<boolean | null>(null);
  const [acao, setAcao] = useState(chamado.acao ?? '');
  const [prazo, setPrazo] = useState(chamado.prazo ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!feito.trim()) return setErro('Conte em poucas palavras o que foi feito.');
    if (resolveu === null) return setErro('Diga se resolveu ou não.');
    setSalvando(true);
    const r = await supabase.rpc('chamado_registrar', { p_id: chamado.id, p_feito: feito.trim(), p_resolveu: resolveu, p_proxima_acao: resolveu ? null : acao.trim() || null, p_prazo: resolveu ? null : prazo || null });
    setSalvando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    toast(resolveu ? 'Chamado resolvido.' : 'Registrado. O chamado continua aberto.');
    aoSalvar();
  }
  return (
    <Modal titulo={chamado.titulo} aoFechar={aoFechar}
      rodape={<><button type="button" className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" form="form-chamado" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button></>}>
      <form id="form-chamado" className="stack" onSubmit={salvar}>
        {chamado.acao && <p className="small" style={{ margin: 0 }}>Ação combinada: <b>{chamado.acao}</b>{chamado.prazo && <span className="muted"> · até {formatarData(chamado.prazo)}</span>}</p>}
        <label className="campo">O que foi feito<textarea rows={3} value={feito} onChange={(e) => setFeito(e.target.value)} placeholder="Ex.: trocamos o registro e testamos a pressão" autoFocus /></label>
        <div className="campo">
          <span>Resolveu?</span>
          <div className="segmentado" role="group" aria-label="Resolveu?">
            <button type="button" className={resolveu === true ? 'ativo' : ''} onClick={() => setResolveu(true)}><Icone nome="check" /> Sim, resolvido</button>
            <button type="button" className={resolveu === false ? 'ativo' : ''} onClick={() => setResolveu(false)}>Ainda não</button>
          </div>
        </div>
        {resolveu === false && (
          <div className="grid grid-2">
            <label className="campo">Próxima ação<input value={acao} onChange={(e) => setAcao(e.target.value)} placeholder="O que vai ser feito agora" /></label>
            <label className="campo">Novo prazo<input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></label>
          </div>
        )}
        <Erro mensagem={erro} />
        <HistoricoChamado id={chamado.id} />
      </form>
    </Modal>
  );
}
