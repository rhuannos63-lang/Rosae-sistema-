// Planejador de destinação: quanto do saldo em conta já tem dono.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, mensagemErro } from '../lib/supabase';
import { useConsulta, ok } from '../lib/consulta';
import { useAuth } from '../auth/AuthProvider';
import { Topo } from '../components/Layout';
import { Ajuda, CampoValor, Carregando, Erro, useToast } from '../components/ui';
import { Icone } from '../components/Icone';
import { doBanco, formatar, paraBanco, type Centavos } from '../core/dinheiro';
import { obrasSemCusto, type ObraCusto } from '../core/custoObra';
import { LancamentoForm } from './Financeiro';

type Plano = Record<string, string | number | boolean | null>;

export function Planejador() {
  const { ehAdmin } = useAuth();
  const { dados, erro, carregando, recarregar } = useConsulta(async () => ok(await supabase.rpc('planejador_destinacao')) as Plano, []);
  const semCusto = useConsulta(carregarObrasSemCusto, []);
  const [ajustar, setAjustar] = useState(false);
  const [custoDe, setCustoDe] = useState<ObraCusto | null>(null);
  if (carregando && !dados) return <Carregando />;
  if (erro || !dados) return <Erro mensagem={erro} />;
  const c = (k: string) => doBanco(dados[k] as string);
  const linhas: { rotulo: string; valor: number; ajuda: string; para?: string }[] = [
    { rotulo: 'Obrigações das obras', valor: c('obrigacoes_obras'), ajuda: 'Contas a pagar de obras já lançadas e ainda não pagas (materiais, parceiros, outros).', para: '/financeiro?tipo=pagar&situacao=abertas' },
    { rotulo: 'Combinado com parceiros e ainda não lançado', valor: c('contratado_nao_lancado'), ajuda: 'O que foi contratado com parceiros e ainda não virou conta a pagar. Continua sendo um compromisso.' },
    { rotulo: `Despesas da empresa nos próximos ${dados.horizonte_dias} dias`, valor: c('despesas_empresa'), ajuda: 'Contas da empresa (não de obra) que vencem no prazo configurado, incluindo vencidas.', para: '/financeiro?tipo=pagar&situacao=proximos' },
    { rotulo: dados.provisao_pct == null ? 'Provisão de tributos (não configurada)' : `Provisão de tributos (${String(dados.provisao_pct).replace('.', ',')}% do recebido no mês)`, valor: dados.provisao_tributos == null ? 0 : c('provisao_tributos'), ajuda: 'Percentual gerencial sobre o que entrou de clientes neste mês, descontando tributos já pagos no mês. Não é cálculo oficial de imposto.' },
    { rotulo: 'Reserva mínima', valor: c('reserva_minima'), ajuda: 'Valor que você definiu para sempre ficar em conta.' },
    { rotulo: 'Pró-labore planejado', valor: c('pro_labore'), ajuda: 'O que você planeja retirar como pró-labore neste mês.' },
  ];
  const disp = c('disponivel');
  return (
    <>
      <Topo titulo="Planejador de destinação" sub="Quanto do dinheiro em conta está livre depois dos compromissos." />
      {!dados.configurado && !ajustar && (
        <div className="aviso" style={{ marginBottom: 14 }}>
          <span><b>O disponível está otimista:</b> faltam a provisão de impostos, a reserva mínima ou o pró-labore. Sem eles, o saldo inteiro parece livre. {ehAdmin && <button className="btn-link" onClick={() => setAjustar(true)}>Definir agora</button>}</span>
        </div>
      )}
      {ajustar && ehAdmin && <AjustarPlanejador aoFechar={() => setAjustar(false)} aoSalvar={() => { setAjustar(false); recarregar(); }} />}
      {(semCusto.dados?.length ?? 0) > 0 && (
        <div className="aviso" style={{ marginBottom: 14 }}>
          <Icone nome="alerta" />
          <div>
            <b>Obra de campo sem nenhum custo lançado</b>: o resultado dela aparece como 100% de margem, o que não é real. Lance material, mão de obra e parceiros conforme acontecem.
            <ul className="lista-simples" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {semCusto.dados!.map((o) => (
                <li key={o.id}><Link to={`/obras/${o.id}?aba=financeiro`}>{o.codigo} · {o.nome}</Link> <button className="btn-link" onClick={() => setCustoDe(o)}>Lançar custo</button></li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {custoDe && <LancamentoForm tipo="pagar" padrao={{ escopo: 'obra', obra_id: custoDe.id }} aoFechar={() => setCustoDe(null)} aoSalvar={() => { setCustoDe(null); recarregar(); semCusto.recarregar(); }} />}
      <div className="grid grid-2">
        <div className="card">
          <div className="destino linha-saldo"><span>Saldo nas contas hoje</span><b className="num">{formatar(c('saldo_contas'))}</b></div>
          {linhas.map((l) => (
            <div key={l.rotulo} className="destino">
              <span>− {l.para ? <Link to={l.para}>{l.rotulo}</Link> : l.rotulo} <Ajuda>{l.ajuda}</Ajuda></span>
              <span className="num">{formatar(l.valor)}</span>
            </div>
          ))}
          <div className="destino linha-total">
            <span>= Disponível sugerido</span>
            <b className="num" style={{ color: disp < 0 ? 'var(--desfavoravel)' : 'var(--favoravel)' }}>{formatar(disp)}</b>
          </div>
        </div>
        <div className="stack">
          {disp < 0 ? (
            <div className="aviso erro"><span><b>Atenção:</b> os compromissos são maiores que o saldo em {formatar(-disp)}. Antes de qualquer retirada, priorize recebimentos e renegocie vencimentos.</span></div>
          ) : (
            <div className="aviso ok"><span>Pelos compromissos registrados, {formatar(disp)} estão livres. Retiradas além do pró-labore são decisão sua, de preferência com apoio do contador.</span></div>
          )}
          {ehAdmin && dados.configurado && !ajustar && <button className="btn-link" style={{ alignSelf: 'flex-start' }} onClick={() => setAjustar(true)}><Icone nome="editar" /> Ajustar impostos, reserva e pró-labore</button>}
          <div className="card">
            <h3>Para considerar</h3>
            <ul className="small" style={{ paddingLeft: 18, margin: '6px 0 0' }}>
              <li>Ainda a receber de clientes: <b>{formatar(c('a_receber'))}</b>. Não entra no disponível até ser recebido.</li>
              <li>Dinheiro recebido de uma obra não deveria cobrir o déficit de outra sem você saber: confira o resultado por obra.</li>
              <li>Transferências entre suas contas não mudam este cálculo.</li>
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}

async function carregarObrasSemCusto(): Promise<ObraCusto[]> {
  const [o, l, c] = await Promise.all([
    supabase.from('obra').select('id, codigo, nome, status, modo').eq('arquivado', false).in('status', ['contratada', 'em_execucao', 'concluida_fisicamente']),
    supabase.from('lancamento').select('obra_id').eq('tipo', 'pagar').eq('cancelado', false).not('obra_id', 'is', null),
    supabase.from('contratacao').select('obra_id').neq('estado', 'cancelada'),
  ]);
  const comCusto = new Set([...(ok(l) as { obra_id: string }[]), ...(ok(c) as { obra_id: string }[])].map((x) => x.obra_id));
  return obrasSemCusto(ok(o) as ObraCusto[], comCusto);
}

/** Os três números que deixam o "disponível" honesto, ajustados aqui mesmo. */
function AjustarPlanejador({ aoFechar, aoSalvar }: { aoFechar: () => void; aoSalvar: () => void }) {
  const toast = useToast();
  const emp = useConsulta(async () => ok(await supabase.from('empresa').select('id, provisao_impostos_pct, reserva_minima, pro_labore_planejado').maybeSingle()) as
    { id: string; provisao_impostos_pct: string | null; reserva_minima: string | null; pro_labore_planejado: string | null } | null, []);
  const [imp, setImp] = useState<string | undefined>();
  const [res, setRes] = useState<Centavos | null | undefined>();
  const [pro, setPro] = useState<Centavos | null | undefined>();
  const [erro, setErro] = useState<string | null>(null);
  const e = emp.dados;
  if (!e) return emp.carregando ? <Carregando /> : <Erro mensagem={emp.erro} />;
  const vImp = imp ?? (e.provisao_impostos_pct == null ? '' : String(e.provisao_impostos_pct).replace('.', ','));
  const vRes = res === undefined ? (e.reserva_minima == null ? null : doBanco(e.reserva_minima)) : res;
  const vPro = pro === undefined ? (e.pro_labore_planejado == null ? null : doBanco(e.pro_labore_planejado)) : pro;
  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    const pct = vImp.trim() === '' ? null : Number(vImp.replace(',', '.'));
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 40)) return setErro('Provisão de impostos entre 0 e 40%.');
    const r = await supabase.from('empresa').update({
      provisao_impostos_pct: pct, reserva_minima: vRes === null ? null : paraBanco(vRes), pro_labore_planejado: vPro === null ? null : paraBanco(vPro),
    }).eq('id', e!.id);
    if (r.error) return setErro(mensagemErro(r.error));
    toast('Planejador ajustado.');
    aoSalvar();
  }
  return (
    <form className="card stack" style={{ marginBottom: 14 }} onSubmit={salvar}>
      <h3 style={{ margin: 0 }}>O que separar antes de considerar o dinheiro livre</h3>
      <div className="grid grid-3">
        <label className="campo"><span>Impostos (% do que entra) <Ajuda>Estimativa gerencial. No Simples Nacional, serviços de engenharia costumam começar perto de 6% (Anexo III, com fator R) e podem chegar a 15,5% (Anexo V). Confirme com o contador.</Ajuda></span>
          <input inputMode="decimal" value={vImp} onChange={(x) => setImp(x.target.value)} placeholder="ex.: 6" />
          <span className="row" style={{ gap: 6 }}>{['6', '11,2', '15,5'].map((v) => <button key={v} type="button" className={`chip-link${vImp === v ? ' ativo' : ''}`} onClick={() => setImp(v)}>{v}%</button>)}</span>
        </label>
        <label className="campo">Reserva mínima<span className="dica">Sempre fica em conta</span><CampoValor valor={vRes} aoMudar={setRes} /></label>
        <label className="campo">Pró-labore do mês<span className="dica">O que você pretende retirar</span><CampoValor valor={vPro} aoMudar={setPro} /></label>
      </div>
      <Erro mensagem={erro} />
      <div className="row"><button className="btn-primario">Salvar</button><button type="button" className="btn-link" onClick={aoFechar}>Cancelar</button></div>
    </form>
  );
}
