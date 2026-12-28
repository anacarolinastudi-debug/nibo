import React, { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Check, Copy, ExternalLink, Pencil, Plus, Power, RefreshCw, Trash2, X } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import FirmHeader from '../components/FirmHeader';
import NiboRail from '../components/NiboRail';
import ContentMenuLink from '../components/ContentMenuLink';
import { ACTIVITIES, MEI_DAS_ESTIMATE, REGIMES, simplesRate } from '../utils/pricing';

// Empresas da calculadora de precificação: o escritório define os tributos e
// manda o link; o cliente preenche e os dados ficam salvos no sistema.
const FROM_CLIENT = { MEI: 'mei', SIMPLES_NACIONAL: 'simples', LUCRO_PRESUMIDO: 'presumido' };
const regimeLabel = id => REGIMES.find(item => item.id === id)?.label || id;
const linkOf = company => `${window.location.origin}/minha-precificacao/${company.token}`;
const when = value => value ? new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Cuiaba', dateStyle: 'short', timeStyle: 'short' }) : null;
const brl = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const errorText = (error, fallback) => error.response?.data?.error || fallback;
// Cadastros antigos guardavam a receita de 12 meses: mostra a alíquota equivalente.
function currentRate(config) {
  if (config.simplesRate !== undefined) return config.simplesRate;
  return Math.round(simplesRate(config.revenue12, ACTIVITIES.find(item => item.id === config.activityId).annex).effective * 1000000) / 10000;
}
function taxDetail(config) {
  if (config.regime === 'mei') return `DAS ${brl(config.meiDas)}`;
  if (config.regime === 'presumido') return `ICMS ${config.icms.toLocaleString('pt-BR')}%`;
  return `Alíquota ${currentRate(config).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%`;
}

export default function PricingCompanies() {
  const { user } = useAuth();
  if (!['ADMIN', 'ACCOUNTANT'].includes(user?.role)) return <Navigate to="/" replace />;
  return <Hub />;
}

function Hub() {
  const [companies, setCompanies] = useState(null);
  const [clients, setClients] = useState([]);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [copied, setCopied] = useState('');
  const load = useCallback(async () => {
    try { setCompanies((await api.get('/pricing/companies')).data); setNotice(''); }
    catch (error) { setCompanies(current => current || []); setNotice(errorText(error, 'Não foi possível carregar as empresas.')); }
  }, []);
  useEffect(() => {
    load();
    api.get('/clients').then(({ data }) => setClients(data.filter(client => client.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))).catch(() => {});
  }, [load]);
  const put = company => setCompanies(list => [...list.filter(item => item.id !== company.id), company].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
  async function act(run, fallback) { try { setNotice(''); await run(); } catch (error) { setNotice(errorText(error, fallback)); } }
  async function copy(company) {
    try { await navigator.clipboard.writeText(linkOf(company)); setCopied(company.id); window.setTimeout(() => setCopied(''), 2500); }
    catch { window.prompt('Copie o link do cliente:', linkOf(company)); }
  }
  const toggle = company => {
    if (company.active && !window.confirm(`Desativar o link de ${company.name}? O cliente não consegue mais abrir, e os dados continuam salvos.`)) return;
    act(async () => put((await api.patch(`/pricing/companies/${company.id}/active`, { active: !company.active })).data), 'Não foi possível alterar o link.');
  };
  const renew = company => {
    if (!window.confirm(`Trocar o link de ${company.name}? O link atual para de funcionar e você precisa enviar o novo ao cliente. Os dados continuam salvos.`)) return;
    act(async () => put((await api.post(`/pricing/companies/${company.id}/new-link`)).data), 'Não foi possível trocar o link.');
  };
  const remove = company => {
    if (!window.confirm(`Excluir ${company.name} da precificação? Tudo o que o cliente preencheu será apagado e não dá para desfazer.`)) return;
    act(async () => { await api.delete(`/pricing/companies/${company.id}`); setCompanies(list => list.filter(item => item.id !== company.id)); }, 'Não foi possível excluir.');
  };
  const icon = 'inline-flex h-8 w-8 items-center justify-center rounded border text-[#52616b] hover:bg-[#f4f7fb]';

  return <div className="min-h-screen bg-white text-[#3f4548]">
    <NiboRail />
    <aside className="fixed inset-y-0 left-[46px] hidden w-[236px] flex-col border-r bg-[#f4f7fb] xl:flex">
      <div className="flex h-[58px] items-center border-b px-5 text-xl">Contador</div>
      <nav aria-label="Menu do escritorio" className="overflow-y-auto p-5 text-sm text-[#68737a]">
        <p className="mb-4 text-xs">OPERACAO</p>
        {[['/', 'Obrigacoes'], ['/demandas', 'Tarefas & Processos'], ['/relacionamento', 'Relacionamento'], ['/financeiro', 'Financeiro']].map(([to, label]) => <Link key={to} to={to} className="mb-4 block px-3 py-2">{label}</Link>)}
        <ContentMenuLink /><Link to="/clientes" className="block px-3 py-2">Clientes</Link><Link to="/configuracoes" className="block px-3 py-2">Configuracoes</Link>
      </nav>
    </aside>
    <main className="ml-[46px] flex min-h-screen min-w-0 flex-col xl:ml-[282px]">
      <FirmHeader />
      <section className="min-w-0 flex-1 p-3 md:p-6">
        <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link to="/" className="mb-2 inline-block text-sm text-[#16829b] xl:hidden">Voltar para obrigacoes</Link>
            <h1 className="text-2xl font-semibold">Precificação</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#68737a]">Cadastre a empresa, configure os tributos e envie o link ao cliente. Ele preenche faturamento, despesas e produtos, e tudo fica salvo.</p>
          </div>
          <button type="button" onClick={() => setEditing({})} className="inline-flex items-center gap-2 rounded bg-[#2693d2] px-3 py-2 text-sm text-white"><Plus size={16} aria-hidden="true" /> Nova empresa</button>
        </header>
        {notice && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{notice}</p>}
        {!companies ? <p role="status" className="text-sm text-[#68737a]">Carregando…</p> : !companies.length ? <p className="rounded border border-dashed p-8 text-center text-sm text-[#68737a]">Nenhuma empresa cadastrada ainda.</p> : <div className="overflow-x-auto rounded border">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-[#f4f7fb] text-xs text-[#68737a]"><tr>{['Empresa', 'Tributos', 'Preenchimento do cliente', 'Link', ''].map((label, index) => <th key={index} className="px-4 py-3 font-medium">{label || <span className="sr-only">Ações</span>}</th>)}</tr></thead>
            <tbody>{companies.map(company => <tr key={company.id} className="border-t align-top">
              <td className="px-4 py-3 font-medium">{company.name}{!company.active && <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-700">Link desativado</span>}</td>
              <td className="px-4 py-3">{regimeLabel(company.config.regime)}<span className="block text-xs text-[#68737a]">{taxDetail(company.config)} · atualizado em {when(company.configUpdatedAt)}</span></td>
              <td className="px-4 py-3">{company.clientSavedAt ? <>{company.productCount} {company.productCount === 1 ? 'produto' : 'produtos'}<span className="block text-xs text-[#68737a]">Salvo em {when(company.clientSavedAt)}</span></> : <span className="text-[#68737a]">Ainda não preencheu</span>}</td>
              <td className="px-4 py-3"><button type="button" disabled={!company.active} onClick={() => copy(company)} className="inline-flex items-center gap-2 whitespace-nowrap rounded border px-3 py-1.5 text-[#16829b] hover:bg-[#f4f7fb] disabled:opacity-40">{copied === company.id ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{copied === company.id ? 'Copiado' : 'Copiar link'}</button></td>
              <td className="px-4 py-3"><div className="flex justify-end gap-1.5">
                {company.active && <a href={linkOf(company)} target="_blank" rel="noopener noreferrer" className={icon} title="Abrir como o cliente vê" aria-label={`Abrir ${company.name}`}><ExternalLink size={15} /></a>}
                <button type="button" className={icon} title="Editar tributos" aria-label={`Editar ${company.name}`} onClick={() => setEditing(company)}><Pencil size={15} /></button>
                <button type="button" className={icon} title="Trocar o link" aria-label={`Trocar o link de ${company.name}`} onClick={() => renew(company)}><RefreshCw size={15} /></button>
                <button type="button" className={icon} title={company.active ? 'Desativar o link' : 'Reativar o link'} aria-label={`${company.active ? 'Desativar' : 'Reativar'} o link de ${company.name}`} onClick={() => toggle(company)}><Power size={15} /></button>
                <button type="button" className={`${icon} text-red-600`} title="Excluir" aria-label={`Excluir ${company.name}`} onClick={() => remove(company)}><Trash2 size={15} /></button>
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
    </main>
    {editing && <CompanyDialog company={editing} clients={clients} onClose={() => setEditing(null)} onSaved={company => { put(company); setEditing(null); }} />}
  </div>;
}

function CompanyDialog({ company, clients, onClose, onSaved }) {
  const config = company.config || {};
  const text = value => value === undefined ? '' : String(value);
  const [form, setForm] = useState({ clientId: company.clientId || '', name: company.name || '', regime: config.regime || '', activityId: config.activityId || '', simplesRate: ['simples', 'hibrido'].includes(config.regime) ? text(currentRate(config)) : '', icms: text(config.icms), meiDas: text(config.meiDas ?? MEI_DAS_ESTIMATE) });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));
  function chooseClient(id) {
    const client = clients.find(item => item.id === id);
    setForm(current => ({ ...current, clientId: id, ...(client ? { name: client.name, regime: FROM_CLIENT[client.taxRegime] || '' } : {}) }));
  }
  async function submit(event) {
    event.preventDefault(); setSaving(true); setError('');
    const extra = form.regime === 'mei' ? { meiDas: Number(form.meiDas) } : form.regime === 'presumido' ? { icms: Number(form.icms) } : { simplesRate: Number(form.simplesRate) };
    const body = { name: form.name, clientId: form.clientId || null, config: { regime: form.regime, activityId: form.activityId, ...extra } };
    try { onSaved((company.id ? await api.put(`/pricing/companies/${company.id}`, body) : await api.post('/pricing/companies', body)).data); }
    catch (failure) { setError(errorText(failure, 'Não foi possível salvar. Tente novamente.')); setSaving(false); }
  }
  useEffect(() => { const close = event => { if (event.key === 'Escape') onClose(); }; window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close); }, [onClose]);
  const input = 'mt-1 w-full rounded border px-3 py-2 text-sm';
  const listed = !form.clientId || clients.some(item => item.id === form.clientId);
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
    <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="pricing-dialog-title" className="my-6 w-full max-w-lg space-y-4 rounded-lg bg-white p-6 text-sm">
      <div className="flex items-center justify-between"><h2 id="pricing-dialog-title" className="text-lg font-semibold">{company.id ? 'Editar empresa' : 'Nova empresa'}</h2><button type="button" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
      <label className="block">Cliente do escritório<select autoFocus className={input} value={form.clientId} onChange={event => chooseClient(event.target.value)}><option value="">Não está na lista de clientes</option>{!listed && <option value={form.clientId}>{company.name}</option>}{clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
      <label className="block">Nome da empresa<input className={input} required minLength={2} maxLength={120} value={form.name} onChange={event => set('name', event.target.value)} /></label>
      <label className="block">Regime de tributação<select className={input} required value={form.regime} onChange={event => set('regime', event.target.value)}><option value="">Selecione</option>{REGIMES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className="block">Tipo de atividade<select className={input} required value={form.activityId} onChange={event => set('activityId', event.target.value)}><option value="">Selecione</option>{ACTIVITIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      {(form.regime === 'simples' || form.regime === 'hibrido') && <label className="block">Alíquota efetiva do Simples (%)<input className={input} type="number" min="0.0001" max="33" step="0.0001" required value={form.simplesRate} onChange={event => set('simplesRate', event.target.value)} /><small className="text-[#68737a]">{form.regime === 'hibrido' ? 'Informe a alíquota cheia do DAS: o sistema tira a parte de CBS/IBS.' : 'A alíquota do DAS que a empresa paga hoje. Atualize quando ela mudar de faixa.'}</small></label>}
      {form.regime === 'presumido' && <label className="block">Alíquota de ICMS da venda (%)<input className={input} type="number" min="0" max="99.99" step="0.01" required value={form.icms} onChange={event => set('icms', event.target.value)} /></label>}
      {form.regime === 'mei' && <label className="block">DAS mensal do MEI (R$)<input className={input} type="number" min="0.01" max="10000" step="0.01" required value={form.meiDas} onChange={event => set('meiDas', event.target.value)} /><small className="text-[#68737a]">O valor sugerido é uma estimativa para 2027. Confira na guia.</small></label>}
      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded border px-4 py-2">Cancelar</button><button type="submit" disabled={saving} className="rounded bg-[#2693d2] px-4 py-2 text-white disabled:opacity-60">{saving ? 'Salvando…' : 'Salvar'}</button></div>
    </form>
  </div>;
}
