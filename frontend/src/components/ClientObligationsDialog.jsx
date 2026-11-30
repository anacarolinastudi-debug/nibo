import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import api from '../api/client';

// Grupos de obrigações sugeridos para cada regime tributário (pelo apelido do grupo).
const suggestedGroups = { MEI: ['MEI'], SIMPLES_NACIONAL: ['SN-COM', 'SN-SERV'], LUCRO_PRESUMIDO: ['LP'], LUCRO_REAL: ['LR'] };

function todayInput() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function ClientObligationsDialog({ client, justCreated, onClose, onSaved }) {
  const [obligations, setObligations] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selected, setSelected] = useState([]);
  const [startsAt, setStartsAt] = useState(todayInput);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [obligationResult, groupResult] = await Promise.all([api.get('/obligations'), api.get('/obligations/groups/list')]);
      setObligations(obligationResult.data.filter((item) => item.status === 'ATIVO'));
      setGroups(groupResult.data);
    } catch {
      setError('Não foi possível carregar as obrigações.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const groupOptions = useMemo(() => {
    const activeIds = new Set(obligations.map((item) => item.id));
    const suggested = suggestedGroups[client.taxRegime] || [];
    return groups
      .map((group) => ({ ...group, ids: group.items.map((item) => item.obligationId).filter((id) => activeIds.has(id)), suggested: suggested.includes(group.nickname) }))
      .filter((group) => group.ids.length)
      .sort((a, b) => Number(b.suggested) - Number(a.suggested));
  }, [groups, obligations, client.taxRegime]);

  const departments = useMemo(() => {
    const term = query.trim().toLowerCase();
    const result = {};
    obligations
      .filter((item) => `${item.name} ${item.nickname || ''}`.toLowerCase().includes(term))
      .forEach((item) => { (result[item.department] ||= []).push(item); });
    return Object.entries(result).sort(([a], [b]) => a.localeCompare(b));
  }, [obligations, query]);

  const toggle = (id) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  function toggleGroup(group) {
    const all = group.ids.every((id) => selected.includes(id));
    setSelected((current) => (all ? current.filter((id) => !group.ids.includes(id)) : [...new Set([...current, ...group.ids])]));
  }

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.post('/obligations/links/bulk', { clientId: client.id, obligationIds: selected, startsAt: new Date(`${startsAt}T12:00:00`).toISOString() });
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Não foi possível vincular as obrigações.');
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="link-title" className="absolute inset-y-0 right-0 flex w-[min(820px,96vw)] flex-col bg-white shadow-xl">
        <header className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 id="link-title" className="text-2xl font-semibold">Vincular obrigações</h2>
            <p className="text-sm text-[#68737a]">{justCreated ? `${client.name} foi cadastrado. Escolha as obrigações dele.` : client.name}</p>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose}><X /></button>
        </header>
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          <label className="block max-w-xs text-sm"><span className="mb-1 block font-medium">Data de início das obrigações<b className="ml-1 text-red-600">*</b></span><input required type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="h-10 w-full rounded border border-[#d8dfe3] px-3" /><small className="mt-1 block text-[#68737a]">Vencimentos antes desta data não geram tarefa.</small></label>
          {loading && <p className="text-sm text-[#68737a]">Carregando obrigações…</p>}
          {!loading && !obligations.length && !error && <p className="text-sm text-[#68737a]">Nenhuma obrigação ativa cadastrada.</p>}
          {groupOptions.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Marcar um grupo inteiro</h3>
              <div className="flex flex-wrap gap-2">
                {groupOptions.map((group) => {
                  const all = group.ids.every((id) => selected.includes(id));
                  return <button key={group.id} type="button" aria-pressed={all} onClick={() => toggleGroup(group)} className={`rounded border px-3 py-1.5 text-sm ${all ? 'border-[#2693d2] bg-[#2693d2] text-white' : 'border-[#d8dfe3] text-[#16829b]'}`}>{group.name} ({group.ids.length}){group.suggested && <span className="ml-1 text-xs opacity-80">· sugerido</span>}</button>;
                })}
              </div>
            </section>
          )}
          {obligations.length > 0 && <label className="flex h-10 items-center gap-2 rounded border px-3"><Search size={16} /><input aria-label="Buscar obrigação" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar obrigação" className="w-full text-sm outline-none" /></label>}
          {departments.map(([department, items]) => (
            <section key={department}>
              <h3 className="mb-2 font-semibold">{department}</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {items.map((item) => <label key={item.id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 text-sm hover:bg-[#f4f7fb]"><input type="checkbox" className="mt-1" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} /> {item.name}</label>)}
              </div>
            </section>
          ))}
        </div>
        {error && <p role="alert" className="border-t bg-red-50 px-6 py-3 text-sm text-red-700">{error} {!obligations.length && <button type="button" onClick={load} className="underline">Tentar de novo</button>}</p>}
        <footer className="flex items-center justify-end gap-3 border-t p-4">
          <span className="mr-auto pl-2 text-sm text-[#68737a]">{selected.length} selecionada{selected.length === 1 ? '' : 's'}</span>
          <button type="button" onClick={onClose} className="px-5 py-2 text-[#16829b]">Vincular depois</button>
          <button disabled={saving || !selected.length || !startsAt} className="rounded bg-[#2693d2] px-6 py-2 text-white disabled:opacity-50">{saving ? 'Vinculando...' : 'Vincular obrigações'}</button>
        </footer>
      </form>
    </div>
  );
}
