// Resposta do cliente, sem meio-termo: aceita ou não aceita.
// "Aceitou" registra o aceite feito por WhatsApp, telefone ou pessoalmente (mesmo efeito do botão do link).
// "Não aceita" arquiva a proposta com o motivo: nada é excluído e nenhum lembrete continua.
import { useState } from 'react';
import { supabase, mensagemErro } from '../lib/supabase';
import { Erro, Modal, useToast } from './ui';
import { Icone } from './Icone';
import { EscolherData } from './CicloObra';
import { formatarData, hoje } from '../core/datas';
import { MOTIVOS_NAO_ACEITA, COMO_ACEITOU } from '../core/situacaoProposta';
import type { Proposta } from '../lib/tipos';

export function RespostaCliente({ p, emitida, aoMudar }: { p: Proposta; emitida: boolean; aoMudar: () => void }) {
  const toast = useToast();
  const [modal, setModal] = useState<'aceite' | 'nao' | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function reabrir() {
    setErro(null);
    const r = await supabase.rpc('reabrir_proposta', { p_proposta: p.id });
    if (r.error) return setErro(mensagemErro(r.error));
    toast(r.data === 'enviada' ? 'Proposta reaberta. Para o cliente voltar a responder, envie de novo (o link anterior foi desativado).' : 'Proposta reaberta.');
    aoMudar();
  }

  if (p.tipo !== 'proposta' && p.tipo !== 'aditivo') return null;
  if (p.estado === 'aprovada' || p.estado === 'arquivada') return null;

  if (p.estado === 'recusada') {
    return (
      <div className="card resposta-cliente nao-aceita" style={{ marginBottom: 14 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div className="stack" style={{ gap: 4 }}>
            <span className="selo erro" style={{ alignSelf: 'flex-start' }}>Não aceita · arquivada{p.encerrada_em ? ` em ${formatarData(p.encerrada_em)}` : ''}</span>
            <b>{p.nao_aceita_motivo ?? 'Motivo não informado'}</b>
            {p.nao_aceita_detalhe && <span className="muted">{p.nao_aceita_detalhe}</span>}
            <span className="muted small">Fica guardada para consulta. Não gera lembrete, cobrança nem reserva na agenda, e o link do cliente foi desativado.</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn-secundario" onClick={() => setModal('nao')}><Icone nome="editar" /> Mudar o motivo</button>
            <button className="btn-secundario" onClick={reabrir}><Icone nome="desfazer" /> Reabrir</button>
          </div>
        </div>
        <Erro mensagem={erro} />
        {modal === 'nao' && <NaoAceita p={p} aoFechar={() => setModal(null)} aoSalvar={() => { setModal(null); aoMudar(); }} />}
      </div>
    );
  }

  return (
    <div className="card resposta-cliente" style={{ marginBottom: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <b>{emitida ? 'O cliente respondeu?' : 'Não vai seguir com esta proposta?'}</b>
          <div className="muted small">
            {emitida
              ? 'Se ele aceitou por WhatsApp, telefone ou pessoalmente, registre aqui. Se não aceitou, ela vai para o arquivo com o motivo e os lembretes param.'
              : 'Arquive com o motivo: ela fica guardada, sem lembretes.'}
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {emitida && <button className="btn-primario" onClick={() => setModal('aceite')}><Icone nome="check" /> Cliente aceitou</button>}
          <button className="btn-secundario" onClick={() => setModal('nao')}><Icone nome="fechar" /> Não aceita</button>
        </div>
      </div>
      <Erro mensagem={erro} />
      {modal === 'nao' && <NaoAceita p={p} aoFechar={() => setModal(null)} aoSalvar={() => { setModal(null); aoMudar(); }} />}
      {modal === 'aceite' && <RegistrarAceite p={p} aoFechar={() => setModal(null)} aoSalvar={() => { setModal(null); aoMudar(); }} />}
    </div>
  );
}

function NaoAceita({ p, aoFechar, aoSalvar }: { p: Proposta; aoFechar: () => void; aoSalvar: () => void }) {
  const toast = useToast();
  const inicial = p.nao_aceita_motivo && MOTIVOS_NAO_ACEITA.includes(p.nao_aceita_motivo) ? p.nao_aceita_motivo : '';
  const [motivo, setMotivo] = useState(inicial);
  const [detalhe, setDetalhe] = useState(p.nao_aceita_detalhe ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!motivo) return setErro('Escolha o motivo.');
    setErro(null); setSalvando(true);
    // Mudar o motivo de uma já arquivada: reabre e arquiva de novo, num passo só para quem usa.
    if (p.estado === 'recusada') {
      const r0 = await supabase.rpc('reabrir_proposta', { p_proposta: p.id });
      if (r0.error) { setSalvando(false); return setErro(mensagemErro(r0.error)); }
    }
    const r = await supabase.rpc('marcar_proposta_nao_aceita', { p_proposta: p.id, p_motivo: motivo, p_detalhe: detalhe.trim() || null });
    setSalvando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Proposta arquivada como não aceita. Os lembretes dela pararam.');
    aoSalvar();
  }
  return (
    <Modal titulo="Proposta não aceita" aoFechar={aoFechar}
      rodape={<><button className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" onClick={salvar} disabled={salvando || !motivo}>{salvando ? 'Arquivando…' : 'Arquivar como não aceita'}</button></>}>
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>{p.nome ?? `${p.codigo} · ${p.titulo}`}</p>
        <div className="campo">
          Por que não foi aceita?
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {MOTIVOS_NAO_ACEITA.map((m) => (
              <button key={m} type="button" className={`chip-link${motivo === m ? ' ativo' : ''}`} aria-pressed={motivo === m} onClick={() => setMotivo(m)}>{m}</button>
            ))}
          </div>
        </div>
        <label className="campo">O que o cliente disse <span className="muted small">(opcional, só para você)</span>
          <textarea rows={3} value={detalhe} onChange={(e) => setDetalhe(e.target.value)} placeholder="Ex.: achou caro, vai deixar para o ano que vem" />
        </label>
        <div className="aviso info"><Icone nome="alerta" /><span>A proposta não é excluída: vai para <b>Não aceitas</b>, com o motivo. Param os lembretes, a reserva na agenda sai e o link do cliente é desativado. Dá para reabrir quando quiser.</span></div>
        <Erro mensagem={erro} />
      </div>
    </Modal>
  );
}

function RegistrarAceite({ p, aoFechar, aoSalvar }: { p: Proposta; aoFechar: () => void; aoSalvar: () => void }) {
  const toast = useToast();
  const [como, setComo] = useState(COMO_ACEITOU[0]);
  const [data, setData] = useState(hoje());
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setErro(null); setSalvando(true);
    const r = await supabase.rpc('registrar_aceite_proposta', { p_proposta: p.id, p_como: como, p_data: data });
    setSalvando(false);
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Aceite registrado. O valor já entrou em A receber e o trabalho foi para a agenda.');
    aoSalvar();
  }
  return (
    <Modal titulo="Cliente aceitou a proposta" aoFechar={aoFechar}
      rodape={<><button className="btn-secundario" onClick={aoFechar}>Cancelar</button><button className="btn-primario" onClick={salvar} disabled={salvando}>{salvando ? 'Registrando…' : 'Registrar o aceite'}</button></>}>
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>{p.nome ?? `${p.codigo} · ${p.titulo}`} · vale a última versão emitida.</p>
        <div className="campo">
          Como aceitou?
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {COMO_ACEITOU.map((c) => <button key={c} type="button" className={`chip-link${como === c ? ' ativo' : ''}`} aria-pressed={como === c} onClick={() => setComo(c)}>{c}</button>)}
          </div>
        </div>
        <EscolherData rotulo="Aceitou em" valor={data} aoMudar={setData} max={hoje()} />
        <div className="aviso ok"><Icone nome="check" /><span>Mesmo efeito do aceite pelo link: o valor entra em A receber com as parcelas da proposta, o trabalho é criado e reservado na agenda.</span></div>
        <Erro mensagem={erro} />
      </div>
    </Modal>
  );
}
