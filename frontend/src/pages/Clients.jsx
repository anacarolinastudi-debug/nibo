import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ArchiveRestore, Building2, ClipboardCheck, ClipboardList, ContactRound, ExternalLink, ListChecks, MessageCircle, MoreVertical, Pencil, Plus, Search, Settings, Trash2, Users, WalletCards, X } from 'lucide-react';
import api from '../api/client';
import FirmHeader from '../components/FirmHeader';
import NiboRail from '../components/NiboRail';
import ContentMenuLink from '../components/ContentMenuLink';
import SideMenuSection from '../components/SideMenuSection';
import ClientObligationsDialog from '../components/ClientObligationsDialog';

const regimes = { PESSOA_FISICA: 'Pessoa Física', MEI: 'MEI', SIMPLES_NACIONAL: 'Simples Nacional', LUCRO_PRESUMIDO: 'Lucro Presumido', LUCRO_REAL: 'Lucro Real' };
const departments = ['Departamento Contábil', 'Departamento de Registro', 'Departamento Financeiro', 'Departamento Fiscal', 'Departamento Pessoal'];
const emptyClient = { personType: 'JURIDICA', name: '', cnpj: '', code: '', stateRegistration: '', municipalRegistration: '', taxRegime: 'SIMPLES_NACIONAL', email: '', phone: '', cep: '', street: '', number: '', complement: '', state: '', city: '', neighborhood: '', activity: '', cnae: '', govbrLogin: '', govbrPassword: '', allowPublicDocuments: false, taxReminderEmail: true, active: true };

function ClientMenu({ tab, setTab }) {
  const [openSection, setOpenSection] = useState('clientes');
  const toggleSection = (key) => setOpenSection((current) => (current === key ? null : key));

  return (
    <aside className="fixed inset-y-0 left-[46px] z-20 flex w-[236px] flex-col border-r border-[#dfe5e8] bg-[#f4f7fb]">
      <div className="flex h-[58px] shrink-0 items-center border-b border-[#dfe5e8] px-5 text-xl">Contador</div>
      <nav className="flex-1 overflow-y-auto px-5 py-5 text-sm">
        <p className="mb-4 text-xs font-semibold text-[#7b858c]">OPERAÇÃO</p>
        <Link to="/" className="mb-4 flex items-center gap-2 text-[#68737a]"><ClipboardCheck size={16} /> Obrigações</Link>
        <SideMenuSection icon={ListChecks} label="Tarefas & Processos" to="/demandas" open={openSection === 'tarefas'} onToggle={() => toggleSection('tarefas')}>
          {['Tarefas', 'Processos', 'Configurações'].map((item) => (
            <Link key={item} to="/demandas" className="block rounded px-3 py-2 text-[#68737a] hover:bg-white">{item}</Link>
          ))}
        </SideMenuSection>
        <Link to="/relacionamento" className="mb-4 mt-1 flex items-center gap-2 text-[#68737a]"><MessageCircle size={16} /> Relacionamento</Link>
        <Link to="/radar-ecac" className="mb-4 flex items-center gap-2 text-[#68737a]">Radar e-CAC <b className="rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] text-white">NOVO</b></Link>
        <Link to="/financeiro" className="mb-4 flex items-center gap-2 text-[#68737a]"><WalletCards size={16} /> Financeiro</Link>
        <ContentMenuLink />
        <p className="mb-4 border-t pt-4 text-xs font-semibold text-[#7b858c]">CADASTROS</p>
        <SideMenuSection icon={Users} label="Clientes" to="/clientes" active open={openSection === 'clientes'} onToggle={() => toggleSection('clientes')}>
          {['Meus clientes', 'Contatos'].map((item) => (
            <button key={item} onClick={() => setTab(item)} className={`block w-full rounded px-3 py-2 text-left ${tab === item ? 'bg-[#dce5ef]' : 'text-[#68737a]'}`}>{item}</button>
          ))}
        </SideMenuSection>
        <Link to="/formularios" className="mb-4 flex items-center gap-2 text-[#68737a]"><ClipboardList size={16} /> Formulários</Link>
        <Link to="/configuracoes" className="flex items-center gap-2 text-[#68737a]"><Settings size={16} /> Configurações</Link>
      </nav>
    </aside>
  );
}

function FieldLabel({ label, required }) {
  return <span className="mb-1 block font-medium">{label}{required && <b className="ml-1 text-red-600">*</b>}</span>;
}
function Input({ label, value, onChange, type = 'text', placeholder = '', required = false, minLength }) {
  return <label className="block text-sm"><FieldLabel label={label} required={required} /><input required={required} minLength={minLength} type={type} value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-10 w-full rounded border border-[#d8dfe3] px-3 outline-none focus:border-[#16829b]" /></label>;
}
function Select({ label, value, onChange, options, required = false }) {
  return <label className="block text-sm"><FieldLabel label={label} required={required} /><select required={required} value={value || ''} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded border border-[#d8dfe3] bg-white px-3"><option value="">Selecione...</option>{options.map((item) => <option key={item.value || item} value={item.value || item}>{item.label || item}</option>)}</select></label>;
}
function Toggle({ label, checked, onChange }) {
  return <label className="flex cursor-pointer items-center gap-3 text-sm"><button type="button" onClick={() => onChange(!checked)} className={`relative h-5 w-9 rounded-full ${checked ? 'bg-[#2b91d2]' : 'bg-[#c9ced1]'}`}><i className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} /></button>{label}</label>;
}

function visibleTaxId(value) {
  return String(value || '').startsWith('PF-') ? '' : value;
}

function ClientDrawer({ client, onClose, onSaved }) {
  const [form, setForm] = useState(client ? { ...emptyClient, ...client } : emptyClient);
  const [saving, setSaving] = useState(false);
  const [lookup, setLookup] = useState({ status: 'idle', message: '' });
  const lastLookup = useRef('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const cnpjDigits = String(form.cnpj || '').replace(/\D/g, '');

  // Busca os dados públicos da Receita pelo CNPJ. Em cliente novo preenche só o
  // que está vazio; com "Buscar na Receita" substitui os campos encontrados.
  async function fetchCnpj({ overwrite = false } = {}) {
    if (form.personType !== 'JURIDICA' || cnpjDigits.length !== 14) return;
    lastLookup.current = cnpjDigits;
    setLookup({ status: 'loading', message: 'Consultando a Receita Federal…' });
    try {
      const { data } = await api.get(`/clients/cnpj-lookup/${cnpjDigits}`);
      const fields = ['name', 'cep', 'street', 'number', 'complement', 'neighborhood', 'city', 'state', 'phone', 'email', 'cnae', 'activity', 'stateRegistration'];
      const filled = fields.filter((key) => data[key] && (overwrite || !String(form[key] || '').trim())).length;
      setForm((current) => {
        const next = { ...current, cnpj: data.cnpj || current.cnpj };
        for (const key of fields) {
          if (data[key] && (overwrite || !String(current[key] || '').trim())) next[key] = data[key];
        }
        if (data.taxRegime && (overwrite || !client)) next.taxRegime = data.taxRegime;
        return next;
      });
      const situation = data.situation && data.situation.toUpperCase() !== 'ATIVA' ? ` Atenção: situação na Receita "${data.situation}".` : '';
      setLookup({ status: situation ? 'warn' : 'ok', message: `Dados da Receita Federal preenchidos (${data.source}). Confira antes de salvar.${data.taxRegime ? '' : ' Regime tributário não informado pela Receita: confira.'}${situation}` });
      if (filled === 0 && !overwrite) setLookup({ status: 'ok', message: 'CNPJ encontrado; os campos já estavam preenchidos.' });
    } catch (error) {
      setLookup({ status: 'error', message: error.response?.data?.error || 'Não foi possível consultar o CNPJ agora. Preencha manualmente.' });
    }
  }

  useEffect(() => {
    if (client || form.personType !== 'JURIDICA' || cnpjDigits.length !== 14 || lastLookup.current === cnpjDigits) return;
    fetchCnpj();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cnpjDigits, form.personType, client]);

  useEffect(() => {
    if (!client?.id) return;
    let active = true;
    api.get(`/clients/${client.id}`)
      .then(({ data }) => {
        if (active) setForm({ ...emptyClient, ...data });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [client?.id]);

  async function save(e) {
    e.preventDefault();
    const taxIdDigits = String(form.cnpj || '').replace(/\D/g, '');
    if (form.personType !== 'FISICA' && taxIdDigits.length < 11) {
      window.alert('CNPJ é obrigatório.');
      return;
    }
    if (form.personType === 'FISICA' && form.cnpj && taxIdDigits.length < 11) {
      window.alert('CPF inválido.');
      return;
    }
    if (!form.name?.trim()) {
      window.alert(`${form.personType === 'FISICA' ? 'Nome' : 'Razão social'} é obrigatório.`);
      return;
    }
    if (!form.taxRegime) {
      window.alert('Regime tributário é obrigatório.');
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form, cnpj: form.cnpj.trim(), name: form.name.trim() };
      const { data } = client ? await api.put(`/clients/${client.id}`, payload) : await api.post('/clients', payload);
      onSaved(client ? null : data);
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível salvar o cliente. Confira os campos obrigatórios marcados com *.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/40">
      <form onSubmit={save} className="absolute inset-y-0 right-0 flex w-[min(1050px,92vw)] flex-col bg-white shadow-xl">
        <header className="flex h-16 items-center justify-between border-b px-6"><h2 className="text-2xl font-semibold">{client ? 'Editar cliente' : 'Criar cliente'}</h2><button type="button" onClick={onClose}><X /></button></header>
        <div className="flex-1 space-y-7 overflow-y-auto p-6">
          <section><p className="mb-4 text-sm font-medium">Tipo de cliente <b className="text-red-600">*</b></p><div className="flex gap-8 text-sm"><label><input type="radio" checked={form.personType === 'JURIDICA'} onChange={() => setForm((current) => ({ ...current, personType: 'JURIDICA', taxRegime: current.taxRegime === 'PESSOA_FISICA' ? 'SIMPLES_NACIONAL' : current.taxRegime }))} /> Pessoa jurídica</label><label><input type="radio" checked={form.personType === 'FISICA'} onChange={() => setForm((current) => ({ ...current, personType: 'FISICA', taxRegime: 'PESSOA_FISICA' }))} /> Pessoa física</label></div></section>
          <section className="grid grid-cols-[240px_1fr_180px] gap-5 bg-[#fafafa] p-5">
            <div>
              <Input required={form.personType !== 'FISICA'} minLength={form.personType !== 'FISICA' ? 11 : undefined} label={form.personType === 'FISICA' ? 'CPF' : 'CNPJ'} value={visibleTaxId(form.cnpj)} onChange={(v) => set('cnpj', v)} />
              {form.personType === 'JURIDICA' && <button type="button" disabled={cnpjDigits.length !== 14 || lookup.status === 'loading'} onClick={() => { if (!client || window.confirm('Substituir os dados do cadastro pelos dados atuais da Receita Federal?')) fetchCnpj({ overwrite: Boolean(client) }); }} className="mt-1 text-xs text-[#16829b] hover:underline disabled:text-[#9aa5ad] disabled:no-underline">{lookup.status === 'loading' ? 'Consultando…' : 'Buscar na Receita'}</button>}
            </div>
            <Input required label={form.personType === 'FISICA' ? 'Nome' : 'Razão social'} value={form.name} onChange={(v) => set('name', v)} />
            <Input label="Código" value={form.code} onChange={(v) => set('code', v)} />
            <Input label="Inscrição Estadual" value={form.stateRegistration} onChange={(v) => set('stateRegistration', v)} />
            <Input label="Inscrição Municipal" value={form.municipalRegistration} onChange={(v) => set('municipalRegistration', v)} />
            <Select required label="Regime tributário" value={form.taxRegime} onChange={(v) => set('taxRegime', v)} options={Object.entries(regimes).map(([value, label]) => ({ value, label }))} />
            {lookup.message && <p role="status" aria-live="polite" className={`col-span-3 rounded px-3 py-2 text-sm ${{ ok: 'bg-emerald-50 text-emerald-800', warn: 'bg-amber-50 text-amber-800', error: 'bg-red-50 text-red-700', loading: 'bg-[#f4f7fb] text-[#68737a]' }[lookup.status] || ''}`}>{lookup.message}</p>}
          </section>
          <section><h3 className="mb-4 font-semibold">Endereço</h3><div className="grid grid-cols-4 gap-5"><Input label="CEP" value={form.cep} onChange={(v) => set('cep', v)} /><div className="col-span-2"><Input label="Logradouro" value={form.street} onChange={(v) => set('street', v)} /></div><Input label="Número" value={form.number} onChange={(v) => set('number', v)} /><Input label="Complemento" value={form.complement} onChange={(v) => set('complement', v)} /><Input label="Estado" value={form.state} onChange={(v) => set('state', v)} /><Input label="Município" value={form.city} onChange={(v) => set('city', v)} /><Input label="Bairro" value={form.neighborhood} onChange={(v) => set('neighborhood', v)} /></div></section>
          <section><h3 className="mb-4 font-semibold">Atividade</h3><div className="grid grid-cols-2 gap-5"><Input label="Ramo de atividade" value={form.activity} onChange={(v) => set('activity', v)} /><Input label="CNAE Federal" value={form.cnae} onChange={(v) => set('cnae', v)} /></div></section>
          <section><h3 className="mb-4 font-semibold">Contato e acesso</h3><div className="mb-5 grid grid-cols-2 gap-5"><Input label="E-mail" type="email" value={form.email} onChange={(v) => set('email', v)} /><Input label="Telefone" value={form.phone} onChange={(v) => set('phone', v)} /></div><div className="space-y-4"><Toggle label="Permitir visualização de documentos sem login" checked={form.allowPublicDocuments} onChange={(v) => set('allowPublicDocuments', v)} /><Toggle label="Enviar e-mail com lembrete no dia do vencimento de impostos" checked={form.taxReminderEmail} onChange={(v) => set('taxReminderEmail', v)} /></div></section>
          <section className="rounded border border-[#dfe5e8] bg-[#fbfcfd] p-5">
            <div className="mb-4">
              <h3 className="font-semibold">Acesso Gov.br</h3>
              <p className="mt-1 text-xs text-[#7b858c]">Preenchimento opcional. Login e senha ficam criptografados no banco.</p>
            </div>
            <div className="grid grid-cols-2 gap-5">
              <Input label="CPF/Login Gov.br" value={form.govbrLogin} onChange={(v) => set('govbrLogin', v)} placeholder="Opcional" />
              <Input label="Senha Gov.br" type="password" value={form.govbrPassword} onChange={(v) => set('govbrPassword', v)} placeholder="Opcional" />
            </div>
          </section>
        </div>
        <footer className="flex justify-end gap-3 border-t p-4"><button type="button" onClick={onClose} className="px-5 py-2 text-[#16829b]">Cancelar</button><button disabled={saving} className="rounded bg-[#2693d2] px-6 py-2 text-white disabled:opacity-50">{saving ? 'Salvando...' : 'Salvar'}</button></footer>
      </form>
    </div>
  );
}

function todayInput() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
function exitDateLabel(value) {
  return value ? new Date(value).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'não informada';
}

function ArchiveDialog({ client, onClose, onSaved }) {
  const [exitDate, setExitDate] = useState(client.exitDate ? client.exitDate.slice(0, 10) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.delete(`/clients/${client.id}`, { data: { exitDate } });
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Não foi possível arquivar o cliente.');
      setSaving(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="archive-title" className="w-full max-w-md rounded bg-white p-6 shadow-xl">
        <h2 id="archive-title" className="text-xl font-semibold">{client.active ? 'Arquivar cliente' : 'Data de saída'}</h2>
        <p className="mb-5 mt-1 text-sm text-[#68737a]">{client.name}</p>
        <label className="block text-sm"><FieldLabel label="Data de saída do cliente" required /><input autoFocus required type="date" max={todayInput()} value={exitDate} onChange={(e) => setExitDate(e.target.value)} className="h-10 w-full rounded border border-[#d8dfe3] px-3 outline-none focus:border-[#16829b]" /></label>
        {client.active && <p className="mt-4 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">As obrigações, tarefas e processos em aberto deste cliente também serão arquivados, inclusive os atrasados. As tarefas já concluídas continuam no histórico, e nada é apagado.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onClose} className="px-5 py-2 text-[#16829b]">Cancelar</button><button disabled={saving || !exitDate} className="rounded bg-[#2693d2] px-6 py-2 text-white disabled:opacity-50">{saving ? 'Salvando...' : client.active ? 'Arquivar' : 'Salvar'}</button></div>
      </form>
    </div>
  );
}

function ContactDrawer({ contact, clients, onClose, onSaved }) {
  const [form, setForm] = useState(contact ? { ...contact } : { clientId: clients[0]?.id || '', name: '', email: '', whatsapp: '', departments });
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleDepartment = (item) => set('departments', form.departments.includes(item) ? form.departments.filter((d) => d !== item) : [...form.departments, item]);
  async function save(e) { e.preventDefault(); try { contact ? await api.put(`/clients/contacts/${contact.id}`, form) : await api.post('/clients/contacts', form); onSaved(); } catch (error) { window.alert(error.response?.data?.error || 'Não foi possível salvar o contato.'); } }
  return <div className="fixed inset-0 z-50 bg-black/40"><form onSubmit={save} className="absolute inset-y-0 right-0 flex w-[min(760px,92vw)] flex-col bg-white"><header className="flex h-16 items-center justify-between border-b px-6"><h2 className="text-2xl font-semibold">{contact ? 'Editar contato' : 'Novo contato'}</h2><button type="button" onClick={onClose}><X /></button></header><div className="flex-1 space-y-7 overflow-y-auto p-6"><div className="grid grid-cols-2 gap-5"><Select label="Cliente" value={form.clientId} onChange={(v) => set('clientId', v)} options={clients.map((c) => ({ value: c.id, label: c.name }))} /><Input label="Nome do contato" value={form.name} onChange={(v) => set('name', v)} /><Input label="E-mail" type="email" value={form.email} onChange={(v) => set('email', v)} /><Input label="WhatsApp" value={form.whatsapp} onChange={(v) => set('whatsapp', v)} /></div><section><h3 className="mb-4 text-lg font-semibold">Recebe obrigações dos seguintes departamentos</h3><div className="space-y-4 rounded bg-[#f3f3f3] p-5">{departments.map((item) => <label key={item} className="flex items-center gap-3"><input type="checkbox" checked={form.departments.includes(item)} onChange={() => toggleDepartment(item)} /> {item}</label>)}</div></section></div><footer className="flex justify-end gap-3 border-t p-4"><button type="button" onClick={onClose} className="px-5 py-2 text-[#16829b]">Cancelar</button><button className="rounded bg-[#2693d2] px-6 py-2 text-white">Salvar</button></footer></form></div>;
}

export default function Clients() {
  const [tab, setTab] = useState('Meus clientes');
  const [clients, setClients] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('Ativos');
  const [taxRegime, setTaxRegime] = useState('');
  const [drawer, setDrawer] = useState(null);
  const load = async () => { const [clientResult, contactResult] = await Promise.all([api.get('/clients'), api.get('/clients/contacts/list')]); setClients(clientResult.data); setContacts(contactResult.data); };
  useEffect(() => { load().catch(() => {}); }, []);
  const visibleClients = useMemo(() => clients.filter((c) => (status === 'Ativos' ? c.active : !c.active) && (!taxRegime || c.taxRegime === taxRegime) && `${c.name} ${c.cnpj} ${c.code || ''}`.toLowerCase().includes(query.toLowerCase())), [clients, status, taxRegime, query]);
  const visibleContacts = useMemo(() => contacts.filter((c) => `${c.name} ${c.email || ''} ${c.client.name}`.toLowerCase().includes(query.toLowerCase())), [contacts, query]);
  const groupedContacts = Object.entries(visibleContacts.reduce((acc, item) => ({ ...acc, [item.clientId]: [...(acc[item.clientId] || []), item] }), {}));
  async function reactivate(client) {
    if (!window.confirm(`Reativar ${client.name}? As tarefas dele voltam a aparecer e a data de saída é removida.`)) return;
    try { await api.put(`/clients/${client.id}`, { active: true }); load(); } catch (error) { window.alert(error.response?.data?.error || 'Não foi possível reativar o cliente.'); }
  }
  async function removeContact(contact) { if (!window.confirm(`Excluir o contato ${contact.name}?`)) return; await api.delete(`/clients/contacts/${contact.id}`); load(); }
  return <div className="min-h-screen bg-white text-[#3f4548]"><NiboRail /><ClientMenu tab={tab} setTab={setTab} /><main className="ml-[282px]"><FirmHeader className="px-6" /><div className="flex h-[45px] items-end gap-14 border-b px-6 text-sm"><b className="pb-3">Clientes</b>{['Meus clientes', 'Contatos'].map((item) => <button key={item} onClick={() => setTab(item)} className={`h-full border-b-2 px-1 ${tab === item ? 'border-[#003f82] font-semibold' : 'border-transparent'}`}>{item}</button>)}</div><section className="p-6"><div className="mb-6 flex items-center justify-between"><h1 className="text-2xl font-semibold">{tab}</h1><button onClick={() => setDrawer(tab === 'Meus clientes' ? { type: 'client' } : { type: 'contact' })} className="flex items-center gap-2 rounded bg-[#2693d2] px-5 py-2.5 text-white"><Plus size={17} /> {tab === 'Meus clientes' ? 'Adicionar cliente' : 'Novo contato'}</button></div><div className="mb-6 flex items-end gap-4"><label className="block min-w-[360px] text-sm"><span className="mb-1 block">Buscar por</span><span className="flex h-10 items-center gap-2 rounded border px-3"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full outline-none" placeholder="Buscar por código, cliente, CPF/CNPJ ou contato" /></span></label>{tab === 'Meus clientes' && <><Select label="Regime tributário" value={taxRegime} onChange={setTaxRegime} options={Object.entries(regimes).map(([value, label]) => ({ value, label }))} /><div className="flex h-10 self-end rounded border p-1"><button onClick={() => setStatus('Ativos')} className={`px-4 ${status === 'Ativos' ? 'bg-[#e5f6fb] text-[#16829b]' : ''}`}>Ativos</button><button onClick={() => setStatus('Arquivados')} className={`px-4 ${status === 'Arquivados' ? 'bg-[#e5f6fb] text-[#16829b]' : ''}`}>Arquivados</button></div></>}</div>{tab === 'Meus clientes' ? <div className="overflow-x-auto rounded border"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-[#f3f3f3]"><tr><th className="px-5 py-3">Código</th><th className="px-5 py-3">Cliente</th><th className="px-5 py-3">Regime tributário</th><th className="px-5 py-3">Obrigações</th><th className="w-32 px-5 py-3"></th></tr></thead><tbody>{visibleClients.map((client) => <tr key={client.id} className="border-t"><td className="px-5 py-4">{client.code || '-'}</td><td className="px-5 py-4"><button onClick={() => setDrawer({ type: 'client', item: client })} className="font-semibold text-[#16829b]">{client.name}</button><small className="block">{visibleTaxId(client.cnpj) || '-'}</small>{!client.active && <small className="block text-[#68737a]">Saída: {exitDateLabel(client.exitDate)} <button onClick={() => setDrawer({ type: 'archive', item: client })} className="text-[#16829b] hover:underline">{client.exitDate ? 'alterar' : 'informar'}</button></small>}</td><td className="px-5 py-4">{regimes[client.taxRegime]}</td><td className="px-5 py-4">{client.active && !client._count?.obligationLinks ? <button onClick={() => setDrawer({ type: 'links', item: client })} className="rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:underline">Sem obrigações · Vincular</button> : client._count?.obligationLinks || 0}</td><td className="px-5 py-4"><div className="flex justify-end gap-3 text-[#16829b]"><button title="Editar" onClick={() => setDrawer({ type: 'client', item: client })}><Pencil size={16} /></button><button title="Abrir cliente"><ExternalLink size={16} /></button>{client.active ? <button title="Arquivar" onClick={() => setDrawer({ type: 'archive', item: client })}><Archive size={16} /></button> : <button title="Reativar" onClick={() => reactivate(client)}><ArchiveRestore size={16} /></button>}<button title="Mais opções"><MoreVertical size={17} /></button></div></td></tr>)}</tbody></table></div> : <div className="space-y-5">{groupedContacts.map(([clientId, items]) => { const client = clients.find((c) => c.id === clientId); return <article key={clientId} className="overflow-hidden rounded border"><header className="flex justify-between px-4 py-3 font-semibold"><span>{client?.name} <small className="ml-2 font-normal">({visibleTaxId(client?.cnpj) || '-'})</small></span><span className="text-sm text-[#16829b]">{items.length} contato(s)</span></header><div className="grid grid-cols-[1.4fr_1.4fr_1fr_140px_70px] bg-[#f3f3f3] px-4 py-3 text-sm"><span>Nome</span><span>E-mail</span><span>WhatsApp</span><span>Departamentos</span><span /></div>{items.map((contact) => <div key={contact.id} className="grid grid-cols-[1.4fr_1.4fr_1fr_140px_70px] items-center border-t px-4 py-3 text-sm"><span>{contact.name}</span><span>{contact.email || '-'}</span><span>{contact.whatsapp || '-'}</span><span>{contact.departments.length}</span><span className="flex gap-3 text-[#16829b]"><button onClick={() => setDrawer({ type: 'contact', item: contact })}><Pencil size={16} /></button><button onClick={() => removeContact(contact)}><Trash2 size={16} /></button></span></div>)}</article>; })}{groupedContacts.length === 0 && <p className="py-10 text-center text-[#78838a]">Nenhum contato encontrado.</p>}</div>}</section></main>{drawer?.type === 'client' && <ClientDrawer client={drawer.item} onClose={() => setDrawer(null)} onSaved={(created) => { setDrawer(created ? { type: 'links', item: created, justCreated: true } : null); load(); }} />}{drawer?.type === 'links' && <ClientObligationsDialog client={drawer.item} justCreated={drawer.justCreated} onClose={() => setDrawer(null)} onSaved={() => { setDrawer(null); load(); }} />}{drawer?.type === 'archive' && <ArchiveDialog client={drawer.item} onClose={() => setDrawer(null)} onSaved={() => { setDrawer(null); load(); }} />}{drawer?.type === 'contact' && <ContactDrawer contact={drawer.item} clients={clients.filter((c) => c.active)} onClose={() => setDrawer(null)} onSaved={() => { setDrawer(null); load(); }} />}</div>;
}
