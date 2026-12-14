import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Download, FileArchive, KeyRound, RefreshCw, Search, TriangleAlert, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import FirmHeader from '../components/FirmHeader';
import NiboRail from '../components/NiboRail';
import ContentMenuLink from '../components/ContentMenuLink';
import {
  getNotasSummary, downloadClientAllZip, downloadAllClientsZip, importXmlBatch, syncNfce, listNfceDocuments, downloadNfceXml, downloadNfceZip, getOfficeNfe, syncOfficeNfe, downloadNfeXml, downloadNfeZip, downloadNfseXml, downloadNfseZip, listNfeDocuments, syncNfe, listNfseClients, listNfseDocuments, removeClientCertificate, syncNfse, uploadClientCertificate,
} from '../api/nfse';

const TZ = 'America/Cuiaba';
const PAPEIS = [['', 'Todas'], ['EMITIDA', 'Emitidas'], ['RECEBIDA', 'Recebidas'], ['EVENTO', 'Eventos']];
const STATUS_CLASS = {
  SUCESSO: 'bg-emerald-100 text-emerald-700',
  ERRO: 'bg-red-100 text-red-700',
  EM_ANDAMENTO: 'bg-amber-100 text-amber-700',
};
const STATUS_LABEL = { SUCESSO: 'Concluída', ERRO: 'Erro', EM_ANDAMENTO: 'Buscando…' };

function previousMonth() {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

const money = (value) => (value === null || value === undefined ? '-' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const dateBr = (value) => (value ? new Date(value).toLocaleDateString('pt-BR', { timeZone: TZ }) : '-');
const dateTimeBr = (value) => (value ? new Date(value).toLocaleString('pt-BR', { timeZone: TZ }) : '-');
const errorText = (error, fallback) => error.response?.data?.error || fallback;

export default function NfseXml() {
  const { user } = useAuth();
  if (!['ADMIN', 'ACCOUNTANT'].includes(user?.role)) return <Navigate to="/" replace />;
  return <NfseHub />;
}

function NfseHub() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [certFor, setCertFor] = useState(null);
  const [selected, setSelected] = useState(null);
  const [nfeFor, setNfeFor] = useState(null);
  const [nfceFor, setNfceFor] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [view, setView] = useState('resumo');
  const [notice, setNotice] = useState('');
  const [office, setOffice] = useState(null);

  const load = useCallback(() => Promise.all([
    listNfseClients().then(setClients),
    getOfficeNfe().then(setOffice).catch(() => setOffice(null)),
  ]).finally(() => setLoading(false)), []);
  useEffect(() => { load(); }, [load]);

  const busy = office?.lastSyncStatus === 'EM_ANDAMENTO' || clients.some((client) => client.config?.lastSyncStatus === 'EM_ANDAMENTO' || client.config?.nfe?.lastSyncStatus === 'EM_ANDAMENTO' || client.config?.nfce?.lastSyncStatus === 'EM_ANDAMENTO');

  async function handleOfficeSync() {
    setNotice('');
    try {
      await syncOfficeNfe();
      setOffice((current) => ({ ...current, lastSyncStatus: 'EM_ANDAMENTO', lastSyncError: null }));
    } catch (error) {
      setNotice(errorText(error, 'Não foi possível iniciar a busca de NF-e emitidas.'));
    }
  }
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [busy, load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return clients;
    return clients.filter((client) => `${client.name} ${client.cnpj} ${client.code || ''}`.toLowerCase().includes(term));
  }, [clients, query]);

  async function handleSync(client, refazer = false) {
    setNotice('');
    if (refazer && !window.confirm(`Baixar de novo todas as NFS-e de ${client.name} desde o início? As notas não serão duplicadas; os XMLs que faltarem serão recuperados.`)) return;
    try {
      await syncNfse(client.id, { refazer });
      setClients((rows) => rows.map((row) => (row.id === client.id ? { ...row, config: { ...row.config, lastSyncStatus: 'EM_ANDAMENTO', lastSyncError: null } } : row)));
    } catch (error) {
      setNotice(errorText(error, 'Não foi possível iniciar a busca.'));
    }
  }

  async function handleNfceSync(client) {
    setNotice('');
    try {
      await syncNfce(client.id);
      setClients((rows) => rows.map((row) => (row.id === client.id ? { ...row, config: { ...row.config, nfce: { ...row.config.nfce, lastSyncStatus: 'EM_ANDAMENTO', lastSyncError: null } } } : row)));
    } catch (error) {
      setNotice(errorText(error, 'Não foi possível iniciar a busca de NFC-e.'));
    }
  }

  async function handleNfeSync(client) {
    setNotice('');
    try {
      await syncNfe(client.id);
      setClients((rows) => rows.map((row) => (row.id === client.id ? { ...row, config: { ...row.config, nfe: { ...row.config.nfe, lastSyncStatus: 'EM_ANDAMENTO', lastSyncError: null } } } : row)));
    } catch (error) {
      setNotice(errorText(error, 'Não foi possível iniciar a busca de NF-e.'));
    }
  }

  const withCert = clients.filter((client) => client.config).length;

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
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link to="/" className="mb-2 inline-block text-sm text-[#16829b] xl:hidden">Voltar para obrigacoes</Link>
            <h1 className="text-2xl font-semibold">XML de notas fiscais</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#68737a]">
              NFS-e, NF-e e NFC-e de cada cliente num lugar só. O que a SEFAZ e o Ambiente Nacional entregam chega sozinho todo dia às 5h, com o certificado da própria empresa; o resto entra pelo botão Importar XML.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setImportOpen(true)} className="inline-flex items-center gap-2 rounded bg-[#2693d2] px-3 py-2 text-sm text-white"><Upload size={16} aria-hidden="true" /> Importar XML</button>
            <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded border px-3 py-2 text-sm text-[#16829b] hover:bg-[#f4f7fb]"><RefreshCw size={16} aria-hidden="true" /> Atualizar</button>
          </div>
        </header>

        {notice && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{notice}</p>}

        <div role="tablist" aria-label="Visões" className="mb-5 flex gap-6 border-b border-[#dfe5e8] text-sm">
          {[['resumo', 'Resumo do mês'], ['empresas', 'Empresas e buscas']].map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => setView(value)} className={`-mb-px border-b-2 px-1 pb-2 ${view === value ? 'border-[#003f82] font-semibold' : 'border-transparent text-[#68737a]'}`}>{label}</button>)}
        </div>

        {view === 'resumo' && <MonthSummary />}

        {view === 'empresas' && <>
        {office && <OfficeNfeCard office={office} onSync={handleOfficeSync} />}

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className="relative block w-full max-w-sm">
            <span className="sr-only">Buscar cliente</span>
            <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9aa5ad]" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar cliente, CNPJ ou código" className="w-full rounded border border-[#d8dfe3] py-2 pl-9 pr-3 text-sm" />
          </label>
          <span className="text-sm text-[#68737a]">{withCert} de {clients.length} empresas com certificado cadastrado</span>
        </div>

        {loading ? <p className="py-10 text-center text-[#78838a]">Carregando…</p> : (
          <div className="overflow-x-auto rounded border border-[#dfe5e8]">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-[#f3f3f3]">
                <tr>
                  <th className="px-4 py-3">Empresa</th>
                  <th className="px-4 py-3">Certificado</th>
                  <th className="px-4 py-3">Última busca</th>
                  <th className="px-4 py-3">XMLs NFS-e</th>
                  <th className="px-4 py-3">NF-e (recebidas e emitidas)</th>
                  <th className="px-4 py-3">NFC-e emitidas</th>
                  <th className="px-4 py-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((client) => <ClientRow key={client.id} client={client} onCert={() => setCertFor(client)} onSync={() => handleSync(client)} onRedo={() => handleSync(client, true)} onOpen={() => setSelected(client)} onNfeSync={() => handleNfeSync(client)} onNfeOpen={() => setNfeFor(client)} onNfceSync={() => handleNfceSync(client)} onNfceOpen={() => setNfceFor(client)} />)}
                {filtered.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-[#78838a]">Nenhuma empresa encontrada.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        </>}
      </section>
    </main>
    {certFor && <CertificateDialog client={certFor} onClose={() => setCertFor(null)} onSaved={() => { setCertFor(null); load(); }} />}
    {selected && <DocumentsDialog client={selected} onClose={() => setSelected(null)} />}
    {nfeFor && <NfeDialog client={nfeFor} onClose={() => setNfeFor(null)} />}
    {nfceFor && <NfceDialog client={nfceFor} onClose={() => setNfceFor(null)} />}
    {importOpen && <ImportDialog onClose={() => { setImportOpen(false); load(); }} />}
  </div>;
}

function ClientRow({ client, onCert, onSync, onRedo, onOpen, onNfeSync, onNfeOpen, onNfceSync, onNfceOpen }) {
  const nfe = client.config?.nfe;
  const nfce = client.config?.nfce;
  const isSp = String(client.state || '').toUpperCase() === 'SP';
  const config = client.config;
  const status = config?.lastSyncStatus;
  return <tr className="border-t border-[#dfe5e8] align-top">
    <td className="px-4 py-3">
      <b>{client.code ? `${client.code} - ` : ''}{client.name}</b>
      <p className="text-xs text-[#78838a]">{client.cnpj}</p>
    </td>
    <td className="px-4 py-3">
      {!config && <span className="text-xs text-[#9aa5ad]">Não cadastrado</span>}
      {config && <>
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${config.expired ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{config.expired ? 'Vencido' : 'Válido'}</span>
        <p className="mt-1 text-xs text-[#78838a]">até {dateBr(config.validUntil)}</p>
      </>}
    </td>
    <td className="px-4 py-3">
      {status ? <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[status] || ''}`}>{STATUS_LABEL[status] || status}</span> : <span className="text-xs text-[#9aa5ad]">Nunca buscado</span>}
      {config?.lastSyncAt && <p className="mt-1 text-xs text-[#78838a]">{dateTimeBr(config.lastSyncAt)}{status === 'SUCESSO' ? ` · ${config.lastSyncCount || 0} novo(s)` : ''}</p>}
      {status === 'ERRO' && <p className="mt-1 max-w-sm text-xs text-red-600">{config.lastSyncError}</p>}
    </td>
    <td className="px-4 py-3">{client.documents}</td>
    <td className="px-4 py-3">
      {nfe?.lastSyncStatus ? <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[nfe.lastSyncStatus] || ''}`}>{STATUS_LABEL[nfe.lastSyncStatus] || nfe.lastSyncStatus}</span> : <span className="text-xs text-[#9aa5ad]">Nunca buscado</span>}
      <p className="mt-1 text-xs text-[#78838a]">{client.nfeDocuments} doc(s){nfe?.lastSyncAt ? ` · ${dateTimeBr(nfe.lastSyncAt)}` : ''}</p>
      {nfe?.lastSyncError && <p className={`mt-1 max-w-xs text-xs ${nfe.lastSyncStatus === 'ERRO' ? 'text-red-600' : 'text-amber-700'}`}>{nfe.lastSyncError}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onNfeSync} disabled={!client.config || client.config.expired || nfe?.lastSyncStatus === 'EM_ANDAMENTO'} className="rounded bg-[#2693d2] px-2 py-1 text-xs text-white disabled:opacity-50">Buscar NF-e</button>
        <button type="button" onClick={onNfeOpen} disabled={!client.nfeDocuments} className="rounded border border-[#2693d2] px-2 py-1 text-xs text-[#16829b] disabled:opacity-50">Ver NF-e</button>
      </div>
    </td>
    <td className="px-4 py-3">
      {isSp ? <>
        {nfce?.lastSyncStatus ? <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_CLASS[nfce.lastSyncStatus] || ''}`}>{STATUS_LABEL[nfce.lastSyncStatus] || nfce.lastSyncStatus}</span> : <span className="text-xs text-[#9aa5ad]">Nunca buscado</span>}
        <p className="mt-1 text-xs text-[#78838a]">{client.nfceDocuments || 0} nota(s){nfce?.lastSyncAt ? ` · ${dateTimeBr(nfce.lastSyncAt)}` : ''}</p>
        {nfce?.lastSyncError && <p className={`mt-1 max-w-xs text-xs ${nfce.lastSyncStatus === 'ERRO' ? 'text-red-600' : 'text-[#78838a]'}`}>{nfce.lastSyncError}</p>}
        <div className="mt-2 flex gap-2">
          <button type="button" onClick={onNfceSync} disabled={!client.config || client.config.expired || nfce?.lastSyncStatus === 'EM_ANDAMENTO'} className="rounded bg-[#2693d2] px-2 py-1 text-xs text-white disabled:opacity-50">Buscar NFC-e</button>
          <button type="button" onClick={onNfceOpen} disabled={!client.nfceDocuments} className="rounded border border-[#2693d2] px-2 py-1 text-xs text-[#16829b] disabled:opacity-50">Ver NFC-e</button>
        </div>
      </> : <>
        <p className="text-xs text-[#78838a]">{client.nfceDocuments || 0} nota(s) importada(s)</p>
        <p className="mt-1 max-w-[170px] text-xs text-[#9aa5ad]">{client.state ? `Sem busca automática em ${client.state}: use Importar XML.` : 'Preencha o estado no cadastro do cliente.'}</p>
        {client.nfceDocuments > 0 && <button type="button" onClick={onNfceOpen} className="mt-2 rounded border border-[#2693d2] px-2 py-1 text-xs text-[#16829b]">Ver NFC-e</button>}
      </>}
    </td>
    <td className="px-4 py-3">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCert} className="inline-flex items-center gap-1 rounded border px-3 py-1.5 text-xs hover:bg-[#f4f7fb]"><KeyRound size={14} aria-hidden="true" /> {config ? 'Trocar certificado' : 'Enviar certificado'}</button>
        <button type="button" onClick={onSync} disabled={!config || config.expired || status === 'EM_ANDAMENTO'} className="rounded bg-[#2693d2] px-3 py-1.5 text-xs text-white disabled:opacity-50">{status === 'EM_ANDAMENTO' ? 'Buscando…' : 'Buscar agora'}</button>
        <button type="button" onClick={onOpen} disabled={!client.documents} className="rounded border border-[#2693d2] px-3 py-1.5 text-xs text-[#16829b] disabled:opacity-50">Ver notas</button>
      </div>
      {config && client.documents > 0 && !config.expired && status !== 'EM_ANDAMENTO' && (
        <div className="mt-1 text-right"><button type="button" onClick={onRedo} className="text-xs text-[#16829b] hover:underline">Baixar tudo de novo</button></div>
      )}
    </td>
  </tr>;
}

function Dialog({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label={title} className={`mt-10 w-full rounded bg-white shadow-xl ${wide ? 'max-w-5xl' : 'max-w-md'}`}>
      <div className="flex items-center justify-between border-b px-5 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded p-1 hover:bg-[#f4f7fb]"><X size={18} /></button>
      </div>
      {children}
    </div>
  </div>;
}

function CertificateDialog({ client, onClose, onSaved }) {
  const [file, setFile] = useState(null);
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!file || !passphrase) { setError('Escolha o arquivo .pfx e informe a senha.'); return; }
    setSaving(true);
    setError('');
    try {
      await uploadClientCertificate(client.id, file, passphrase);
      onSaved();
    } catch (err) {
      setError(errorText(err, 'Não foi possível salvar o certificado.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Remover o certificado de ${client.name}? Os XMLs já baixados continuam salvos.`)) return;
    await removeClientCertificate(client.id);
    onSaved();
  }

  return <Dialog title={`Certificado de ${client.name}`} onClose={onClose}>
    <form onSubmit={submit} className="space-y-4 p-5 text-sm">
      <p className="text-[#68737a]">Use o certificado e-CNPJ (A1, arquivo .pfx) <b>da própria empresa</b>. Ele e a senha ficam guardados criptografados e só são usados para consultar o ADN.</p>
      {client.config && <p className="rounded bg-[#f4f7fb] px-3 py-2 text-xs">Atual: {client.config.subject} · válido até {dateBr(client.config.validUntil)}</p>}
      <label className="block">
        <span className="mb-1 block font-medium">Arquivo do certificado (.pfx ou .p12)</span>
        <input type="file" accept=".pfx,.p12" onChange={(event) => setFile(event.target.files?.[0] || null)} className="block w-full text-sm" />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">Senha do certificado</span>
        <input type="password" autoComplete="off" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} className="w-full rounded border border-[#d8dfe3] px-3 py-2" />
      </label>
      {error && <p role="alert" className="flex gap-2 rounded bg-red-50 px-3 py-2 text-red-700"><TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{error}</p>}
      <div className="flex items-center justify-between gap-2 pt-2">
        {client.config ? <button type="button" onClick={remove} className="text-xs text-red-600 hover:underline">Remover certificado</button> : <span />}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="rounded border px-4 py-2">Cancelar</button>
          <button type="submit" disabled={saving} className="rounded bg-[#2693d2] px-4 py-2 text-white disabled:opacity-50">{saving ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </form>
  </Dialog>;
}

function DocumentsDialog({ client, onClose }) {
  const [mes, setMes] = useState(previousMonth());
  const [papel, setPapel] = useState('');
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    listNfseDocuments(client.id, { mes, papel: papel || undefined })
      .then(setDocs)
      .catch((err) => setError(errorText(err, 'Não foi possível carregar as notas.')))
      .finally(() => setLoading(false));
  }, [client.id, mes, papel]);

  const notas = docs.filter((doc) => doc.tipoDocumento === 'NFSE');
  const totalOf = (papelNota) => notas.filter((doc) => doc.papel === papelNota && !doc.cancelada).reduce((sum, doc) => sum + (doc.valorServico || 0), 0);
  const emitidas = notas.filter((doc) => doc.papel === 'EMITIDA');
  const recebidas = notas.filter((doc) => doc.papel === 'RECEBIDA');

  async function zip() {
    setError('');
    try { await downloadNfseZip(client.id, { mes, papel: papel || undefined }, client.name); } catch (err) {
      if (err.response?.status === 404) setError('Nenhum XML para esse filtro.');
      else if (err.response?.status === 410) setError('Os XMLs deste mês não estão mais no armazenamento. Feche e use "Baixar tudo de novo" na linha da empresa.');
      else setError('Não foi possível gerar o ZIP.');
    }
  }

  return <Dialog title={`NFS-e de ${client.name}`} onClose={onClose} wide>
    <div className="p-5 text-sm">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label><span className="mb-1 block text-xs font-medium">Competência</span><input type="month" value={mes} onChange={(event) => setMes(event.target.value)} className="rounded border border-[#d8dfe3] px-3 py-2" /></label>
        <label><span className="mb-1 block text-xs font-medium">Tipo</span>
          <select value={papel} onChange={(event) => setPapel(event.target.value)} className="rounded border border-[#d8dfe3] px-3 py-2">
            {PAPEIS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button type="button" onClick={zip} disabled={!docs.length} className="inline-flex items-center gap-2 rounded bg-[#2693d2] px-4 py-2 text-white disabled:opacity-50"><FileArchive size={16} aria-hidden="true" /> Baixar ZIP do mês</button>
        <div className="ml-auto text-right text-[#68737a]">
          {emitidas.length > 0 && <p>Emitidas: {emitidas.length} · <b className="text-[#3f4548]">{money(totalOf('EMITIDA'))}</b></p>}
          {recebidas.length > 0 && <p>Recebidas: {recebidas.length} · <b className="text-[#3f4548]">{money(totalOf('RECEBIDA'))}</b></p>}
          {notas.some((doc) => doc.cancelada) && <p className="text-xs">Totais sem as canceladas</p>}
        </div>
      </div>
      {error && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      <div className="max-h-[60vh] overflow-auto rounded border border-[#dfe5e8]">
        <table className="w-full min-w-[760px] text-left">
          <thead className="sticky top-0 bg-[#f3f3f3]">
            <tr><th className="px-3 py-2">Nº</th><th className="px-3 py-2">Emissão</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2">Contraparte</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2"><span className="sr-only">XML</span></th></tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#78838a]">Carregando…</td></tr>}
            {!loading && docs.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#78838a]">Nenhum documento nessa competência.</td></tr>}
            {!loading && docs.map((doc) => {
              const other = doc.papel === 'EMITIDA' ? [doc.tomadorNome, doc.tomadorDoc] : [doc.emitenteNome, doc.emitenteDoc];
              return <tr key={doc.id} className={`border-t border-[#dfe5e8] ${doc.cancelada ? 'text-[#9aa5ad] line-through' : ''}`}>
                <td className="px-3 py-2">{doc.numero || '-'}</td>
                <td className="px-3 py-2">{dateBr(doc.dataEmissao)}</td>
                <td className="px-3 py-2 no-underline">{doc.tipoDocumento === 'EVENTO' ? doc.eventoDescricao : doc.papel === 'EMITIDA' ? 'Emitida' : doc.papel === 'RECEBIDA' ? 'Recebida' : 'Intermediário'}{doc.cancelada && <span className="ml-1 rounded bg-red-100 px-1 text-[10px] text-red-700">cancelada</span>}</td>
                <td className="px-3 py-2">{doc.tipoDocumento === 'EVENTO' ? <span className="text-xs">{doc.chaveAcesso}</span> : <>{other[0] || '-'}<span className="block text-xs text-[#78838a]">{other[1] || ''}</span></>}</td>
                <td className="px-3 py-2 text-right">{doc.tipoDocumento === 'EVENTO' ? '' : money(doc.valorServico)}</td>
                <td className="px-3 py-2 text-right"><button type="button" onClick={() => downloadNfseXml(doc.id, `${doc.chaveAcesso}.xml`)} aria-label={`Baixar XML da nota ${doc.numero || doc.chaveAcesso}`} className="rounded p-1 text-[#16829b] hover:bg-[#f4f7fb]"><Download size={16} /></button></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </div>
  </Dialog>;
}

function Cell({ value, onlyQtd }) {
  if (!value || (!value.qtd && !value.canceladas)) return <span className="text-[#c3cad0]">—</span>;
  return <>
    <b className="text-[#3f4548]">{value.qtd}</b>
    {!onlyQtd && value.qtd > 0 && <span className="block text-xs text-[#78838a]">{money(value.valor)}</span>}
    {value.canceladas > 0 && <span className="block text-xs text-red-600">{value.canceladas} cancelada(s)</span>}
  </>;
}

function MonthSummary() {
  const [mes, setMes] = useState(previousMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [onlyWith, setOnlyWith] = useState(false);
  const [baixando, setBaixando] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    getNotasSummary(mes).then(setData).catch((err) => setError(errorText(err, 'Não foi possível carregar o resumo.'))).finally(() => setLoading(false));
  }, [mes]);

  const linhas = (data?.clientes || []).filter((row) => (!onlyWith || row.total > 0) && `${row.nome} ${row.cnpj} ${row.codigo || ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  const soma = (campo) => linhas.reduce((acc, row) => acc + row[campo].qtd, 0);

  async function baixar(row) {
    setBaixando(row ? row.clientId : 'todos');
    setError('');
    try {
      const faltando = row ? await downloadClientAllZip(row.clientId, mes, row.nome) : await downloadAllClientsZip(mes);
      if (faltando) setError(`${faltando} arquivo(s) não estão mais no armazenamento e ficaram fora do ZIP. Use "Baixar tudo de novo" na aba Empresas e buscas.`);
    } catch (err) {
      setError(err.response?.status === 404 ? 'Nenhuma nota nesse mês.' : 'Não foi possível gerar o ZIP.');
    } finally {
      setBaixando('');
    }
  }

  return <section aria-label="Resumo do mês">
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <label className="text-sm"><span className="mb-1 block text-xs font-medium">Mês</span><input type="month" value={mes} onChange={(event) => setMes(event.target.value)} className="rounded border border-[#d8dfe3] px-3 py-2" /></label>
      <label className="relative block w-full max-w-xs">
        <span className="sr-only">Buscar cliente</span>
        <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9aa5ad]" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar cliente, CNPJ ou código" className="w-full rounded border border-[#d8dfe3] py-2 pl-9 pr-3 text-sm" />
      </label>
      <label className="flex items-center gap-2 text-sm text-[#68737a]"><input type="checkbox" checked={onlyWith} onChange={(event) => setOnlyWith(event.target.checked)} /> Só clientes com notas</label>
      <button type="button" onClick={() => baixar(null)} disabled={baixando !== '' || !linhas.some((row) => row.total)} className="ml-auto inline-flex items-center gap-2 rounded bg-[#2693d2] px-4 py-2 text-sm text-white disabled:opacity-50"><FileArchive size={16} aria-hidden="true" /> {baixando === 'todos' ? 'Gerando ZIP…' : 'ZIP de todos os clientes'}</button>
    </div>
    {error && <p role="alert" className="mb-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</p>}
    {loading ? <p className="py-10 text-center text-[#78838a]">Carregando…</p> : (
      <div className="overflow-x-auto rounded border border-[#dfe5e8]">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-[#f3f3f3]">
            <tr>
              <th rowSpan={2} className="px-4 py-2 align-bottom">Cliente</th>
              <th colSpan={2} className="border-l border-[#e2e7ea] px-4 pt-2 text-center">NFS-e</th>
              <th colSpan={2} className="border-l border-[#e2e7ea] px-4 pt-2 text-center">NF-e</th>
              <th rowSpan={2} className="border-l border-[#e2e7ea] px-4 py-2 align-bottom">NFC-e</th>
              <th rowSpan={2} className="px-4 py-2"><span className="sr-only">ZIP</span></th>
            </tr>
            <tr className="text-xs text-[#68737a]">
              <th className="border-l border-[#e2e7ea] px-4 pb-2 font-medium">Emitidas</th><th className="px-4 pb-2 font-medium">Recebidas</th>
              <th className="border-l border-[#e2e7ea] px-4 pb-2 font-medium">Emitidas</th><th className="px-4 pb-2 font-medium">Recebidas</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((row) => <tr key={row.clientId} className="border-t border-[#dfe5e8] align-top">
              <td className="px-4 py-3"><b>{row.codigo ? `${row.codigo} - ` : ''}{row.nome}</b><span className="block text-xs text-[#78838a]">{row.cnpj}{row.estado ? ` · ${row.estado}` : ''}</span></td>
              <td className="border-l border-[#eef1f3] px-4 py-3"><Cell value={row.nfseEmitidas} /></td>
              <td className="px-4 py-3"><Cell value={row.nfseRecebidas} /></td>
              <td className="border-l border-[#eef1f3] px-4 py-3"><Cell value={row.nfeEmitidas} /></td>
              <td className="px-4 py-3"><Cell value={row.nfeRecebidas} />{row.nfeResumos > 0 && <span className="block text-xs text-amber-700">+{row.nfeResumos} só em resumo</span>}</td>
              <td className="border-l border-[#eef1f3] px-4 py-3"><Cell value={row.nfce} /></td>
              <td className="px-4 py-3 text-right"><button type="button" onClick={() => baixar(row)} disabled={!row.total || baixando !== ''} aria-label={`Baixar ZIP de ${row.nome}`} className="inline-flex items-center gap-1 rounded border border-[#2693d2] px-2 py-1 text-xs text-[#16829b] disabled:opacity-40"><Download size={14} aria-hidden="true" /> {baixando === row.clientId ? 'Gerando…' : 'ZIP'}</button></td>
            </tr>)}
            {linhas.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-[#78838a]">Nenhum cliente encontrado.</td></tr>}
          </tbody>
          {linhas.length > 0 && <tfoot className="border-t-2 border-[#dfe5e8] bg-[#fafbfc] text-sm">
            <tr><td className="px-4 py-2 font-semibold">Total ({linhas.length} cliente(s))</td><td className="px-4 py-2">{soma('nfseEmitidas')}</td><td className="px-4 py-2">{soma('nfseRecebidas')}</td><td className="px-4 py-2">{soma('nfeEmitidas')}</td><td className="px-4 py-2">{soma('nfeRecebidas')}</td><td className="px-4 py-2">{soma('nfce')}</td><td /></tr>
          </tfoot>}
        </table>
      </div>
    )}
    <p className="mt-3 text-xs text-[#78838a]">O ZIP separa as pastas NFS-e, NF-e e NFC-e, cada uma em Emitidas, Recebidas, Canceladas e Eventos. No ZIP de todos os clientes, cada cliente fica numa pasta "código - nome". Notas canceladas não entram nos valores.</p>
  </section>;
}

function OfficeNfeCard({ office, onSync }) {
  const running = office.lastSyncStatus === 'EM_ANDAMENTO';
  const blocked = office.nextAllowedAt && new Date(office.nextAllowedAt) > new Date();
  const missing = !office.certificate ? 'Cadastre o certificado digital (e-CNPJ) do escritório em Configurações > Escritório.'
    : office.certificate.expired ? 'O certificado do escritório está vencido. Envie o novo em Configurações > Escritório.'
      : !office.state ? 'Preencha o estado (UF) do escritório em Configurações > Escritório.' : '';
  return <section aria-labelledby="office-nfe-title" className="mb-5 rounded border border-[#dfe5e8] bg-[#f8fbfd] p-4 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-3xl">
        <h2 id="office-nfe-title" className="text-base font-semibold">NF-e emitidas pelos clientes</h2>
        <p className="mt-1 text-[#68737a]">
          Peça a cada cliente para incluir o CNPJ do escritório <b className="select-all text-[#3f4548]">{office.cnpj}</b> no campo
          {' '}<b>autXML</b> ("autorizados a baixar o XML") do emissor de NF-e. As notas emitidas depois disso chegam aqui com o certificado do escritório
          e aparecem em "Ver NF-e" de cada cliente, na aba Emitidas. Roda sozinho todo dia às 5h.
        </p>
        <p className="mt-2 text-xs text-[#78838a]">
          {office.lastSyncAt ? <>Última busca: {dateTimeBr(office.lastSyncAt)}{office.lastSyncStatus && <span className={`ml-2 rounded px-2 py-0.5 font-semibold ${STATUS_CLASS[office.lastSyncStatus] || ''}`}>{STATUS_LABEL[office.lastSyncStatus] || office.lastSyncStatus}</span>}</> : 'Ainda não buscado.'}
          {' · '}{office.emitidas} NF-e emitida(s) recebida(s) por este caminho
        </p>
        {office.lastSyncError && <p className={`mt-1 text-xs ${office.lastSyncStatus === 'ERRO' ? 'text-red-600' : 'text-[#78838a]'}`}>{office.lastSyncError}</p>}
        {missing && <p className="mt-2 flex items-start gap-2 text-xs text-amber-800"><TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{missing}</p>}
      </div>
      <button type="button" onClick={onSync} disabled={Boolean(missing) || running || blocked} title={blocked ? `A SEFAZ libera nova consulta às ${new Date(office.nextAllowedAt).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })} (Brasília)` : undefined} className="rounded bg-[#2693d2] px-4 py-2 text-white disabled:opacity-50">
        {running ? 'Buscando…' : 'Buscar NF-e emitidas'}
      </button>
    </div>
  </section>;
}

const CIENCIA_LABEL = { PENDENTE: 'aguardando Ciência', ENVIADA: 'Ciência registrada, XML completo na próxima busca', ERRO: 'Ciência recusada' };

const LOTE = 100;

// Junta os XMLs escolhidos: arquivos .xml soltos e o conteúdo de arquivos .zip (inclusive subpastas).
async function collectXmlFiles(fileList, onProgress) {
  const out = [];
  for (const file of fileList) {
    if (/\.xml$/i.test(file.name)) { out.push({ name: file.name, blob: file }); continue; }
    if (/\.zip$/i.test(file.name)) {
      onProgress(`Abrindo ${file.name}…`);
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files).filter((entry) => !entry.dir && /\.xml$/i.test(entry.name));
      for (const entry of entries) out.push({ name: entry.name.split('/').pop(), blob: await entry.async('blob') });
    }
  }
  return out;
}

function somar(total, parte) {
  const out = { ...total };
  for (const campo of ['nfeEmitidas', 'nfeRecebidas', 'nfce', 'eventos', 'repetidos']) out[campo] = (out[campo] || 0) + (parte[campo] || 0);
  out.ignorados = [...(out.ignorados || []), ...(parte.ignorados || [])];
  out.porCliente = { ...(out.porCliente || {}) };
  for (const [id, item] of Object.entries(parte.porCliente || {})) {
    const atual = out.porCliente[id] || { cliente: item.cliente, nfeEmitidas: 0, nfeRecebidas: 0, nfce: 0, eventos: 0 };
    out.porCliente[id] = { cliente: item.cliente, nfeEmitidas: atual.nfeEmitidas + item.nfeEmitidas, nfeRecebidas: atual.nfeRecebidas + item.nfeRecebidas, nfce: atual.nfce + item.nfce, eventos: atual.eventos + item.eventos };
  }
  return out;
}

function ImportDialog({ onClose }) {
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [resumo, setResumo] = useState(null);
  const [error, setError] = useState('');

  async function run(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResumo(null);
    try {
      const xmls = await collectXmlFiles(files, setStatus);
      if (!xmls.length) throw new Error('Nenhum arquivo .xml encontrado nos arquivos escolhidos.');
      let total = {};
      for (let i = 0; i < xmls.length; i += LOTE) {
        setStatus(`Importando ${Math.min(i + LOTE, xmls.length)} de ${xmls.length} XMLs…`);
        total = somar(total, await importXmlBatch(xmls.slice(i, i + LOTE)));
        setResumo(total);
      }
      setStatus(`Concluído: ${xmls.length} XML(s) lidos.`);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Não foi possível importar.');
      setStatus('');
    } finally {
      setBusy(false);
    }
  }

  const clientes = Object.values(resumo?.porCliente || {});
  return <Dialog title="Importar XML de notas" onClose={busy ? () => {} : onClose} wide>
    <form onSubmit={run} className="p-5 text-sm">
      <p className="mb-3 text-[#68737a]">
        Envie XMLs de <b>NF-e</b>, <b>NFC-e</b> e <b>eventos</b> (cancelamento, carta de correção), soltos ou em arquivos <b>.zip</b> exportados do emissor.
        Cada nota vai sozinha para o cliente certo pelo CNPJ do emitente ou do destinatário. Notas repetidas não entram de novo. NFS-e não precisa: já vem automático.
      </p>
      <label className="block rounded border border-dashed border-[#2693d2] bg-[#f8fbfd] p-4">
        <span className="mb-2 block font-medium">Arquivos (.xml ou .zip)</span>
        <input type="file" multiple accept=".xml,.zip,application/xml,text/xml,application/zip" onChange={(event) => setFiles([...event.target.files])} disabled={busy} />
        {files.length > 0 && <span className="mt-2 block text-xs text-[#78838a]">{files.length} arquivo(s) escolhido(s)</span>}
      </label>
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={busy || !files.length} className="inline-flex items-center gap-2 rounded bg-[#2693d2] px-4 py-2 text-white disabled:opacity-50"><Upload size={16} aria-hidden="true" /> {busy ? 'Importando…' : 'Importar'}</button>
        {status && <p role="status" aria-live="polite" className="text-[#68737a]">{status}</p>}
      </div>
      {error && <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      {resumo && <div className="mt-5">
        <p className="mb-2 font-semibold">
          {resumo.nfeEmitidas || 0} NF-e emitida(s) · {resumo.nfeRecebidas || 0} NF-e recebida(s) · {resumo.nfce || 0} NFC-e · {resumo.eventos || 0} evento(s)
          {resumo.repetidos ? ` · ${resumo.repetidos} já estavam no sistema` : ''}
        </p>
        {clientes.length > 0 && <table className="mb-3 w-full text-left">
          <thead className="bg-[#f3f3f3]"><tr><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">NF-e emitidas</th><th className="px-3 py-2">NF-e recebidas</th><th className="px-3 py-2">NFC-e</th><th className="px-3 py-2">Eventos</th></tr></thead>
          <tbody>{clientes.map((item) => <tr key={item.cliente} className="border-t"><td className="px-3 py-2">{item.cliente}</td><td className="px-3 py-2">{item.nfeEmitidas}</td><td className="px-3 py-2">{item.nfeRecebidas}</td><td className="px-3 py-2">{item.nfce}</td><td className="px-3 py-2">{item.eventos}</td></tr>)}</tbody>
        </table>}
        {resumo.ignorados?.length > 0 && <details className="rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <summary className="cursor-pointer">{resumo.ignorados.length} arquivo(s) não importado(s)</summary>
          <ul className="mt-2 max-h-48 list-disc overflow-auto pl-5 text-xs">{resumo.ignorados.slice(0, 200).map((item, i) => <li key={i}><b>{item.arquivo}</b>: {item.motivo}</li>)}</ul>
        </details>}
      </div>}
    </form>
  </Dialog>;
}

function NfceDialog({ client, onClose }) {
  const [mes, setMes] = useState(previousMonth());
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    listNfceDocuments(client.id, { mes })
      .then(setDocs)
      .catch((err) => setError(errorText(err, 'Não foi possível carregar as NFC-e.')))
      .finally(() => setLoading(false));
  }, [client.id, mes]);

  const validas = docs.filter((doc) => !doc.cancelada);
  const total = validas.reduce((sum, doc) => sum + (doc.valorTotal || 0), 0);

  async function zip() {
    setError('');
    try { await downloadNfceZip(client.id, { mes }, client.name); } catch (err) {
      setError(err.response?.status === 404 ? 'Nenhuma NFC-e nesse mês.' : 'Não foi possível gerar o ZIP.');
    }
  }

  return <Dialog title={`NFC-e emitidas por ${client.name}`} onClose={onClose} wide>
    <div className="p-5 text-sm">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label><span className="mb-1 block text-xs font-medium">Mês de emissão</span><input type="month" value={mes} onChange={(event) => setMes(event.target.value)} className="rounded border border-[#d8dfe3] px-3 py-2" /></label>
        <button type="button" onClick={zip} disabled={!docs.length} className="inline-flex items-center gap-2 rounded bg-[#2693d2] px-4 py-2 text-white disabled:opacity-50"><FileArchive size={16} aria-hidden="true" /> Baixar ZIP do mês</button>
        <div className="ml-auto text-right text-[#68737a]">
          <p>{validas.length} nota(s) · <b className="text-[#3f4548]">{money(total)}</b></p>
          {docs.length > validas.length && <p className="text-xs">{docs.length - validas.length} cancelada(s)</p>}
        </div>
      </div>
      {error && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      <div className="max-h-[60vh] overflow-auto rounded border border-[#dfe5e8]">
        <table className="w-full min-w-[640px] text-left">
          <thead className="sticky top-0 bg-[#f3f3f3]">
            <tr><th className="px-3 py-2">Nº</th><th className="px-3 py-2">Série</th><th className="px-3 py-2">Emissão</th><th className="px-3 py-2">Consumidor</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2"><span className="sr-only">XML</span></th></tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#78838a]">Carregando…</td></tr>}
            {!loading && docs.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#78838a]">Nenhuma NFC-e nesse mês.</td></tr>}
            {!loading && docs.map((doc) => <tr key={doc.id} className={`border-t border-[#dfe5e8] ${doc.cancelada ? 'text-[#9aa5ad] line-through' : ''}`}>
              <td className="px-3 py-2">{doc.numero || '-'}</td>
              <td className="px-3 py-2">{doc.serie || '-'}</td>
              <td className="px-3 py-2">{dateTimeBr(doc.dataEmissao)}</td>
              <td className="px-3 py-2 text-xs">{doc.destinatarioDoc || 'Não identificado'}{doc.cancelada && <span className="ml-1 rounded bg-red-100 px-1 text-[10px] text-red-700">cancelada</span>}</td>
              <td className="px-3 py-2 text-right">{money(doc.valorTotal)}</td>
              <td className="px-3 py-2 text-right"><button type="button" onClick={() => downloadNfceXml(doc.id, `${doc.chaveAcesso}.xml`)} aria-label={`Baixar XML da NFC-e ${doc.numero || doc.chaveAcesso}`} className="rounded p-1 text-[#16829b] hover:bg-[#f4f7fb]"><Download size={16} /></button></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-[#78838a]">Em São Paulo vêm do serviço da SEFAZ-SP, com o certificado da própria empresa (últimos 100 dias, busca todo dia às 5h). Nos outros estados, entram pelo botão Importar XML.</p>
    </div>
  </Dialog>;
}

const NFE_ABAS = [['RECEBIDA', 'Recebidas'], ['EMITIDA', 'Emitidas'], ['', 'Todas']];

function NfeDialog({ client, onClose }) {
  const [mes, setMes] = useState(previousMonth());
  const [papel, setPapel] = useState('RECEBIDA');
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    listNfeDocuments(client.id, { mes, ...(papel ? { papel } : {}) })
      .then(setDocs)
      .catch((err) => setError(errorText(err, 'Não foi possível carregar as NF-e.')))
      .finally(() => setLoading(false));
  }, [client.id, mes, papel]);

  // Quando a nota completa já chegou, o resumo da mesma chave não precisa aparecer.
  const completas = new Set(docs.filter((doc) => doc.tipo === 'NFE').map((doc) => doc.chaveAcesso));
  const visiveis = docs.filter((doc) => !(doc.tipo === 'RESUMO' && completas.has(doc.chaveAcesso)));
  const notas = visiveis.filter((doc) => doc.tipo !== 'EVENTO');
  const total = notas.filter((doc) => !doc.cancelada).reduce((sum, doc) => sum + (doc.valorTotal || 0), 0);
  const resumos = notas.filter((doc) => doc.tipo === 'RESUMO').length;

  async function zip() {
    setError('');
    try { await downloadNfeZip(client.id, { mes, ...(papel ? { papel } : {}) }, client.name); } catch (err) {
      setError(err.response?.status === 404 ? 'Nenhuma NF-e completa nesse mês (resumos não entram no ZIP).' : 'Não foi possível gerar o ZIP.');
    }
  }

  return <Dialog title={`NF-e de ${client.name}`} onClose={onClose} wide>
    <div className="p-5 text-sm">
      <div role="tablist" aria-label="Tipo de NF-e" className="mb-4 inline-flex rounded border border-[#d8dfe3] p-1">
        {NFE_ABAS.map(([value, label]) => <button key={label} type="button" role="tab" aria-selected={papel === value} onClick={() => setPapel(value)} className={`rounded px-4 py-1.5 ${papel === value ? 'bg-[#e5f6fb] font-semibold text-[#16829b]' : 'text-[#68737a]'}`}>{label}</button>)}
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label><span className="mb-1 block text-xs font-medium">Mês de emissão</span><input type="month" value={mes} onChange={(event) => setMes(event.target.value)} className="rounded border border-[#d8dfe3] px-3 py-2" /></label>
        <button type="button" onClick={zip} disabled={!notas.length} className="inline-flex items-center gap-2 rounded bg-[#2693d2] px-4 py-2 text-white disabled:opacity-50"><FileArchive size={16} aria-hidden="true" /> Baixar ZIP do mês</button>
        <div className="ml-auto text-right text-[#68737a]">
          <p>{notas.length} nota(s) · <b className="text-[#3f4548]">{money(total)}</b></p>
          {resumos > 0 && <p className="text-xs">{resumos} ainda só em resumo</p>}
        </div>
      </div>
      {error && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      <div className="max-h-[60vh] overflow-auto rounded border border-[#dfe5e8]">
        <table className="w-full min-w-[760px] text-left">
          <thead className="sticky top-0 bg-[#f3f3f3]">
            <tr><th className="px-3 py-2">Nº</th><th className="px-3 py-2">Emissão</th><th className="px-3 py-2">{papel === 'EMITIDA' ? 'Cliente (destinatário)' : papel === 'RECEBIDA' ? 'Fornecedor' : 'Fornecedor / destinatário'}</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2"><span className="sr-only">XML</span></th></tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#78838a]">Carregando…</td></tr>}
            {!loading && visiveis.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#78838a]">Nenhuma NF-e nesse mês.</td></tr>}
            {!loading && visiveis.map((doc) => <tr key={doc.id} className={`border-t border-[#dfe5e8] ${doc.cancelada ? 'text-[#9aa5ad] line-through' : ''}`}>
              <td className="px-3 py-2">{doc.numero || '-'}</td>
              <td className="px-3 py-2">{dateBr(doc.dataEmissao)}</td>
              <td className="px-3 py-2">{doc.tipo === 'EVENTO' ? <span className="text-xs">{doc.chaveAcesso}</span> : doc.papel === 'EMITIDA' ? <>{doc.destinatarioNome || '-'}<span className="block text-xs text-[#78838a]">{doc.destinatarioDoc || ''} · emitida</span></> : <>{doc.emitenteNome || '-'}<span className="block text-xs text-[#78838a]">{doc.emitenteDoc || ''}</span></>}</td>
              <td className="px-3 py-2 text-xs">
                {doc.tipo === 'EVENTO' ? doc.eventoDescricao : doc.tipo === 'NFE' ? 'XML completo' : (CIENCIA_LABEL[doc.ciencia] || 'Resumo')}
                {doc.ciencia === 'ERRO' && doc.cienciaErro && <span className="block text-red-600">{doc.cienciaErro}</span>}
                {doc.cancelada && <span className="ml-1 rounded bg-red-100 px-1 text-[10px] text-red-700">cancelada</span>}
              </td>
              <td className="px-3 py-2 text-right">{doc.tipo === 'EVENTO' ? '' : money(doc.valorTotal)}</td>
              <td className="px-3 py-2 text-right"><button type="button" onClick={() => downloadNfeXml(doc.id, `${doc.chaveAcesso}.xml`)} aria-label={`Baixar XML da NF-e ${doc.numero || doc.chaveAcesso}`} className="rounded p-1 text-[#16829b] hover:bg-[#f4f7fb]"><Download size={16} /></button></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-[#78838a]">A SEFAZ entrega primeiro um resumo. O sistema registra a Ciência da Operação (não é confirmação da compra) e o XML completo chega na busca seguinte. As emitidas pela empresa só chegam se ela incluir o CNPJ do escritório no autXML das notas.</p>
    </div>
  </Dialog>;
}
