import React, { useEffect, useState } from 'react';
import { Building2, Pencil, Plus, ShieldCheck, X } from 'lucide-react';
import api from '../api/client';
import { MODULES } from '../lib/modules';

// Caixinhas com os itens do menu. `available` limita aos itens que a empresa tem.
export function ModuleCheckboxes({ value, onChange, available }) {
  const options = MODULES.filter((m) => !available || available.includes(m.key));
  const set = new Set(value);
  const toggle = (key) => onChange(options.map((m) => m.key).filter((k) => (k === key ? !set.has(k) : set.has(k))));
  return <div>
    <div className="mb-2 flex gap-3 text-xs">
      <button type="button" onClick={() => onChange(options.map((m) => m.key))} className="text-[#16829b] hover:underline">Marcar todos</button>
      <button type="button" onClick={() => onChange([])} className="text-[#16829b] hover:underline">Desmarcar todos</button>
    </div>
    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
      {options.map((m) => <label key={m.key} className="flex items-center gap-2"><input type="checkbox" checked={set.has(m.key)} onChange={() => toggle(m.key)} /> {m.label}</label>)}
    </div>
  </div>;
}

const resumo = (modules) => (modules === null || modules === undefined ? 'Todos os itens' : `${modules.length} de ${MODULES.length} itens`);

function Modal({ title, onClose, children, width = 'w-[560px]' }) {
  return <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30">
    <div role="dialog" aria-label={title} className={`${width} max-h-[90vh] overflow-y-auto rounded-lg bg-white p-6 shadow-xl`}>
      <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><button type="button" onClick={onClose} aria-label="Fechar"><X size={20} /></button></div>
      {children}
    </div>
  </div>;
}

const input = 'h-10 w-full rounded border border-[#dfe5e8] px-3 text-sm';
const errorText = (err, fallback) => err.response?.data?.details?.[0]?.mensagem || err.response?.data?.details?.[0]?.message || err.response?.data?.error || fallback;

function NewFirmModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ firmName: '', firmCnpj: '', adminName: '', adminEmail: '', adminPassword: '' });
  const [modules, setModules] = useState(MODULES.map((m) => m.key));
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  async function save(e) {
    e.preventDefault();
    if (!modules.length) { window.alert('Escolha pelo menos um item do menu.'); return; }
    setSaving(true);
    try { await api.post('/firms', { ...form, modules }); onSaved(); } catch (err) { window.alert(errorText(err, 'Não foi possível cadastrar a empresa.')); } finally { setSaving(false); }
  }
  return <Modal title="Nova empresa" onClose={onClose}>
    <form onSubmit={save} className="space-y-4 text-sm">
      <p className="text-xs text-[#68737a]">A empresa nova usa o sistema separada da Young: tem os próprios clientes, equipe e dados, e não vê nada daqui.</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 block"><span className="mb-1 block text-xs font-medium">Nome da empresa</span><input required value={form.firmName} onChange={set('firmName')} className={input} /></label>
        <label className="block"><span className="mb-1 block text-xs font-medium">CNPJ</span><input required value={form.firmCnpj} onChange={set('firmCnpj')} className={input} /></label>
        <span />
        <label className="block"><span className="mb-1 block text-xs font-medium">Nome do responsável</span><input required value={form.adminName} onChange={set('adminName')} className={input} /></label>
        <label className="block"><span className="mb-1 block text-xs font-medium">E-mail de acesso do responsável</span><input required type="email" value={form.adminEmail} onChange={set('adminEmail')} className={input} /></label>
        <label className="block"><span className="mb-1 block text-xs font-medium">Senha temporária (mín. 8)</span><input required minLength={8} type="text" autoComplete="off" value={form.adminPassword} onChange={set('adminPassword')} className={input} /></label>
      </div>
      <fieldset className="rounded border border-[#dfe5e8] p-3">
        <legend className="px-1 text-xs font-semibold">O que essa empresa pode acessar</legend>
        <ModuleCheckboxes value={modules} onChange={setModules} />
      </fieldset>
      <p className="text-xs text-[#68737a]">O responsável entra como administrador da nova empresa e pode cadastrar a equipe dele, escolhendo o acesso de cada pessoa dentro desses itens. Passe a senha temporária por um canal seguro e peça para ele trocar.</p>
      <div className="flex justify-end gap-3"><button type="button" onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button><button disabled={saving} className="rounded bg-[#2693d2] px-5 py-2.5 text-white disabled:opacity-50">{saving ? 'Salvando…' : 'Cadastrar empresa'}</button></div>
    </form>
  </Modal>;
}

function FirmModulesModal({ firm, onClose, onSaved }) {
  const [modules, setModules] = useState(firm.modules ?? MODULES.map((m) => m.key));
  const [saving, setSaving] = useState(false);
  async function save() {
    if (!modules.length) { window.alert('Escolha pelo menos um item do menu.'); return; }
    setSaving(true);
    try { await api.put(`/firms/${firm.id}/modules`, { modules }); onSaved(); } catch (err) { window.alert(errorText(err, 'Não foi possível salvar os acessos.')); } finally { setSaving(false); }
  }
  return <Modal title={`Acessos de ${firm.name}`} onClose={onClose}>
    <ModuleCheckboxes value={modules} onChange={setModules} />
    <p className="mt-3 text-xs text-[#68737a]">Vale para todas as pessoas dessa empresa em até 30 segundos. Quem já está com o sistema aberto vê o menu novo ao recarregar a página.</p>
    <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button><button type="button" onClick={save} disabled={saving} className="rounded bg-[#2693d2] px-5 py-2.5 text-white disabled:opacity-50">Salvar</button></div>
  </Modal>;
}

export function FirmsTab() {
  const [firms, setFirms] = useState([]);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const load = () => api.get('/firms').then(({ data }) => setFirms(data)).catch((err) => setError(errorText(err, 'Não foi possível carregar as empresas.')));
  useEffect(() => { load(); }, []);
  return <div className="max-w-5xl p-8 text-sm">
    <div className="mb-5 flex items-center justify-between">
      <div><h1 className="text-2xl font-semibold">Empresas</h1><p className="mt-1 text-[#68737a]">Outras empresas que usam o sistema, cada uma com os próprios dados, e os itens do menu que cada uma pode acessar.</p></div>
      <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-2 rounded bg-[#2693d2] px-5 py-2.5 text-white"><Plus size={17} /> Nova empresa</button>
    </div>
    {error && <p role="alert" className="mb-3 text-red-700">{error}</p>}
    <div className="overflow-hidden rounded border border-[#dfe5e8]">
      <table className="w-full text-left">
        <thead className="bg-[#f3f3f3]"><tr><th className="px-4 py-3">Empresa</th><th className="px-4 py-3">CNPJ</th><th className="px-4 py-3">Pessoas</th><th className="px-4 py-3">Acessos</th><th className="px-4 py-3"><span className="sr-only">Ações</span></th></tr></thead>
        <tbody>
          {firms.map((firm) => <tr key={firm.id} className="border-t border-[#dfe5e8]">
            <td className="px-4 py-3 font-medium"><span className="flex items-center gap-2"><Building2 size={15} className="text-[#8b98a1]" /> {firm.name}</span></td>
            <td className="px-4 py-3">{firm.cnpj}</td>
            <td className="px-4 py-3">{firm.users ?? '—'}</td>
            <td className="px-4 py-3">{firm.canManageFirms ? <span className="flex items-center gap-1 text-[#16829b]"><ShieldCheck size={14} /> Dona do sistema (todos)</span> : resumo(firm.modules)}</td>
            <td className="px-4 py-3 text-right">{!firm.canManageFirms && <button type="button" onClick={() => setEditing(firm)} className="inline-flex items-center gap-1 text-[#16829b] hover:underline"><Pencil size={13} /> Acessos</button>}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {creating && <NewFirmModal onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(); }} />}
    {editing && <FirmModulesModal firm={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
  </div>;
}

// Acessos de uma pessoa da equipe (só para perfil Personalizado).
export function UserAccessModal({ user, available, onClose, onSaved }) {
  const [modules, setModules] = useState(Array.isArray(user.modules) ? user.modules.filter((k) => available.includes(k)) : available);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try { await api.put(`/users/${user.id}`, { modules }); onSaved(); } catch (err) { window.alert(errorText(err, 'Não foi possível salvar os acessos.')); } finally { setSaving(false); }
  }
  return <Modal title={`Acessos de ${user.name}`} onClose={onClose} width="w-[520px]">
    <ModuleCheckboxes value={modules} onChange={setModules} available={available} />
    <p className="mt-3 text-xs text-[#68737a]">Só aparecem os itens liberados para a sua empresa. A pessoa vê o menu novo ao recarregar a página.</p>
    <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button><button type="button" onClick={save} disabled={saving} className="rounded bg-[#2693d2] px-5 py-2.5 text-white disabled:opacity-50">Salvar</button></div>
  </Modal>;
}
