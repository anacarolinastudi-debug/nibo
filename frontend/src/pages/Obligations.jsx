import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, ClipboardList, Link2, ListChecks, Mail, MessageCircle, MessageSquare, MoreVertical, PanelLeftClose, PanelLeftOpen, Pencil, Send, Settings, Trash2, Users, WalletCards, X } from 'lucide-react';
import { obligations as seedObligations } from '../data/niboMockData';
import api from '../api/client';
import { fetchStoredFileUrl } from '../utils/openStoredFile';
import FirmHeader from '../components/FirmHeader';
import NiboRail from '../components/NiboRail';
import ContentMenuLink from '../components/ContentMenuLink';
import SideMenuSection from '../components/SideMenuSection';

const tabs = ['Calendário', 'Planilha', 'Kanban', 'Conferência', 'Protocolos', 'Relatórios', 'Configurações'];
const departments = ['Departamento Fiscal', 'Departamento Contabil', 'Departamento Pessoal', 'Departamento de Registro', 'Departamento Financeiro'];
const obligationNames = seedObligations.map((item) => item[0]);
const monthLabels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const statusColors = {
  overdue: 'bg-red-500 text-white',
  dueToday: 'bg-amber-300 text-ink',
  openOnTime: 'bg-zinc-300 text-ink',
  inProgress: 'bg-sky-300 text-sky-950',
  doneOnTime: 'bg-emerald-300 text-ink',
  doneLate: 'bg-rose-300 text-ink',
  noMovement: 'bg-sky-300 text-sky-950',
  withMovement: 'bg-amber-300 text-amber-950',
};
const movementStorageKey = 'youngTaskMovementStatus';
const kanbanColumnsStorageKey = 'youngObligationsKanbanColumns';
const kanbanCustomStatusStorageKey = 'youngObligationsKanbanCustomStatus';
const defaultKanbanColumns = [
  { id: 'open', label: 'Aberta', taskStatus: 'EM_ABERTO' },
  { id: 'progress', label: 'Em andamento', taskStatus: 'EM_ANDAMENTO' },
  { id: 'done', label: 'Concluída', taskStatus: 'CONCLUIDA' },
];

function getStoredMovementStatuses() {
  try {
    return JSON.parse(localStorage.getItem(movementStorageKey) || '{}');
  } catch {
    return {};
  }
}

function getStoredKanbanColumns() {
  try {
    const parsed = JSON.parse(localStorage.getItem(kanbanColumnsStorageKey) || '[]');
    return Array.isArray(parsed) && parsed.length ? parsed : defaultKanbanColumns;
  } catch {
    return defaultKanbanColumns;
  }
}

function getStoredKanbanCustomStatuses() {
  try {
    return JSON.parse(localStorage.getItem(kanbanCustomStatusStorageKey) || '{}');
  } catch {
    return {};
  }
}

function storeKanbanCustomStatus(id, columnId, year, month) {
  const current = getStoredKanbanCustomStatuses();
  const key = statusStorageKey(id, year, month);
  if (columnId) {
    current[key] = columnId;
  } else {
    delete current[key];
  }
  localStorage.setItem(kanbanCustomStatusStorageKey, JSON.stringify(current));
}

function statusStorageKey(id, year, month) {
  return `${id}:${year}-${month + 1}`;
}

function storeMovementStatus(id, taskStatus, year, month) {
  const current = getStoredMovementStatuses();
  const key = statusStorageKey(id, year, month);
  if (taskStatus === 'SEM_MOVIMENTO' || taskStatus === 'COM_MOVIMENTO') {
    current[key] = taskStatus;
  } else {
    delete current[key];
  }
  localStorage.setItem(movementStorageKey, JSON.stringify(current));
}

function AppShell({ activeTab, setActiveTab, children }) {
  const [openSection, setOpenSection] = useState('obrigacoes');
  const [sidebarHidden, setSidebarHidden] = useState(() => localStorage.getItem('obligationsSidebarHidden') === 'true');
  const toggleSection = (key) => setOpenSection((current) => (current === key ? null : key));
  const toggleSidebar = () => {
    setSidebarHidden((current) => {
      localStorage.setItem('obligationsSidebarHidden', String(!current));
      return !current;
    });
  };

  return (
    <div className="nibo-ui min-h-screen bg-white text-[#3f4548]">
      <NiboRail />

      <aside className={`fixed inset-y-0 left-[46px] z-10 flex w-[236px] flex-col border-r border-[#dfe5e8] bg-[#f4f7fb] transition-transform duration-200 ${sidebarHidden ? '-translate-x-[236px]' : 'translate-x-0'}`}>
        <div className="flex h-[58px] shrink-0 items-center justify-between border-b border-[#dfe5e8] px-5">
          <h1 className="text-xl text-[#444]">Contador</h1>
          <button onClick={toggleSidebar} title="Ocultar menu lateral" aria-label="Ocultar menu lateral" className="rounded p-1 text-[#8b98a1] hover:bg-white hover:text-[#16829b]">
            <PanelLeftClose size={17} />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-5 py-4 text-sm">
          <MenuSection title="OPERAÇÃO" />
          <SideMenuSection icon={ClipboardCheck} label="Obrigações" to="/" active open={openSection === 'obrigacoes'} onToggle={() => toggleSection('obrigacoes')}>
            {tabs.map((tab) => (
              <button key={tab} onClick={() => setActiveTab(tab)} className={`block w-full rounded px-3 py-2 text-left ${activeTab === tab ? 'bg-[#dce5ef] text-[#2f3a42]' : 'text-[#6d7479] hover:bg-white'}`}>
                {tab}
              </button>
            ))}
          </SideMenuSection>
          <SideMenuSection icon={ListChecks} label="Tarefas & Processos" to="/demandas" open={openSection === 'tarefas'} onToggle={() => toggleSection('tarefas')}>
            {['Tarefas', 'Processos', 'Configurações'].map((item) => (
              <Link key={item} to="/demandas" className="block rounded px-3 py-2 text-[#68737a] hover:bg-white">{item}</Link>
            ))}
          </SideMenuSection>
          <Link to="/relacionamento" className="mb-4 mt-1 flex items-center gap-2 text-[#69747b]"><MessageCircle size={16} /> Relacionamento</Link>
          <Link to="/radar-ecac" className="mb-5 flex items-center gap-2 text-[#69747b]">
            Radar e-CAC <b className="rounded bg-emerald-400 px-1.5 py-0.5 text-[10px] text-white">NOVO</b>
          </Link>
          <Link to="/financeiro" className="mb-5 flex items-center gap-2 text-[#69747b]"><WalletCards size={16} /> Financeiro</Link>
          <ContentMenuLink />
          <MenuSection title="CADASTROS" />
          <SideMenuSection icon={Users} label="Clientes" to="/clientes" open={openSection === 'clientes'} onToggle={() => toggleSection('clientes')}>
            {['Meus clientes', 'Contatos'].map((item) => (
              <Link key={item} to="/clientes" className="block rounded px-3 py-2 text-[#68737a] hover:bg-white">{item}</Link>
            ))}
          </SideMenuSection>
          <Link to="/formularios" className="mb-4 flex items-center gap-2 text-[#69747b]"><ClipboardList size={16} /> Formulários</Link>
          <Link to="/configuracoes" className="mb-4 flex items-center gap-2 text-[#69747b]"><Settings size={16} /> Configurações</Link>
        </nav>
      </aside>

      {sidebarHidden && (
        <button
          onClick={toggleSidebar}
          title="Mostrar menu lateral"
          aria-label="Mostrar menu lateral"
          className="fixed left-[54px] top-[72px] z-20 rounded-r border border-l-0 border-[#dfe5e8] bg-white px-2 py-2 text-[#16829b] shadow-sm hover:bg-[#eef7fb]"
        >
          <PanelLeftOpen size={18} />
        </button>
      )}

      <main className={`${sidebarHidden ? 'ml-[46px]' : 'ml-[282px]'} min-h-screen transition-[margin] duration-200`}>
        <FirmHeader />
        <div className="flex h-[45px] items-end gap-14 border-b border-[#dfe5e8] px-5 text-sm">
          <span className="pb-3 font-semibold">Obrigações</span>
          {tabs.map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`h-full border-b-2 px-1 ${activeTab === tab ? 'border-[#003f82] font-semibold text-[#202427]' : 'border-transparent text-[#666]'}`}>
              {tab}
            </button>
          ))}
        </div>
        {children}
      </main>
    </div>
  );
}


function MenuSection({ title }) {
  return <div className="mb-4 border-t border-[#dfe5e8] pt-4 text-xs font-semibold text-[#7b858c]">{title}</div>;
}

function Badge({ value, color }) {
  return <span className={`inline-grid h-5 min-w-5 place-items-center rounded-full px-1 text-xs ${statusColors[color] || statusColors.openOnTime}`}>{value}</span>;
}

function SelectField({ label, value, onChange, options }) {
  const normalized = options.map((option) => (typeof option === 'object' ? option : { value: option, label: option }));
  return (
    <label className="block text-sm">
      <span className="mb-1 block">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded border border-[#dfe5e8] bg-white px-3 text-[#3f4548]">
        {normalized.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function TextField({ label, value, onChange, placeholder }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block">{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="h-10 w-full rounded border border-[#dfe5e8] bg-white px-3 text-[#3f4548]" />
    </label>
  );
}

function DateField({ label, value, onChange }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block">{label}</span>
      <input type="date" value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded border border-[#dfe5e8] bg-white px-3 text-[#3f4548]" />
    </label>
  );
}

function loadLinkedCalendarTasks({ year, month, setTasks, setLoading, includeUndatedDemands = false }) {
  let active = true;
  setLoading?.(true);
  Promise.all([api.get('/obligations/links/matrix'), api.get('/demands')])
    .then(([linksResponse, demandsResponse]) => {
      if (!active) return;
      setTasks([
        ...buildCalendarTasks(linksResponse.data.links || [], year, month),
        ...buildDemandCalendarTasks(demandsResponse.data || [], year, month, { includeUndated: includeUndatedDemands }),
      ]);
    })
    .catch(() => {
      if (active) setTasks([]);
    })
    .finally(() => {
      if (active) setLoading?.(false);
    });
  return () => { active = false; };
}

async function setLinkedTaskStatus({ id, taskStatus, tasks, setTasks, year, month, today }) {
  const target = tasks.find((task) => task.id === id);
  if (!target) return;
  const statusDate = target.dueDate ? new Date(target.dueDate) : new Date(year, month, target.day || today.getDate());
  const currentStatus = statusForDate(target, statusDate, today);
  const nextStatus = calendarStatusFromTaskStatus(taskStatus, currentStatus);

  setTasks((current) => current.map((task) => (
    task.id === id ? { ...task, status: nextStatus, taskStatus } : task
  )));

  try {
    if (target.source === 'demand') {
      const demandStatus = taskStatus === 'CONCLUIDA' ? 'DONE' : taskStatus === 'EM_ANDAMENTO' ? 'IN_PROGRESS' : 'PENDING';
      await api.patch(`/demands/${target.demandId}/status`, { status: demandStatus });
      return;
    }
    await api.put(`/obligations/links/${id}/status`, { taskStatus, year, month: month + 1 });
    storeMovementStatus(id, taskStatus, year, month);
  } catch (error) {
    const canFallback = error.response?.status === 400 && ['SEM_MOVIMENTO', 'COM_MOVIMENTO'].includes(taskStatus);
    if (canFallback) {
      try {
        await api.put(`/obligations/links/${id}/status`, { taskStatus: 'CONCLUIDA', year, month: month + 1 });
        storeMovementStatus(id, taskStatus, year, month);
        return;
      } catch {
        // Se a baixa simples também falhar, volta ao estado anterior abaixo.
      }
    }
    storeMovementStatus(id, target.taskStatus, year, month);
    setTasks((current) => current.map((task) => (task.id === id ? target : task)));
    window.alert(error.response?.data?.error || 'Não foi possível salvar a baixa da tarefa.');
  }
}

async function toggleLinkedTask({ id, tasks, setTasks, year, month, today }) {
  const target = tasks.find((task) => task.id === id);
  if (!target) return;
  const currentStatus = statusForDate(target, new Date(year, month, target.day), today);
  await setLinkedTaskStatus({
    id,
    taskStatus: isDoneStatus(currentStatus) ? 'EM_ABERTO' : 'CONCLUIDA',
    tasks,
    setTasks,
    year,
    month,
    today,
  });
}

function Calendar({ tasks, setTasks, reloadKey }) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [month, setMonth] = useState(today.getMonth());
  const [year, setYear] = useState(today.getFullYear());
  const [selectedDay, setSelectedDay] = useState(today.getDate());
  const [viewBy, setViewBy] = useState('atividade');
  const [showDone, setShowDone] = useState(true);
  const [expandedClient, setExpandedClient] = useState(null);
  const [loadingCalendar, setLoadingCalendar] = useState(false);

  const days = useMemo(() => buildMonth(year, month), [year, month]);

  useEffect(() => {
    return loadLinkedCalendarTasks({ year, month, setTasks, setLoading: setLoadingCalendar });
  }, [year, month, setTasks, reloadKey]);

  const tasksWithCalendarStatus = tasks.map((task) => ({
    ...task,
    calendarStatus: statusForDate(task, new Date(year, month, task.day), today),
  }));
  const visibleTasks = tasksWithCalendarStatus.filter((task) => showDone || !isDoneStatus(task.calendarStatus));
  const selectedTasks = visibleTasks.filter((task) => task.day === selectedDay);
  const grouped = groupTasks(selectedTasks, viewBy);

  function shiftMonth(direction) {
    const next = new Date(year, month + direction, 1);
    setMonth(next.getMonth());
    setYear(next.getFullYear());
    setSelectedDay(isSameMonth(next, today) ? today.getDate() : 1);
    setExpandedClient(null);
  }

  function goToToday() {
    setMonth(today.getMonth());
    setYear(today.getFullYear());
    setSelectedDay(today.getDate());
    setExpandedClient(null);
  }

  async function toggleTask(id, taskStatus) {
    if (taskStatus) {
      await setLinkedTaskStatus({ id, taskStatus, tasks, setTasks, year, month, today });
      return;
    }
    await toggleLinkedTask({ id, tasks, setTasks, year, month, today });
  }

  function selectView(mode) {
    setViewBy(mode);
    setExpandedClient(null);
  }

  return (
    <section className="grid grid-cols-[600px_1fr]">
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-semibold">Calendário</h2>
          <div className="flex items-center gap-6 text-lg text-[#147e9a]">
            <button onClick={() => shiftMonth(-1)} className="rounded px-2 py-1 hover:bg-[#eaf6ff]">‹</button>
            <b className="min-w-28 text-center text-[#111]">{monthLabels[month]}/{year}</b>
            <button onClick={() => shiftMonth(1)} className="rounded px-2 py-1 hover:bg-[#eaf6ff]">›</button>
            <button onClick={goToToday} className="rounded px-2 py-1 hover:bg-[#eaf6ff]">⌁</button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-xs font-semibold text-[#777]">{['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'].map((day) => <div key={day} className="px-2 py-2">{day}</div>)}</div>
        <div className="grid grid-cols-7 border-l border-t border-[#e6eaed]">
          {days.map((day, index) => {
            const dayTasks = visibleTasks.filter((task) => task.day === day.date.getDate() && day.current);
            const counts = summarizeStatuses(dayTasks, day.date, today);
            return (
              <button key={day.key} onClick={() => day.current && setSelectedDay(day.date.getDate())} className={`h-[76px] border-b border-r border-[#e6eaed] p-2 text-left ${selectedDay === day.date.getDate() && day.current ? 'bg-[#e6f6f7] ring-1 ring-[#8cc7cd]' : index % 7 === 0 || index % 7 === 6 ? 'bg-[#f7f7f7]' : ''}`}>
                <div className={`mb-4 text-base ${day.current ? 'text-[#222]' : 'text-[#aaa]'}`}>{day.date.getDate()}</div>
                <div className="flex justify-center gap-1">{counts.map((count) => <Badge key={count.color} value={count.value} color={count.color} />)}</div>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex gap-6 text-sm">
          <div className="border-r border-[#e6eaed] pr-6">
            <p className="mb-1 font-medium text-[#555]">Em aberto</p>
            <div className="flex gap-4">
              <Legend label="Fora do prazo" color="bg-red-500" />
              <Legend label="Vence hoje" color="bg-amber-300" />
              <Legend label="Dentro do prazo" color="bg-zinc-300" />
            </div>
          </div>
          <div>
            <p className="mb-1 font-medium text-[#555]">Concluido</p>
            <div className="flex gap-4">
              <Legend label="Dentro do prazo" color="bg-emerald-300" />
              <Legend label="Fora do prazo" color="bg-rose-300" />
            </div>
            <div className="mt-2 flex gap-4">
              <Legend label="Sem movimento" color="bg-sky-300" />
              <Legend label="Com movimento" color="bg-amber-300" />
            </div>
          </div>
        </div>
      </div>

      <div className="border-l border-[#dfe5e8] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold">Tarefas do dia {String(selectedDay).padStart(2, '0')}/{String(month + 1).padStart(2, '0')}/{year}</h2>
          <label className="flex items-center gap-2 text-sm text-[#147e9a]"><input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} /> Exibir concluidos</label>
        </div>
        {loadingCalendar && <p className="mb-3 text-sm text-[#68737a]">Carregando obrigações vinculadas...</p>}
        <div className="mb-5 flex gap-4 text-sm">
          {['atividade', 'cliente'].map((mode) => (
            <button key={mode} onClick={() => selectView(mode)} className={`border-b-2 pb-2 ${viewBy === mode ? 'border-[#003f82] font-semibold' : 'border-transparent'}`}>
              Por {mode === 'atividade' ? 'atividade' : 'cliente'}
            </button>
          ))}
        </div>
        {viewBy === 'cliente' ? (
          <div className="mb-5 space-y-2 border-b border-[#e6eaed] pb-5">
            {Object.entries(grouped).length === 0 ? (
              <p className="text-sm text-[#7a858c]">Nenhum cliente com tarefa neste dia.</p>
            ) : Object.entries(grouped).map(([clientName, items]) => (
              <div key={clientName}>
                <button
                  onClick={() => setExpandedClient((current) => current === clientName ? null : clientName)}
                  className="flex w-full items-center gap-2 rounded px-1 py-1 text-left hover:bg-[#f6fbfd]"
                >
                  <Badge value={items.length} color="done" />
                  <span className="font-medium">{clientName}</span>
                  <span className="ml-auto text-[#16829b]">{expandedClient === clientName ? '−' : '+'}</span>
                </button>
                {expandedClient === clientName && (
                  <div className="ml-8 mt-2 space-y-2">
                    {items.map((task) => <TaskCard key={task.id} task={task} onToggle={toggleTask} compact />)}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="mb-5 space-y-2 border-b border-[#e6eaed] pb-5">
            {Object.entries(grouped).map(([name, items]) => <div key={name} className="flex gap-2"><Badge value={items.length} color="done" />{name}</div>)}
          </div>
        )}
        {selectedTasks.length === 0 ? (
          <p className="rounded border border-dashed border-[#cfd8dd] p-8 text-center text-[#7a858c]">Nenhuma tarefa para este dia.</p>
        ) : viewBy === 'cliente' ? (
          <p className="text-sm text-[#7a858c]">Clique no nome de um cliente acima para ver as tarefas dele neste dia.</p>
        ) : (
          <div className="space-y-3">
            {selectedTasks.map((task) => <TaskCard key={task.id} task={task} onToggle={toggleTask} />)}
          </div>
        )}
      </div>
    </section>
  );
}

function TaskCard({ task, onToggle, compact }) {
  const taskStatus = task.calendarStatus || task.status;
  const isInvoiceTask = isInvoiceMovementTask(task);
  return (
    <article className={`rounded border border-[#e6eaed] bg-white ${compact ? 'p-2.5' : 'p-3'}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-semibold">{task.obligation}</div>
          <div className="mt-1 text-sm text-[#68737a]">{task.client} · {task.department}</div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {isInvoiceTask && !isDoneStatus(taskStatus) && (
            <>
              <button onClick={() => onToggle(task.id, 'SEM_MOVIMENTO')} className="rounded bg-sky-50 px-3 py-1 text-xs text-sky-700">Sem movimento</button>
              <button onClick={() => onToggle(task.id, 'COM_MOVIMENTO')} className="rounded bg-amber-50 px-3 py-1 text-xs text-amber-700">Com movimento</button>
            </>
          )}
          <button onClick={() => onToggle(task.id)} className={`rounded px-3 py-1 text-xs ${isDoneStatus(taskStatus) ? 'bg-emerald-50 text-emerald-700' : 'bg-[#f2f2f2]'}`}>
            {isDoneStatus(taskStatus) ? statusLabel(taskStatus) : 'Marcar baixa'}
          </button>
        </div>
      </div>
    </article>
  );
}

function SpreadsheetView({ tasks, setTasks, reloadKey }) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [month, setMonth] = useState(today.getMonth());
  const [year, setYear] = useState(today.getFullYear());
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [showDone, setShowDone] = useState(true);

  useEffect(() => {
    return loadLinkedCalendarTasks({ year, month, setTasks, setLoading, includeUndatedDemands: true });
  }, [year, month, setTasks, reloadKey]);

  const tasksWithStatus = tasks.map((task) => ({
    ...task,
    calendarStatus: statusForDate(task, new Date(year, month, task.day), today),
  }));
  const visibleTasks = tasksWithStatus.filter((task) => {
    const text = `${task.client} ${task.cnpj} ${task.code} ${task.obligation}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (showDone || !isDoneStatus(task.calendarStatus));
  });
  const sections = Object.entries(visibleTasks.reduce((acc, task) => {
    const section = task.department || 'Sem departamento';
    const key = `${task.obligationId || task.obligation}::${task.day}`;
    const existing = acc[section] || { tasks: [], columns: new Map() };
    existing.tasks.push(task);
    if (!existing.columns.has(key)) {
      existing.columns.set(key, { key, obligationId: task.obligationId, obligation: task.obligation, day: task.day });
    }
    return { ...acc, [section]: existing };
  }, {})).map(([name, data]) => ({
    name,
    tasks: data.tasks,
    columns: Array.from(data.columns.values()).sort((a, b) => a.day - b.day || a.obligation.localeCompare(b.obligation)),
  }));

  function shiftMonth(direction) {
    const next = new Date(year, month + direction, 1);
    setMonth(next.getMonth());
    setYear(next.getFullYear());
  }

  async function toggleTask(id, taskStatus) {
    if (taskStatus) {
      await setLinkedTaskStatus({ id, taskStatus, tasks, setTasks, year, month, today });
      return;
    }
    await toggleLinkedTask({ id, tasks, setTasks, year, month, today });
  }

  function clientsForSection(sectionTasks) {
    return Array.from(new Map(sectionTasks.map((task) => [task.client, {
      client: task.client,
      code: task.code || '-',
      cnpj: task.cnpj || '-',
      taxRegime: taxRegimeLabel(task.taxRegime),
    }])).values()).sort((a, b) => a.client.localeCompare(b.client));
  }

  return (
    <section className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">Planilha de obrigações</h2>
          <p className="mt-1 text-sm text-[#68737a]">Mesmas tarefas do calendário, conforme os vínculos cadastrados.</p>
        </div>
        <div className="flex items-center gap-4 text-lg text-[#147e9a]">
          <button onClick={() => shiftMonth(-1)} className="rounded px-2 py-1 hover:bg-[#eaf6ff]">‹</button>
          <b className="min-w-28 text-center text-[#111]">{monthLabels[month]}/{year}</b>
          <button onClick={() => shiftMonth(1)} className="rounded px-2 py-1 hover:bg-[#eaf6ff]">›</button>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-[360px] max-w-full">
          <TextField label="Buscar" value={query} onChange={setQuery} placeholder="Cliente, CNPJ ou obrigação" />
        </div>
        <label className="mb-2 flex items-center gap-2 text-sm text-[#147e9a]">
          <input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} />
          Exibir baixadas
        </label>
      </div>
      {loading && <p className="mb-3 text-sm text-[#68737a]">Carregando obrigações vinculadas...</p>}
      {sections.length === 0 ? (
        <p className="rounded border border-dashed border-[#cfd8dd] p-8 text-center text-[#7a858c]">Nenhuma tarefa vinculada para este mês.</p>
      ) : (
        <div className="space-y-8">
          {sections.map((section) => (
            <div key={section.name} className="rounded border border-[#dfe5e8]">
              <div className="bg-[#f2f2f2] px-3 py-2 text-sm font-bold uppercase text-[#202427]">
                {section.name} - vencimentos de {monthLabels[month]}/{year}
              </div>
              <div className="max-h-[calc(100vh-285px)] overflow-auto">
                <table className="min-w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-white">
                      <th className="sticky left-0 top-0 z-30 w-16 min-w-16 border border-[#cfd8dd] bg-white px-2 py-2 text-left">COD</th>
                      <th className="sticky left-16 top-0 z-30 w-72 min-w-72 border border-[#cfd8dd] bg-white px-2 py-2 text-left">Empresa</th>
                      <th className="sticky top-0 z-20 w-40 min-w-40 border border-[#cfd8dd] bg-white px-2 py-2 text-left">CNPJ</th>
                      <th className="sticky top-0 z-20 w-28 min-w-28 border border-[#cfd8dd] bg-white px-2 py-2 text-left">Tributação</th>
                      {section.columns.map((column) => (
                        <th key={column.key} className="sticky top-0 z-20 w-44 min-w-44 border border-[#cfd8dd] bg-white px-2 py-2 text-center">
                          <span className="block font-semibold">{column.obligation}</span>
                          <span className="text-xs font-normal text-[#68737a]">Dia {column.day}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {clientsForSection(section.tasks).map((client) => (
                      <tr key={client.client}>
                        <td className="sticky left-0 z-10 border border-[#dfe5e8] bg-white px-2 py-2">{client.code}</td>
                        <td className="sticky left-16 z-10 border border-[#dfe5e8] bg-white px-2 py-2 font-medium">{client.client}</td>
                        <td className="border border-[#dfe5e8] px-2 py-2">{client.cnpj}</td>
                        <td className="border border-[#dfe5e8] px-2 py-2">{client.taxRegime}</td>
                        {section.columns.map((column) => {
                          const task = section.tasks.find((item) => item.client === client.client && (column.obligationId ? item.obligationId === column.obligationId : item.obligation === column.obligation) && item.day === column.day);
                          const taskStatus = task?.calendarStatus || task?.status;
                          const isInvoiceTask = task && isInvoiceMovementTask(task);
                          return (
                            <td key={column.key} className={`border border-[#dfe5e8] px-2 py-2 text-center ${taskStatus === 'noMovement' ? 'bg-sky-50' : taskStatus === 'withMovement' ? 'bg-amber-50' : isDoneStatus(taskStatus) ? 'bg-emerald-50' : ''}`}>
                              {task ? (
                                <div className="flex flex-col items-center gap-1">
                                  {isDoneStatus(taskStatus) ? (
                                    <button onClick={() => toggleTask(task.id)} className={`min-w-24 rounded px-2 py-1 text-xs font-semibold ${taskStatus === 'noMovement' ? 'text-sky-700' : taskStatus === 'withMovement' ? 'text-amber-700' : 'text-emerald-700'}`}>
                                      {statusLabel(taskStatus)}
                                    </button>
                                  ) : isInvoiceTask ? (
                                    <>
                                      <button onClick={() => toggleTask(task.id, 'SEM_MOVIMENTO')} className="min-w-28 rounded bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700">Sem movimento</button>
                                      <button onClick={() => toggleTask(task.id, 'COM_MOVIMENTO')} className="min-w-28 rounded bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">Com movimento</button>
                                    </>
                                  ) : (
                                    <button onClick={() => toggleTask(task.id)} className="min-w-20 rounded bg-[#f2f2f2] px-2 py-1 text-xs font-semibold text-[#3f4548]">
                                      Baixar
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[#c7ced3]">-</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function KanbanView({ tasks, setTasks, reloadKey }) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [month, setMonth] = useState(today.getMonth());
  const [year, setYear] = useState(today.getFullYear());
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('Todos');
  const [client, setClient] = useState('Todos');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [sortOrder, setSortOrder] = useState('newest');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [columns, setColumns] = useState(getStoredKanbanColumns);
  const [editingFlow, setEditingFlow] = useState(false);

  useEffect(() => {
    return loadLinkedCalendarTasks({ year, month, setTasks, setLoading });
  }, [year, month, setTasks, reloadKey]);

  useEffect(() => {
    localStorage.setItem(kanbanColumnsStorageKey, JSON.stringify(columns));
  }, [columns]);

  const customStatuses = getStoredKanbanCustomStatuses();
  const tasksWithStatus = tasks.map((task) => ({
    ...task,
    calendarStatus: task.dueDate ? statusForDate(task, new Date(task.dueDate), today) : calendarStatusFromTaskStatus(task.taskStatus, 'openOnTime'),
    kanbanColumnId: kanbanColumnForTask(task, columns, customStatuses, year, month),
  }));
  const clients = Array.from(new Set(tasksWithStatus.map((task) => task.client))).sort((a, b) => a.localeCompare(b));
  const departmentsList = Array.from(new Set(tasksWithStatus.map((task) => task.department || 'Sem departamento'))).sort((a, b) => a.localeCompare(b));
  const filteredTasks = tasksWithStatus.filter((task) => {
    const text = `${task.client} ${task.cnpj} ${task.code} ${task.obligation} ${task.department}`.toLowerCase();
    const dueDate = task.dueDate ? startOfDay(new Date(task.dueDate)) : null;
    const periodStart = startDate ? startOfDay(new Date(`${startDate}T12:00:00`)) : null;
    const periodEnd = endDate ? startOfDay(new Date(`${endDate}T12:00:00`)) : null;
    return text.includes(query.toLowerCase())
      && (department === 'Todos' || (task.department || 'Sem departamento') === department)
      && (client === 'Todos' || task.client === client)
      && (statusFilter === 'Todos' || task.kanbanColumnId === statusFilter)
      && (!periodStart || (dueDate && dueDate >= periodStart))
      && (!periodEnd || (dueDate && dueDate <= periodEnd));
  }).sort((a, b) => {
    const dateA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
    const dateB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
    if (!dateA && !dateB) return a.obligation.localeCompare(b.obligation);
    if (!dateA) return 1;
    if (!dateB) return -1;
    return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
  });

  function shiftMonth(direction) {
    const next = new Date(year, month + direction, 1);
    setMonth(next.getMonth());
    setYear(next.getFullYear());
  }

  async function moveTask(task, column) {
    if (column.taskStatus) {
      storeKanbanCustomStatus(task.id, null, year, month);
      await setLinkedTaskStatus({ id: task.id, taskStatus: column.taskStatus, tasks, setTasks, year, month, today });
      return;
    }
    storeKanbanCustomStatus(task.id, column.id, year, month);
    setTasks((current) => current.map((item) => (item.id === task.id ? { ...item } : item)));
  }

  function addColumn() {
    const label = window.prompt('Nome da nova etapa');
    if (!label?.trim()) return;
    setColumns((current) => [...current, { id: `custom-${Date.now()}`, label: label.trim(), taskStatus: null }]);
  }

  function renameColumn(column) {
    const label = window.prompt('Nome da etapa', column.label);
    if (!label?.trim()) return;
    setColumns((current) => current.map((item) => (item.id === column.id ? { ...item, label: label.trim() } : item)));
  }

  function removeColumn(column) {
    if (columns.length <= 1) return;
    if (!window.confirm(`Remover a etapa "${column.label}"?`)) return;
    setColumns((current) => current.filter((item) => item.id !== column.id));
  }

  function moveColumn(columnId, direction) {
    setColumns((current) => {
      const index = current.findIndex((item) => item.id === columnId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const copy = [...current];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  }

  return (
    <section className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">Kanban de tarefas</h2>
          <p className="mt-1 text-sm text-[#68737a]">Mesmas tarefas do calendário e da planilha, organizadas por etapa.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-4 text-lg text-[#147e9a]">
            <button onClick={() => shiftMonth(-1)} className="rounded px-2 py-1 hover:bg-[#eaf6ff]">‹</button>
            <b className="min-w-28 text-center text-[#111]">{monthLabels[month]}/{year}</b>
            <button onClick={() => shiftMonth(1)} className="rounded px-2 py-1 hover:bg-[#eaf6ff]">›</button>
          </div>
          <button onClick={() => setEditingFlow((current) => !current)} className="rounded border border-[#dfe5e8] px-4 py-2 text-sm text-[#16829b]">{editingFlow ? 'Concluir fluxo' : 'Editar fluxo'}</button>
          <button onClick={addColumn} className="rounded bg-[#2693d2] px-4 py-2 text-sm text-white">+ Etapa</button>
        </div>
      </div>

      <div className="mb-4 grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <TextField label="Buscar" value={query} onChange={setQuery} placeholder="Cliente, CNPJ, código ou tarefa" />
        <SelectField label="Departamento" value={department} onChange={setDepartment} options={['Todos', ...departmentsList]} />
        <SelectField label="Cliente" value={client} onChange={setClient} options={['Todos', ...clients]} />
        <SelectField label="Etapa" value={statusFilter} onChange={setStatusFilter} options={[{ value: 'Todos', label: 'Todas' }, ...columns.map((column) => ({ value: column.id, label: column.label }))]} />
      </div>
      <div className="mb-4 grid items-end gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
        <SelectField label="Classificar por data" value={sortOrder} onChange={setSortOrder} options={[{ value: 'newest', label: 'Mais nova para mais antiga' }, { value: 'oldest', label: 'Mais antiga para mais nova' }]} />
        <DateField label="Data inicial" value={startDate} onChange={setStartDate} />
        <DateField label="Data final" value={endDate} onChange={setEndDate} />
        <button onClick={() => { setStartDate(''); setEndDate(''); }} className="h-10 rounded border border-[#dfe5e8] px-4 text-sm text-[#16829b]">Limpar período</button>
      </div>
      {loading && <p className="mb-3 text-sm text-[#68737a]">Carregando tarefas...</p>}

      <div className="overflow-x-auto pb-3">
        <div className="flex min-h-[520px] gap-4">
          {columns.map((column, index) => {
            const columnTasks = filteredTasks.filter((task) => task.kanbanColumnId === column.id);
            return (
              <div key={column.id} className="flex w-80 shrink-0 flex-col rounded border border-[#dfe5e8] bg-[#f7f9fb]">
                <div className="border-b border-[#dfe5e8] bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold">{column.label}</h3>
                    <span className="rounded-full bg-[#eef2f5] px-2 py-0.5 text-xs font-semibold">{columnTasks.length}</span>
                  </div>
                  {editingFlow && (
                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      <button disabled={index === 0} onClick={() => moveColumn(column.id, -1)} className="rounded border border-[#dfe5e8] px-2 py-1 disabled:opacity-40">←</button>
                      <button disabled={index === columns.length - 1} onClick={() => moveColumn(column.id, 1)} className="rounded border border-[#dfe5e8] px-2 py-1 disabled:opacity-40">→</button>
                      <button onClick={() => renameColumn(column)} className="rounded border border-[#dfe5e8] px-2 py-1 text-[#16829b]">Renomear</button>
                      <button onClick={() => removeColumn(column)} className="rounded border border-[#dfe5e8] px-2 py-1 text-red-600">Remover</button>
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto p-3">
                  {columnTasks.length === 0 ? (
                    <p className="rounded border border-dashed border-[#cfd8dd] p-4 text-center text-sm text-[#7a858c]">Nenhuma tarefa.</p>
                  ) : columnTasks.map((task) => (
                    <article key={task.id} className="rounded border border-[#dfe5e8] bg-white p-3 shadow-sm">
                      <div className="mb-2 flex items-start justify-between gap-3">
                        <div className="font-semibold text-[#2f3a42]">{task.obligation}</div>
                        <span className="shrink-0 rounded bg-[#eef8fc] px-2 py-0.5 text-xs text-[#16829b]">{task.dueDate ? new Date(task.dueDate).toLocaleDateString('pt-BR') : 'Sem data'}</span>
                      </div>
                      <div className="text-sm text-[#68737a]">{task.client}</div>
                      <div className="mt-1 text-xs text-[#8b98a1]">{task.department || 'Sem departamento'}</div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {columns.map((targetColumn) => (
                          targetColumn.id !== column.id && (
                            <button key={targetColumn.id} onClick={() => moveTask(task, targetColumn)} className="rounded bg-[#f1f3f5] px-2 py-1 text-xs text-[#3f4548] hover:bg-[#e5edf3]">
                              {targetColumn.label}
                            </button>
                          )
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}


const documentStatusMeta = {
  CONFERENCIA: { label: 'Aguardando conferência', color: 'bg-red-500' },
  RECONHECIDO_ROBO: { label: 'Reconhecido', color: 'bg-amber-400' },
  PROTOCOLADO: { label: 'Protocolado', color: 'bg-emerald-500' },
  BAIXA_JUSTIFICADA: { label: 'Baixa justificada', color: 'bg-zinc-400' },
  AGUARDANDO_ENTREGA_FISICA: { label: 'Aguardando entrega física', color: 'bg-sky-400' },
};

const deliveryTypeLabels = { PORTAL: 'Portal do cliente', EMAIL: 'E-mail', FISICA: 'Entrega física' };

const frequencyLabels = {
  NONE: 'Por evento',
  MONTHLY: 'Mensal',
  QUARTERLY: 'Trimestral',
  YEARLY: 'Anual',
};

const typeLabels = {
  PAGAMENTO: 'Pagamento',
  CADASTRAL: 'Cadastral',
  DECLARACAO: 'Declaração',
  DOCUMENTO: 'Documento',
  OUTRO: 'Outro',
};

const typeValues = Object.fromEntries(Object.entries(typeLabels).map(([value, label]) => [label, value]));
const frequencyValues = Object.fromEntries(Object.entries(frequencyLabels).map(([value, label]) => [label, value]));

function obligationToRow(obligation) {
  const dueText = obligation.dueControl === false
    ? 'Conforme evento/validade'
    : [obligation.ruleMonth ? `Mês ${obligation.ruleMonth}` : null, obligation.dueDay ? `Dia ${obligation.dueDay}` : null].filter(Boolean).join(' · ') || '-';

  return [
    obligation.name,
    typeLabels[obligation.type] || obligation.type,
    obligation.department,
    obligation.nickname || '-',
    frequencyLabels[obligation.frequency] || obligation.frequency,
    obligation.status === 'ATIVO' ? 'Ativo' : 'Inativo',
    obligation.defaultRobot ? 'Sim' : 'Não',
    dueText,
    obligation.id,
    obligation.type,
    obligation.frequency,
    obligation.dueControl,
    obligation.ruleMonth,
    obligation.dueDay,
    obligation.dueDateRule,
    obligation.saturdayBusinessDay,
    obligation.physicalOnly,
  ];
}

function Conference() {
  const fileRef = useRef(null);
  const [documents, setDocuments] = useState([]);
  const [serverClients, setServerClients] = useState([]);
  const [serverObligations, setServerObligations] = useState([]);
  const [serverDemands, setServerDemands] = useState([]);
  const [uploadClientId, setUploadClientId] = useState('');
  const [uploadObligationId, setUploadObligationId] = useState('');
  const [uploadDemandId, setUploadDemandId] = useState('');
  const [uploadReference, setUploadReference] = useState('');
  const [uploadDeliveryType, setUploadDeliveryType] = useState('EMAIL');
  const [selectedIds, setSelectedIds] = useState([]);
  const [filterClient, setFilterClient] = useState('Todos os clientes');
  const [filterDepartment, setFilterDepartment] = useState('Todos os departamentos');
  const [filterObligation, setFilterObligation] = useState('Todas as obrigações');
  const [filterDelivery, setFilterDelivery] = useState('Todos os tipos de entrega');
  const [duplicateWarningId, setDuplicateWarningId] = useState(null);
  const [activeDocument, setActiveDocument] = useState(null);
  const [obsEditingId, setObsEditingId] = useState(null);

  function loadDocuments() {
    api.get('/obligations/protocols/list').then(({ data }) => {
      setDocuments(data.filter((doc) => doc.status !== 'PROTOCOLADO'));
    }).catch(() => {});
  }

  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveMessage, setDriveMessage] = useState('');
  const [approvingIds, setApprovingIds] = useState([]);

  async function syncDrive({ silent = false } = {}) {
    setDriveSyncing(true);
    if (!silent) setDriveMessage('');
    try {
      const { data } = await api.post('/obligations/conference/drive-sync');
      if (data.status === 'NOT_CONFIGURED') {
        if (!silent) setDriveMessage(data.error || 'Configure as pastas do Drive em Configurações > Escritório.');
      } else if (data.status === 'RUNNING') {
        if (!silent) setDriveMessage('Já existe uma busca em andamento.');
      } else {
        const parts = [`${data.imported} documento${data.imported === 1 ? '' : 's'} novo${data.imported === 1 ? '' : 's'} do Drive`];
        if (data.remaining) parts.push(`${data.remaining} ainda na fila (busque de novo)`);
        if (data.errors?.length) parts.push(`${data.errors.length} com erro: ${data.errors.join('; ')}`);
        if (data.imported || !silent || data.errors?.length) setDriveMessage(parts.join(' · '));
        if (data.imported) loadDocuments();
      }
    } catch (error) {
      setDriveMessage(error.response?.data?.error || 'Não foi possível buscar os documentos no Drive.');
    } finally {
      setDriveSyncing(false);
    }
  }

  async function approveAndSend(doc) {
    setApprovingIds((current) => [...current, doc.id]);
    try {
      const { data } = await api.post(`/obligations/protocols/${doc.id}/approve`);
      setDocuments((current) => current.filter((item) => item.id !== doc.id));
      setSelectedIds((current) => current.filter((id) => id !== doc.id));
      if (data.warning) window.alert(data.warning);
      return true;
    } catch (error) {
      window.alert(`${doc.fileName}: ${error.response?.data?.error || 'Não foi possível aprovar e enviar.'}`);
      return false;
    } finally {
      setApprovingIds((current) => current.filter((id) => id !== doc.id));
    }
  }

  async function approveSelected(docs) {
    for (const doc of docs) {
      // Um por vez, para cada erro aparecer com o nome do arquivo.
      // eslint-disable-next-line no-await-in-loop
      await approveAndSend(doc);
    }
  }

  useEffect(() => {
    Promise.all([api.get('/clients'), api.get('/obligations'), api.get('/demands')])
      .then(([clientsResponse, obligationsResponse, demandsResponse]) => {
        setServerClients(clientsResponse.data);
        setServerObligations(obligationsResponse.data);
        setServerDemands(demandsResponse.data);
      })
      .catch(() => {});
    loadDocuments();
    syncDrive({ silent: true });
  }, []);

  async function addFiles(fileList) {
    const pendingFiles = Array.from(fileList);
    for (const file of pendingFiles) {
      try {
        const form = new FormData();
        form.append('file', file);
        if (uploadClientId) form.append('clientId', uploadClientId);
        if (uploadObligationId) form.append('obligationId', uploadObligationId);
        if (uploadDemandId) form.append('demandId', uploadDemandId);
        if (uploadReference) form.append('reference', uploadReference);
        form.append('deliveryType', uploadDeliveryType);
        const { data } = await api.post('/obligations/conference/upload', form);
        setDocuments((current) => [data, ...current]);
        const duplicate = documents.find((doc) => doc.id !== data.id && doc.obligationId && doc.obligationId === data.obligationId && doc.reference && doc.reference === data.reference);
        if (duplicate) setDuplicateWarningId(data.id);
      } catch {
        window.alert(`Não foi possível enviar o arquivo "${file.name}".`);
      }
    }
  }

  async function setProtocolAs(id, value) {
    try {
      const { data } = await api.put(`/obligations/protocols/${id}`, { protocolAs: value });
      setDocuments((current) => current.map((doc) => (doc.id === id ? data : doc)));
    } finally {
      setDuplicateWarningId(null);
    }
  }

  async function protocolDocument(doc) {
    await api.post(`/obligations/protocols/${doc.id}/confirm`, { deliveryType: doc.deliveryType || 'PORTAL' });
    setDocuments((current) => current.filter((item) => item.id !== doc.id));
  }

  async function markPhysical(doc) {
    await api.post(`/obligations/protocols/${doc.id}/confirm`, { deliveryType: 'FISICA' });
    setDocuments((current) => current.filter((item) => item.id !== doc.id));
  }

  async function removeDocument(doc) {
    if (!window.confirm(`Excluir o documento "${doc.fileName}"?`)) return;
    await api.delete(`/obligations/protocols/${doc.id}`);
    setDocuments((current) => current.filter((item) => item.id !== doc.id));
  }

  async function saveNote(doc, note) {
    const { data } = await api.put(`/obligations/protocols/${doc.id}`, { clientNote: note });
    setDocuments((current) => current.map((item) => (item.id === doc.id ? data : item)));
    setObsEditingId(null);
  }

  function toggleSelected(id) {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  const filtered = documents.filter((doc) => {
    const matchesClient = filterClient === 'Todos os clientes' || doc.client?.name === filterClient;
    const matchesDepartment = filterDepartment === 'Todos os departamentos' || doc.obligation?.department === filterDepartment;
    const matchesObligation = filterObligation === 'Todas as obrigações' || doc.obligation?.name === filterObligation;
    const matchesDelivery = filterDelivery === 'Todos os tipos de entrega' || deliveryTypeLabels[doc.deliveryType] === filterDelivery;
    return matchesClient && matchesDepartment && matchesObligation && matchesDelivery;
  });

  const groups = [];
  filtered.forEach((doc) => {
    const key = doc.client?.id || 'sem-cliente';
    let group = groups.find((item) => item.key === key);
    if (!group) {
      group = { key, client: doc.client, docs: [] };
      groups.push(group);
    }
    group.docs.push(doc);
  });

  const allSelected = filtered.length > 0 && filtered.every((doc) => selectedIds.includes(doc.id));

  return (
    <section className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-2xl font-semibold">Conferência</h2>
        <div className="flex gap-3">
          <input ref={fileRef} type="file" multiple className="hidden" onChange={(event) => addFiles(event.target.files)} />
          <button onClick={() => syncDrive()} disabled={driveSyncing} className="rounded bg-[#f2f2f2] px-4 py-2 disabled:opacity-50">{driveSyncing ? 'Buscando no Drive…' : 'Buscar no Drive'}</button>
          <button onClick={() => fileRef.current?.click()} className="rounded bg-[#f2f2f2] px-4 py-2">Carregar arquivos</button>
          <button onClick={() => setActiveDocument({})} className="rounded bg-[#2693d2] px-4 py-2 text-white">+ Novo protocolo</button>
        </div>
      </div>
      {driveMessage && <p className="mb-3 rounded border border-[#dfe5e8] bg-[#fafbfc] px-3 py-2 text-sm text-[#4c5a62]">{driveMessage}</p>}
      <div className="grid grid-cols-4 gap-4">
        <SelectField label="Cliente" value={filterClient} onChange={setFilterClient} options={['Todos os clientes', ...serverClients.map((item) => item.name)]} />
        <SelectField label="Departamento" value={filterDepartment} onChange={setFilterDepartment} options={['Todos os departamentos', ...departments]} />
        <SelectField label="Obrigação" value={filterObligation} onChange={setFilterObligation} options={['Todas as obrigações', ...serverObligations.map((item) => item.name)]} />
        <SelectField label="Tipo de entrega" value={filterDelivery} onChange={setFilterDelivery} options={['Todos os tipos de entrega', ...Object.values(deliveryTypeLabels)]} />
      </div>
      <div onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files); }} className="mt-6 rounded border-2 border-dashed border-[#d5dde3] bg-[#fafafa] p-8 text-center">
        <div className="mb-6 grid grid-cols-5 gap-4 text-left">
          <SelectField label="Vincular cliente" value={uploadClientId} onChange={setUploadClientId} options={[{ value: '', label: 'Selecionar cliente' }, ...serverClients.map((item) => ({ value: item.id, label: item.name }))]} />
          <SelectField label="Vincular obrigação" value={uploadObligationId} onChange={setUploadObligationId} options={[{ value: '', label: 'Selecionar obrigação' }, ...serverObligations.map((item) => ({ value: item.id, label: item.name }))]} />
          <SelectField label="Vincular tarefa" value={uploadDemandId} onChange={setUploadDemandId} options={[{ value: '', label: 'Sem tarefa' }, ...serverDemands.map((item) => ({ value: item.id, label: item.title }))]} />
          <TextField label="Competência" value={uploadReference} onChange={setUploadReference} placeholder="MM/AAAA" />
          <SelectField label="Entrega" value={uploadDeliveryType} onChange={setUploadDeliveryType} options={[{ value: 'EMAIL', label: 'E-mail' }, { value: 'FISICA', label: 'Física' }, { value: 'PORTAL', label: 'Portal' }]} />
        </div>
        <div className="text-5xl text-[#777]">☁</div>
        <b>Arraste arquivos para essa tela</b>
        <p className="mt-2 text-sm text-[#777]">Os arquivos entram na conferência vinculados ao cliente e podem ser protocolados em seguida.</p>
      </div>

      <label className="mt-6 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={allSelected} onChange={() => setSelectedIds(allSelected ? [] : filtered.map((doc) => doc.id))} /> Selecionar todos
      </label>
      <p className="mb-3 mt-1 text-sm text-[#68737a]">{filtered.length} documento{filtered.length === 1 ? '' : 's'}</p>

      {groups.length === 0 && <p className="py-8 text-center text-sm text-[#777]">Nenhuma obrigação para conferência.</p>}

      <div className="space-y-6">
        {groups.map((group) => (
          <div key={group.key} className="rounded border border-[#e7ecef]">
            <header className="flex items-center justify-between border-b border-[#e7ecef] bg-[#fafbfc] px-4 py-3">
              <div>
                <b>{group.client ? `${group.client.code || '-'} - ${group.client.name} (${group.client.cnpj})` : 'Não identificado'}</b>
                <p className="text-sm text-[#68737a]">{group.docs.length} documento{group.docs.length === 1 ? '' : 's'}</p>
              </div>
              <Users size={16} className="text-[#68737a]" title="Responsáveis" />
            </header>
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f3f3f3]">
                <tr>
                  {['', 'Arquivo', 'Obrigação', 'Tarefa', 'Competência', 'Vencimento', 'Valor (R$)', 'Recálculo', 'Obs', 'Entrega', 'Status', ''].map((head) => (
                    <th key={head} className="px-3 py-2">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {group.docs.map((doc) => {
                  const meta = documentStatusMeta[doc.status] || documentStatusMeta.CONFERENCIA;
                  return (
                    <tr key={doc.id} className="relative border-t border-[#e7ecef]">
                      <td className="px-3 py-3"><input type="checkbox" checked={selectedIds.includes(doc.id)} onChange={() => toggleSelected(doc.id)} /></td>
                      <td className="px-3 py-3">
                        <button onClick={() => setActiveDocument(doc)} className="text-left font-semibold text-[#16829b]">{doc.fileName}</button>
                        {doc.sourceDriveFileId && <span className="ml-2 rounded bg-[#e8f4fb] px-1.5 py-0.5 text-[10px] font-medium text-[#16829b]">Drive</span>}
                        {doc.identificationNotes && <p className="mt-1 max-w-xs whitespace-pre-line text-xs text-amber-700">{doc.identificationNotes}</p>}
                      </td>
                      <td className="px-3 py-3">{doc.obligation?.name || '-'}</td>
                      <td className="px-3 py-3">{doc.demand?.title || '-'}</td>
                      <td className="px-3 py-3">{doc.reference || '-'}</td>
                      <td className="px-3 py-3 text-red-600">{doc.dueDate ? new Date(doc.dueDate).toLocaleDateString('pt-BR') : '-'}</td>
                      <td className="px-3 py-3">{doc.totalValue ? Number(doc.totalValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '-'}</td>
                      <td className="px-3 py-3">{doc.recalculo ? 'Sim' : '—'}</td>
                      <td className="px-3 py-3">
                        <button title="Observações" onClick={() => setObsEditingId(obsEditingId === doc.id ? null : doc.id)}><MessageSquare size={16} className="text-[#68737a]" /></button>
                        {obsEditingId === doc.id && (
                          <div className="absolute z-20 mt-2 w-64 rounded border border-[#dfe5e8] bg-white p-3 shadow-lg">
                            <textarea defaultValue={doc.clientNote || ''} rows={3} className="mb-2 w-full rounded border border-[#dfe5e8] p-2 text-sm" id={`note-${doc.id}`} />
                            <div className="flex justify-end gap-2">
                              <button onClick={() => setObsEditingId(null)} className="text-[#68737a]">Cancelar</button>
                              <button onClick={() => saveNote(doc, document.getElementById(`note-${doc.id}`).value)} className="rounded bg-[#2693d2] px-3 py-1 text-white">Salvar</button>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3"><Send size={16} className="text-[#68737a]" title={deliveryTypeLabels[doc.deliveryType]} /></td>
                      <td className="px-3 py-3">
                        <span className={`inline-block h-2.5 w-2.5 rounded-full ${meta.color}`} title={meta.label} />
                        {duplicateWarningId === doc.id && (
                          <div className="absolute z-20 mt-2 w-72 rounded border border-[#dfe5e8] bg-white p-3 text-sm shadow-lg">
                            <p className="mb-2">Já existe protocolo dessa referência para a obrigação indicada!</p>
                            <p className="mb-2 text-[#68737a]">Enviar a nova versão como:</p>
                            <div className="flex gap-4">
                              <label className="flex items-center gap-1"><input type="radio" name={`dup-${doc.id}`} onChange={() => setProtocolAs(doc.id, 'CORRECAO')} /> Correção</label>
                              <label className="flex items-center gap-1"><input type="radio" name={`dup-${doc.id}`} onChange={() => setProtocolAs(doc.id, 'COMPLEMENTO')} /> Complemento</label>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2 text-[#68737a]">
                          <button
                            title={doc.client?.email ? `Aprovar e enviar para ${doc.client.email} (dá baixa na tarefa)` : 'O cliente não tem e-mail no cadastro'}
                            onClick={() => approveAndSend(doc)}
                            disabled={!doc.client?.email || approvingIds.includes(doc.id)}
                            className="flex items-center gap-1 rounded bg-[#2693d2] px-2 py-1 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Mail size={14} /> {approvingIds.includes(doc.id) ? 'Enviando…' : 'Aprovar e enviar'}
                          </button>
                          <button title="Registrar entrega física" onClick={() => markPhysical(doc)}><Send size={16} /></button>
                          <button title="Editar" onClick={() => setActiveDocument(doc)}><Pencil size={16} /></button>
                          <button title="Excluir" onClick={() => removeDocument(doc)}><Trash2 size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex justify-end border-t border-[#e7ecef] px-4 py-2">
              {group.docs.filter((doc) => selectedIds.includes(doc.id)).length > 0 && (
                <div className="flex gap-2">
                  <button onClick={() => group.docs.filter((doc) => selectedIds.includes(doc.id)).forEach(protocolDocument)} className="rounded bg-[#f2f2f2] px-3 py-1.5 text-sm">Protocolar sem enviar</button>
                  <button onClick={() => approveSelected(group.docs.filter((doc) => selectedIds.includes(doc.id)))} disabled={!group.client?.email} className="rounded bg-[#2693d2] px-3 py-1.5 text-sm text-white disabled:opacity-40">Aprovar e enviar selecionados</button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {activeDocument && (
        <DocumentPanel
          document={activeDocument}
          serverClients={serverClients}
          serverObligations={serverObligations}
          serverDemands={serverDemands}
          onClose={() => setActiveDocument(null)}
          onSaved={(saved) => {
            setActiveDocument(null);
            setDocuments((current) => (current.some((doc) => doc.id === saved.id) ? current.map((doc) => (doc.id === saved.id ? saved : doc)) : [saved, ...current]));
          }}
        />
      )}
    </section>
  );
}

function DocumentPanel({ document: doc, serverClients, serverObligations, serverDemands, onClose, onSaved }) {
  const isNew = !doc.id;
  const [fileName, setFileName] = useState(doc.fileName || '');
  const [clientId, setClientId] = useState(doc.clientId || doc.client?.id || '');
  const [obligationId, setObligationId] = useState(doc.obligationId || doc.obligation?.id || '');
  const [demandId, setDemandId] = useState(doc.demandId || doc.demand?.id || '');
  const [documentType, setDocumentType] = useState(doc.documentType || '');
  const [documentNumber, setDocumentNumber] = useState(doc.documentNumber || '');
  const [reference, setReference] = useState(doc.reference || '');
  const [dueDate, setDueDate] = useState(doc.dueDate ? doc.dueDate.slice(0, 10) : '');
  const [payDate, setPayDate] = useState(doc.payDate ? doc.payDate.slice(0, 10) : '');
  const [principalValue, setPrincipalValue] = useState(doc.principalValue || '');
  const [totalValue, setTotalValue] = useState(doc.totalValue || '');
  const [recalculo, setRecalculo] = useState(Boolean(doc.recalculo));
  const [deliveryType, setDeliveryType] = useState(doc.deliveryType || 'PORTAL');
  const [protocolAs, setProtocolAs] = useState(doc.protocolAs || '');
  const [clientNote, setClientNote] = useState(doc.clientNote || '');
  const [deliveryNote, setDeliveryNote] = useState(doc.deliveryNote || '');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (isNew && !fileName.trim()) {
      window.alert('Informe um nome para identificar este protocolo.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...(isNew ? { fileName: fileName.trim() } : {}),
        clientId: clientId || null,
        obligationId: obligationId || null,
        demandId: demandId || null,
        documentType: documentType || null,
        documentNumber: documentNumber || null,
        reference: reference || null,
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
        payDate: payDate ? new Date(payDate).toISOString() : null,
        principalValue: principalValue ? Number(principalValue) : null,
        totalValue: totalValue ? Number(totalValue) : null,
        recalculo,
        deliveryType,
        protocolAs: protocolAs || null,
        clientNote: clientNote || null,
        deliveryNote: deliveryNote || null,
      };
      const { data } = isNew
        ? await api.post('/obligations/protocols', payload)
        : await api.put(`/obligations/protocols/${doc.id}`, payload);
      onSaved(data);
    } finally {
      setSaving(false);
    }
  }

  const [fileUrl, setFileUrl] = useState(null);
  const [fileError, setFileError] = useState('');
  useEffect(() => {
    if (!doc.id || !doc.fileUrl) return undefined;
    let objectUrl = null;
    let cancelled = false;
    setFileError('');
    fetchStoredFileUrl(`/obligations/protocols/${doc.id}/file`)
      .then((url) => {
        objectUrl = url;
        if (cancelled) URL.revokeObjectURL(url);
        else setFileUrl(url);
      })
      .catch(() => { if (!cancelled) setFileError('Arquivo indisponível. Envie o documento novamente.'); });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc.id, doc.fileUrl]);

  return (
    <div className="fixed inset-0 z-40 flex bg-black/30">
      <div className="ml-auto flex h-full w-full max-w-[1100px] bg-white shadow-xl">
        <div className="hidden flex-1 items-center justify-center bg-[#2b2b2b] lg:flex">
          {fileUrl ? <iframe title="Documento" src={fileUrl} className="h-full w-full" /> : <p className="text-white/60">{fileError || (doc.fileUrl ? 'Carregando arquivo...' : 'Sem arquivo anexado')}</p>}
        </div>
        <div className="w-full max-w-[420px] overflow-y-auto p-6">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Identificação do documento</h2>
              <p className="text-xs text-[#78838a]">{doc.fileName || 'Novo protocolo'}</p>
            </div>
            <button onClick={onClose}><X size={20} /></button>
          </div>
          {isNew && (
            <div className="mb-4">
              <TextField label="Nome do protocolo" value={fileName} onChange={setFileName} placeholder="Ex.: Guia de pagamento entregue fisicamente" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-4 text-sm">
            <SelectField label="Cliente" value={clientId} onChange={setClientId} options={[{ value: '', label: 'Não identificado' }, ...serverClients.map((c) => ({ value: c.id, label: c.name }))]} />
            <SelectField label="Obrigação" value={obligationId} onChange={setObligationId} options={[{ value: '', label: 'Não identificada' }, ...serverObligations.map((o) => ({ value: o.id, label: o.name }))]} />
          </div>
          <div className="mt-4">
            <SelectField label="Tarefa vinculada" value={demandId} onChange={setDemandId} options={[{ value: '', label: 'Sem tarefa vinculada' }, ...serverDemands.map((task) => ({ value: task.id, label: task.title }))]} />
          </div>
          <h3 className="mb-3 mt-5 font-semibold">Informações do documento</h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <TextField label="Tipo de documento" value={documentType} onChange={setDocumentType} placeholder="DARF, DAS..." />
            <TextField label="Número do documento" value={documentNumber} onChange={setDocumentNumber} />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-4 text-sm">
            <TextField label="Competência" value={reference} onChange={setReference} placeholder="MM/AAAA" />
            <label className="block"><span className="mb-1 block">Vencimento</span><input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-10 w-full rounded border border-[#dfe5e8] px-2" /></label>
            <label className="block"><span className="mb-1 block">Pagar até</span><input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="h-10 w-full rounded border border-[#dfe5e8] px-2" /></label>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <TextField label="Valor principal" value={principalValue} onChange={setPrincipalValue} placeholder="0,00" />
            <TextField label="Valor total (opcional)" value={totalValue} onChange={setTotalValue} placeholder="0,00" />
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={recalculo} onChange={(e) => setRecalculo(e.target.checked)} /> Recálculo
            <span className="text-xs text-amber-600">Não habilite em parcelamento</span>
          </label>

          <h3 className="mb-3 mt-6 font-semibold">Protocolo</h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <SelectField label="Tipo de entrega" value={deliveryType} onChange={setDeliveryType} options={[{ value: 'PORTAL', label: 'Portal do cliente' }, { value: 'EMAIL', label: 'E-mail' }, { value: 'FISICA', label: 'Física' }]} />
            <div>
              <span className="mb-1 block">Protocolar como</span>
              <div className="flex gap-4 pt-2">
                <label className="flex items-center gap-1"><input type="radio" checked={protocolAs === 'CORRECAO'} onChange={() => setProtocolAs('CORRECAO')} /> Correção</label>
                <label className="flex items-center gap-1"><input type="radio" checked={protocolAs === 'COMPLEMENTO'} onChange={() => setProtocolAs('COMPLEMENTO')} /> Complemento</label>
              </div>
            </div>
          </div>
          <label className="mt-4 block text-sm">
            <span className="mb-1 block">Informação para o cliente (opcional)</span>
            <textarea value={clientNote} onChange={(e) => setClientNote(e.target.value)} rows={3} className="w-full resize-y rounded border border-[#dfe5e8] p-2" />
          </label>
          <label className="mt-4 block text-sm">
            <span className="mb-1 block">Observação do envio físico/e-mail</span>
            <textarea value={deliveryNote} onChange={(e) => setDeliveryNote(e.target.value)} rows={2} className="w-full resize-y rounded border border-[#dfe5e8] p-2" />
          </label>

          <div className="mt-8 flex justify-end gap-3">
            <button onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="rounded bg-[#2693d2] px-5 py-2.5 text-white disabled:opacity-50">Salvar</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Protocols() {
  const [query, setQuery] = useState('');
  const [client, setClient] = useState('Todos');
  const [documents, setDocuments] = useState([]);
  const protocolRows = documents.filter((item) => item.status === 'PROTOCOLADO' || item.protocolDate || item.sentAt);
  const clientNames = Array.from(new Set(protocolRows.map((item) => item.client?.name).filter(Boolean)));
  const filtered = protocolRows.filter((item) => {
    const text = `${item.obligation?.name || ''} ${item.fileName || ''} ${item.client?.name || ''}`.toLowerCase();
    return (client === 'Todos' || item.client?.name === client) && text.includes(query.toLowerCase());
  });

  useEffect(() => {
    api.get('/obligations/protocols/list')
      .then(({ data }) => setDocuments(data))
      .catch(() => {});
  }, []);

  return (
    <section className="p-5">
      <div className="mb-4 flex items-center justify-between"><h2 className="text-2xl font-semibold">Protocolos ⓘ</h2></div>
      <div className="mb-6 grid grid-cols-[250px_260px_260px_270px_auto] gap-4">
        <TextField label="Buscar por" value={query} onChange={setQuery} placeholder="Buscar" />
        <SelectField label="Cliente" value={client} onChange={setClient} options={['Todos', ...clientNames]} />
        <SelectField label="Obrigação" value="Todos" onChange={() => {}} options={['Todos', ...obligationNames]} />
        <TextField label="Período de vencimento" value="01/06/2026    30/06/2026" onChange={() => {}} />
        <button className="self-end rounded border border-[#16829b] px-5 py-2 text-[#16829b]">Filtrar</button>
      </div>
      <DataTable
        headings={['Documento', 'Cliente', 'Arquivo', 'Envio', 'Data', 'Responsável pela baixa', 'Status', '']}
        rows={filtered.map((item) => [
          item.obligation?.name || item.documentType || 'Documento',
          item.client?.name || '-',
          item.fileName,
          deliveryTypeLabels[item.deliveryType] || item.deliveryType,
          item.protocolDate ? new Date(item.protocolDate).toLocaleDateString('pt-BR') : '-',
          item.responsible?.name || '-',
          item.emailStatus === 'ENVIADO' ? 'Enviado' : 'Protocolado',
          <button key={item.id} title="Mais opções" aria-label="Mais opções" className="rounded p-1 hover:bg-[#f2f2f2]"><MoreVertical size={17} /></button>,
        ])}
        statusIndex={6}
      />
    </section>
  );
}

function Reports({ tasks, protocols }) {
  const [section, setSection] = useState('Produtividade');
  const [filter, setFilter] = useState('Todos');
  const [month, setMonth] = useState(5);
  const [reportProtocols, setReportProtocols] = useState(protocols);
  const filteredTasks = tasks.filter((task) => filter === 'Todos' || (filter === 'Concluídas' ? isDoneStatus(task.status) : !isDoneStatus(task.status)));

  useEffect(() => {
    api.get('/obligations/protocols/list')
      .then(({ data }) => setReportProtocols(data.filter((item) => item.status === 'PROTOCOLADO' || item.protocolDate || item.sentAt)))
      .catch(() => setReportProtocols(protocols));
  }, [protocols]);

  return (
    <section className="grid grid-cols-[205px_1fr]">
      <SideSubMenu items={['Produtividade', 'Mapa de pendências', 'Auditoria', 'Completa']} active={section} onChange={setSection} />
      <div className="p-5">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-semibold">{section}</h2>
          <div className="text-lg"><button onClick={() => setMonth((m) => Math.max(0, m - 1))}>‹</button> <b>{monthLabels[month]}/2026</b> <button onClick={() => setMonth((m) => Math.min(11, m + 1))}>›</button></div>
          <div className="rounded-full bg-[#f4f4f4] p-1"><button className="rounded-full bg-[#eaf6ff] px-4 py-2 text-[#16829b]">Meta Interna</button><button className="rounded-full bg-white px-4 py-2">Vencimentos</button></div>
        </div>
        <div className="mb-8 flex gap-3 text-sm">
          {['Todos', 'Abertas', 'Concluídas'].map((item) => <button key={item} onClick={() => setFilter(item)} className={`rounded-full border px-4 py-2 ${filter === item ? 'border-[#16829b] bg-[#eaf6ff] text-[#16829b]' : 'border-[#ddd]'}`}>{item}</button>)}
        </div>
        {section === 'Produtividade' && <Productivity tasks={filteredTasks} />}
        {section === 'Mapa de pendências' && <PendingMap tasks={filteredTasks} />}
        {section === 'Auditoria' && <Audit protocols={reportProtocols} />}
        {section === 'Completa' && <CompleteReport tasks={filteredTasks} protocols={reportProtocols} />}
      </div>
    </section>
  );
}

function Configurations({ obligationRows, setObligationRows, linkedClients, setLinkedClients, clientsList, clientsData, onObligationSaved }) {
  const [section, setSection] = useState('Lista de obrigações');
  const [editing, setEditing] = useState(null);
  const [linking, setLinking] = useState(null);
  const [loadingObligations, setLoadingObligations] = useState(false);
  const [linkResponsibles, setLinkResponsibles] = useState({});
  const [query, setQuery] = useState('');
  const filtered = obligationRows.filter((row) => row[0].toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    setLoadingObligations(true);
    api.get('/obligations')
      .then(({ data }) => setObligationRows(data.map(obligationToRow)))
      .catch(() => {})
      .finally(() => setLoadingObligations(false));
  }, [setObligationRows]);

  async function saveObligation(next) {
    try {
      const payload = {
        name: next.name,
        type: typeValues[next.type] || next.type,
        department: next.department,
        nickname: next.nickname,
        frequency: frequencyValues[next.frequency] || next.frequency,
        status: next.status === 'Ativo' ? 'ATIVO' : 'INATIVO',
        physicalOnly: next.physicalOnly,
        dueControl: next.dueControl,
        ruleMonth: ['MONTHLY', 'NONE'].includes(frequencyValues[next.frequency] || next.frequency) ? null : (next.ruleMonth ? Number(next.ruleMonth) : null),
        dueDay: next.dueControl && next.dueDay ? Number(next.dueDay) : null,
        dueDateRule: next.dueDateRule,
        saturdayBusinessDay: next.saturdayBusinessDay,
      };
      const id = next.id || next.row?.[8];
      const { data } = id
        ? await api.put(`/obligations/${id}`, payload)
        : await api.post('/obligations', payload);
      const savedRow = obligationToRow(data);
      setObligationRows((current) => {
        if (!id) return [savedRow, ...current];
        return current.map((row) => row[8] === id ? savedRow : row);
      });
      onObligationSaved?.();
      setEditing(null);
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível salvar a obrigação.');
    }
  }

  return (
    <section className="grid grid-cols-[245px_minmax(0,1fr)]">
      <SideSubMenu items={['Lista de obrigações', 'Grupo de obrigações', 'Vínculos', 'Responsabilidades']} active={section} onChange={setSection} />
      <div className="min-w-0 p-5">
        {section === 'Lista de obrigações' && (
          <>
            <div className="mb-5 flex items-center justify-between"><h2 className="text-2xl font-semibold">Lista de obrigações</h2><button onClick={() => setEditing({ index: -1, row: ['Nova obrigação', 'Pagamento', departments[0], 'NOVO', 'Mensal', 'Ativo', 'Não'] })} className="rounded bg-[#2693d2] px-5 py-2.5 text-white">+ Nova obrigação</button></div>
            <div className="mb-6 flex items-end gap-5"><TextField label="Buscar por" value={query} onChange={setQuery} placeholder="Buscar" /><label className="pb-2"><input type="checkbox" /> Exibir itens inativos</label><button className="pb-2 text-[#16829b]">⌁ Filtro avancado⌄</button></div>
            {loadingObligations && <p className="mb-3 text-sm text-[#68737a]">Carregando obrigações cadastradas...</p>}
            <DataTable headings={['Obrigação', 'Tipo', 'Departamento', 'Apelido', 'Frequência', 'Status', 'Vencimento', '']} rows={filtered.map((row) => [...row.slice(0, 6), row[7], <ActionButtons key={row[8] || row[0]} onEdit={() => setEditing({ index: obligationRows.indexOf(row), row })} onLink={() => setLinking(row)} onDelete={() => setObligationRows((current) => current.filter((item) => item !== row))} />])} />
          </>
        )}
        {section === 'Grupo de obrigações' && <Groups obligationRows={obligationRows} linkedClients={linkedClients} setLinkedClients={setLinkedClients} setLinkResponsibles={setLinkResponsibles} clientsList={clientsList} clientsData={clientsData} />}
        {section === 'Vínculos' && <LinksMatrix obligationRows={obligationRows} linkedClients={linkedClients} setLinkedClients={setLinkedClients} linkResponsibles={linkResponsibles} setLinkResponsibles={setLinkResponsibles} clientsList={clientsList} clientsData={clientsData} />}
        {section === 'Responsabilidades' && <Responsibilities />}
      </div>
      {editing && <ObligationModal editing={editing} onClose={() => setEditing(null)} onSave={saveObligation} />}
      {linking && <LinkClientsModal obligation={linking} linkedClients={linkedClients} setLinkedClients={setLinkedClients} clientsList={clientsList} clientsData={clientsData} onClose={() => setLinking(null)} />}
    </section>
  );
}

function Legend({ label, color }) {
  return <span className="flex items-center gap-2"><i className={`h-3 w-3 rounded-full ${color}`} />{label}</span>;
}

function SideSubMenu({ items, active, onChange }) {
  return <aside className="min-h-[610px] border-r border-[#dfe5e8] bg-[#fbfbfb]">{items.map((item) => <button key={item} onClick={() => onChange(item)} className={`block w-full px-5 py-4 text-left text-sm ${active === item ? 'bg-[#e5f6fb] text-[#16829b]' : ''}`}>{item}</button>)}</aside>;
}

function DataTable({ headings, rows, statusIndex }) {
  return (
    <div className="overflow-x-auto rounded border border-[#e7ecef]">
      <table className="w-full min-w-[980px] table-auto border-collapse text-left text-sm">
        <thead className="bg-[#f3f3f3] text-[#4c5357]"><tr>{headings.map((head, index) => <th key={`${head}-${index}`} className={`whitespace-nowrap px-4 py-3 font-medium ${index === statusIndex ? 'min-w-[190px]' : ''} ${index === headings.length - 1 ? 'w-14' : ''}`}>{head}</th>)}</tr></thead>
        <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex} className="border-t border-[#e7ecef]">{row.map((cell, cellIndex) => <td key={`${rowIndex}-${cellIndex}`} className={`px-4 py-3 align-middle ${cellIndex === statusIndex ? 'min-w-[190px]' : ''} ${cellIndex === row.length - 1 ? 'w-14 whitespace-nowrap text-right' : ''}`}>{cellIndex === 0 ? <b className="text-[#16829b]">{cell}</b> : cellIndex === statusIndex ? <span className="inline-flex whitespace-nowrap rounded border border-emerald-400 px-2 py-1 text-xs leading-5 text-emerald-700">{cell}</span> : cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Productivity({ tasks }) {
  const done = tasks.filter((task) => isDoneStatus(task.status)).length;
  const open = tasks.length - done;
  const stats = departmentReport(tasks);

  return (
    <div className="grid grid-cols-[260px_1fr] gap-10">
      <BigDonut open={open} done={done} />
      <div>
        <h3 className="mb-5 text-xl font-semibold">Por departamento</h3>
        {stats.length === 0 ? (
          <EmptyReport title="Nenhum dado para exibir" description="Cadastre clientes, vínculos e tarefas para formar os relatórios." />
        ) : (
          <div className="grid grid-cols-2 gap-6">{stats.map((stat) => <DepartmentCard key={stat.title} stat={stat} />)}</div>
        )}
      </div>
    </div>
  );
}

function PendingMap({ tasks }) {
  if (!tasks.length) return <EmptyReport title="Sem pendências" description="As pendências aparecerão aqui quando houver tarefas em aberto." />;
  return <DataTable headings={['Cliente', 'Obrigação', 'Departamento', 'Status']} rows={tasks.map((task) => [task.client, task.obligation, task.department, statusLabel(task.status)])} statusIndex={3} />;
}

function Audit({ protocols }) {
  if (!protocols.length) return <EmptyReport title="Sem auditoria" description="Os protocolos e envios registrados aparecerão aqui." />;
  return <DataTable headings={['Data', 'Arquivo', 'Cliente', 'Responsável', 'Status']} rows={protocols.map((item) => [item.protocolDate, item.fileName, item.client, item.responsible, item.status])} statusIndex={4} />;
}

function CompleteReport({ tasks, protocols }) {
  return <div className="grid grid-cols-3 gap-4"><Stat label="Tarefas filtradas" value={tasks.length} /><Stat label="Protocolos" value={protocols.length} /><Stat label="Baixas concluídas" value={tasks.filter((task) => isDoneStatus(task.status)).length} /></div>;
}

function Stat({ label, value }) {
  return <div className="rounded border border-[#e7ecef] p-5"><p className="text-sm text-[#777]">{label}</p><b className="mt-2 block text-3xl text-[#16829b]">{value}</b></div>;
}

function BigDonut({ open, done }) {
  const total = open + done;
  const donePercent = total ? Math.round((done / total) * 100) : 0;
  const background = total ? `conic-gradient(#91d9a7 0 ${donePercent}%, #f8d66d ${donePercent}% 100%)` : '#e5e7eb';
  return <div><h3 className="mb-5 text-xl font-semibold">Escritório</h3><div className="mx-auto h-48 w-48 rounded-full" style={{ background }}><div className="relative left-12 top-12 grid h-24 w-24 place-items-center rounded-full bg-white text-sm text-[#68737a]">{total ? `${donePercent}%` : '0'}</div></div><div className="mx-auto mt-6 w-44 space-y-2 text-sm"><b className="flex justify-between">EM ABERTO <span>{open}</span></b><Legend label="Vence hoje" color="bg-amber-300" /><Legend label="Fora do prazo" color="bg-red-500" /><b className="flex justify-between pt-3">CONCLUÍDO <span>{done}</span></b><Legend label="Dentro do prazo" color="bg-emerald-300" /></div></div>;
}

function DepartmentCard({ stat }) {
  return <article className="rounded border border-[#e7ecef] p-4"><h4 className="mb-5 text-lg font-semibold text-[#16829b]">{stat.title}</h4><div className="grid grid-cols-[150px_1fr] gap-4"><div className="h-32 w-32 rounded-full" style={{ background: `conic-gradient(#91d9a7 0 ${stat.donePercent}%, #f8d66d ${stat.donePercent}% 100%)` }}><div className="relative left-8 top-8 grid h-16 w-16 place-items-center rounded-full bg-white text-sm">{stat.donePercent}%</div></div><div className="space-y-2 bg-[#f7f7f7] p-3 text-sm"><b className="flex justify-between">EM ABERTO <span>{stat.open}</span></b><Legend label="Vence hoje" color="bg-amber-300" /><Legend label="Fora do prazo" color="bg-red-500" /><b className="flex justify-between pt-3">CONCLUÍDO <span>{stat.done}</span></b><Legend label="Dentro do prazo" color="bg-emerald-300" /></div></div></article>;
}

function EmptyReport({ title, description }) {
  return (
    <div className="rounded border border-dashed border-[#cfd8dd] bg-[#fafbfc] p-10 text-center text-sm text-[#68737a]">
      <b className="block text-base text-[#3f4548]">{title}</b>
      <span className="mt-2 block">{description}</span>
    </div>
  );
}

function departmentReport(tasks) {
  const grouped = tasks.reduce((acc, task) => {
    const key = task.department || 'Sem departamento';
    const current = acc[key] || { title: key, open: 0, done: 0 };
    if (isDoneStatus(task.status)) current.done += 1;
    else current.open += 1;
    return { ...acc, [key]: current };
  }, {});

  return Object.values(grouped).map((stat) => {
    const total = stat.open + stat.done;
    return { ...stat, donePercent: total ? Math.round((stat.done / total) * 100) : 0 };
  });
}

function ActionButtons({ onEdit, onLink, onDelete }) {
  return <div className="flex items-center justify-end gap-2 text-[#16829b]"><button onClick={onEdit} title="Editar" aria-label="Editar" className="rounded p-1 hover:bg-sky-50"><Pencil size={16} /></button><button onClick={onLink} title="Vincular tarefa" aria-label="Vincular tarefa" className="rounded p-1 hover:bg-sky-50"><Link2 size={16} /></button><button onClick={onDelete} title="Excluir" aria-label="Excluir" className="rounded p-1 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button></div>;
}

function ObligationModal({ editing, onClose, onSave }) {
  const [name, setName] = useState(editing.row[0]);
  const [type, setType] = useState(editing.row[1]);
  const [department, setDepartment] = useState(editing.row[2]);
  const [nickname, setNickname] = useState(editing.row[3]);
  const [frequency, setFrequency] = useState(editing.row[4] || 'Mensal');
  const [status, setStatus] = useState(editing.row[5]);
  const [physicalOnly, setPhysicalOnly] = useState(Boolean(editing.row[15]));
  const [dueControl, setDueControl] = useState(editing.row[10] !== false);
  const [ruleMonth, setRuleMonth] = useState(editing.row[11] ? String(editing.row[11]) : '');
  const [dueDay, setDueDay] = useState(editing.row[12] ? String(editing.row[12]) : '');
  const [nonBusinessDayRule, setNonBusinessDayRule] = useState(editing.row[13] === 'POSTERGA' ? 'Dias Uteis - Posterga' : 'Dias Corridos - Antecipa');
  const [saturdayIsBusinessDay, setSaturdayIsBusinessDay] = useState(editing.row[14] ? 'Sim' : 'Nao');
  const [competence, setCompetence] = useState('06/2026');
  const [simulationResult, setSimulationResult] = useState('');
  const frequencyCode = frequencyValues[frequency] || frequency;
  const hasScheduledDueDate = dueControl && frequencyCode !== 'NONE';
  const usesRuleMonth = ['QUARTERLY', 'YEARLY'].includes(frequencyCode);

  function simulateDueDate() {
    if (!hasScheduledDueDate) {
      setSimulationResult('Esta obrigação está como por evento e não entra no calendário automaticamente.');
      return;
    }
    const result = calculateDueDate({
      competence,
      frequency,
      ruleMonth,
      dueDay,
      nonBusinessDayRule,
      saturdayIsBusinessDay,
    });
    setSimulationResult(result.error || `Vencimento simulado: ${result.date}`);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/30">
      <div className="absolute inset-x-8 top-6 max-h-[92vh] overflow-auto rounded bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e7ecef] p-4"><h2 className="text-2xl font-semibold">{name}</h2><button onClick={onClose} className="text-2xl text-[#aaa]">×</button></div>
        <div className="grid grid-cols-[1fr_240px] gap-9 p-4">
          <TextField label="Nome da obrigacao" value={name} onChange={setName} />
          <SelectField label="Tipo de obrigacao" value={type} onChange={setType} options={['Pagamento', 'Cadastral', 'Declaração', 'Documento', 'Outro']} />
          <SelectField label="Departamento da obrigacao" value={department} onChange={setDepartment} options={departments} />
          <div className="grid grid-cols-2 gap-4"><TextField label="Apelido da obrigacao" value={nickname} onChange={setNickname} /><SelectField label="Status da obrigacao" value={status} onChange={setStatus} options={['Ativo', 'Inativo']} /></div>
          <label className="rounded border border-[#e7ecef] p-3"><input type="checkbox" checked={physicalOnly} onChange={(event) => setPhysicalOnly(event.target.checked)} /> Entrega somente fisica</label>
          <label className="rounded border border-[#e7ecef] p-3"><input type="checkbox" checked={dueControl} onChange={(event) => setDueControl(event.target.checked)} /> Controle de vencimento</label>
        </div>
        <div className="border-t border-[#e7ecef] p-4">
          <h3 className="mb-5 text-lg">Cadastro de Regras de Vencimento</h3>
          <div className="grid grid-cols-5 gap-8">
            <SelectField label="Frequência" value={frequency} onChange={(value) => {
              setFrequency(value);
              if ((frequencyValues[value] || value) === 'NONE') {
                setDueControl(false);
                setRuleMonth('');
              } else {
                setDueControl(true);
              }
            }} options={['Mensal', 'Trimestral', 'Anual', 'Por evento']} />
            <TextField label={usesRuleMonth ? 'Mês inicial/base' : 'Mês'} value={ruleMonth} onChange={setRuleMonth} placeholder={usesRuleMonth ? '1 a 12' : 'Não usado'} />
            <TextField label="Dia do vencimento" value={dueDay} onChange={setDueDay} placeholder={hasScheduledDueDate ? '1 a 31' : 'Não usado'} />
            <SelectField label="Data nao util" value={nonBusinessDayRule} onChange={setNonBusinessDayRule} options={['Dias Corridos - Antecipa', 'Dias Uteis - Posterga']} />
            <SelectField label="Sabado e dia util?" value={saturdayIsBusinessDay} onChange={setSaturdayIsBusinessDay} options={['Nao', 'Sim']} />
          </div>
          <p className="mt-3 text-sm text-[#68737a]">
            {frequencyCode === 'NONE'
              ? 'Obrigações por evento ficam fora do calendário e da planilha automática até serem tratadas manualmente.'
              : 'Alterações nesta regra atualizam os vencimentos exibidos no calendário e na planilha.'}
          </p>
        </div>
        <div className="bg-[#f3f3f3] p-4">
          <h3 className="mb-5 text-lg">Simular vencimento</h3>
          <div className="flex items-end gap-8"><TextField label="Competencia" value={competence} onChange={setCompetence} placeholder="mm/aaaa ou aaaa" /><button onClick={simulateDueDate} className="rounded border border-[#16829b] px-5 py-2 text-[#16829b]">Simular vencimento</button><span>{simulationResult}</span></div>
        </div>
        <div className="flex justify-end gap-3 border-t border-[#e7ecef] p-4"><button onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button><button onClick={onClose} className="rounded border border-[#16829b] px-5 py-2 text-[#16829b]">Excluir</button><button onClick={() => onSave({ row: editing.row, index: editing.index, id: editing.row[8], name, type, department, nickname, frequency, status, physicalOnly, dueControl, ruleMonth, dueDay, dueDateRule: nonBusinessDayRule.includes('Posterga') ? 'POSTERGA' : 'ANTECIPA', saturdayBusinessDay: saturdayIsBusinessDay === 'Sim' })} className="rounded bg-[#2693d2] px-5 py-2 text-white">Salvar</button></div>
      </div>
    </div>
  );
}

function LinkClientsModal({ obligation, linkedClients, setLinkedClients, clientsList, clientsData, onClose }) {
  const obligationName = obligation[0];
  const obligationId = obligation[8];
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [initialIds, setInitialIds] = useState([]);
  const [unlinkEndsAt, setUnlinkEndsAt] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const visibleClients = clientsData.filter((client) => client.name.toLowerCase().includes(query.toLowerCase()));
  const pendingUnlinks = initialIds.filter((clientId) => !selectedIds.includes(clientId));

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.get('/obligations/links/matrix')
      .then(({ data }) => {
        if (!active) return;
        const ids = (data.links || [])
          .filter((link) => link.active && link.obligation?.id === obligationId)
          .map((link) => link.client?.id)
          .filter(Boolean);
        setSelectedIds(ids);
        setInitialIds(ids);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [obligationId]);

  function toggleClient(clientId) {
    setSelectedIds((current) => current.includes(clientId)
      ? current.filter((id) => id !== clientId)
      : [...current, clientId]);
  }

  async function saveLinks() {
    if (!obligationId) {
      window.alert('Salve a obrigação antes de vincular clientes.');
      return;
    }

    try {
      const current = new Set(selectedIds);
      const initial = new Set(initialIds);
      const toAdd = selectedIds.filter((clientId) => !initial.has(clientId));
      const toRemove = initialIds.filter((clientId) => !current.has(clientId));
      if (toRemove.length && !unlinkEndsAt) {
        window.alert('Informe a data de término dos vínculos removidos.');
        return;
      }
      const matrix = toRemove.length ? (await api.get('/obligations/links/matrix')).data : { links: [] };

      await Promise.all([
        ...toAdd.map((clientId) => api.post('/obligations/links', { clientId, obligationId, active: true })),
        ...toRemove.map((clientId) => {
          const link = (matrix.links || []).find((item) => item.active && item.client?.id === clientId && item.obligation?.id === obligationId);
          return link?.id ? api.delete(`/obligations/links/${link.id}`, { data: { endsAt: dateInputToIso(unlinkEndsAt) } }) : null;
        }).filter(Boolean),
      ]);

      const selectedNames = clientsData
        .filter((client) => selectedIds.includes(client.id))
        .map((client) => client.name);
      setLinkedClients((currentLinks) => ({ ...currentLinks, [obligationId]: selectedNames }));
      onClose();
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível salvar os vínculos.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/30">
      <div className="absolute left-1/2 top-10 w-[760px] -translate-x-1/2 rounded bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e7ecef] p-5">
          <div>
            <h2 className="text-2xl font-semibold">Vincular tarefa</h2>
            <p className="mt-1 text-sm text-[#68737a]">{obligationName}</p>
          </div>
          <button onClick={onClose} className="text-2xl text-[#aaa]">×</button>
        </div>
        <div className="p-5">
          <div className="mb-4 grid grid-cols-[1fr_180px] gap-4">
            <TextField label="Buscar cliente" value={query} onChange={setQuery} placeholder="Nome, codigo, CPF/CNPJ" />
            <div className="rounded border border-[#dfe5e8] p-3 text-sm">
              <b>{selectedIds.length}</b> cliente(s) vinculado(s)
            </div>
          </div>
          {pendingUnlinks.length > 0 && (
            <div className="mb-4 rounded border border-amber-200 bg-amber-50 p-3">
              <DateField label="Data de término dos vínculos removidos" value={unlinkEndsAt} onChange={setUnlinkEndsAt} />
            </div>
          )}
          {loading && <p className="mb-3 text-sm text-[#68737a]">Carregando vínculos...</p>}
          <div className="overflow-hidden rounded border border-[#e7ecef]">
            {visibleClients.map((client) => (
              <label key={client.id} className="flex cursor-pointer items-center justify-between border-b border-[#e7ecef] px-4 py-3 last:border-b-0">
                <span>{client.name}</span>
                <input type="checkbox" checked={selectedIds.includes(client.id)} onChange={() => toggleClient(client.id)} />
              </label>
            ))}
            {visibleClients.length === 0 && <p className="px-4 py-6 text-center text-sm text-[#68737a]">Nenhum cliente cadastrado.</p>}
          </div>
        </div>
        <div className="flex justify-end gap-3 border-t border-[#e7ecef] p-4">
          <button onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button>
          <button onClick={saveLinks} className="rounded bg-[#2693d2] px-5 py-2 text-white">Salvar vinculos</button>
        </div>
      </div>
    </div>
  );
}

function calculateDueDate({ competence, frequency, ruleMonth, dueDay, nonBusinessDayRule, saturdayIsBusinessDay }) {
  const clean = competence.trim();
  const match = clean.match(/^(\d{1,2})\/(\d{4})$/) || clean.match(/^(\d{4})$/);
  if (!match) return { error: 'Informe a competencia como mm/aaaa ou aaaa.' };

  const competenceMonth = match[2] ? Number(match[1]) - 1 : 0;
  const competenceYear = Number(match[2] || match[1]);
  const monthNumber = Math.min(Math.max(Number(ruleMonth || competenceMonth + 1), 1), 12) - 1;
  const dayNumber = Math.min(Math.max(Number(dueDay || 1), 1), 31);
  const targetMonth = frequency === 'Mensal' ? competenceMonth : monthNumber;
  const targetYear = frequency === 'Mensal' && targetMonth < competenceMonth ? competenceYear + 1 : competenceYear;
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const date = new Date(targetYear, targetMonth, Math.min(dayNumber, lastDay));

  const saturdayWorks = saturdayIsBusinessDay === 'Sim';
  while (isNonBusinessDay(date, saturdayWorks)) {
    date.setDate(date.getDate() + (nonBusinessDayRule.includes('Antecipa') ? -1 : 1));
  }

  return { date: date.toLocaleDateString('pt-BR') };
}

function isNonBusinessDay(date, saturdayWorks) {
  const day = date.getDay();
  return day === 0 || (!saturdayWorks && day === 6);
}

function Groups({ obligationRows, linkedClients, setLinkedClients, setLinkResponsibles, clientsList, clientsData }) {
  const [groups, setGroups] = useState([]);
  const [query, setQuery] = useState('');
  const [editingGroup, setEditingGroup] = useState(null);
  const [linkingGroup, setLinkingGroup] = useState(null);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const filtered = groups.filter((group) => `${group.nickname} ${group.name}`.toLowerCase().includes(query.toLowerCase()));

  useEffect(() => {
    setLoadingGroups(true);
    api.get('/obligations/groups/list')
      .then(({ data }) => {
        setGroups(data.map((group) => ({
          id: group.id,
          nickname: group.nickname,
          name: group.name,
          obligations: (group.items || []).map((item) => item.obligation?.name).filter(Boolean),
          obligationIds: (group.items || []).map((item) => item.obligation?.id).filter(Boolean),
        })));
      })
      .catch(() => {})
      .finally(() => setLoadingGroups(false));
  }, []);

  async function saveGroup(nextGroup) {
    const obligationIds = nextGroup.obligations
      .map((obligationName) => obligationRows.find((row) => row[0] === obligationName)?.[8])
      .filter(Boolean);

    try {
      const payload = { nickname: nextGroup.nickname, name: nextGroup.name, obligationIds };
      const { data } = nextGroup.id
        ? await api.put(`/obligations/groups/${nextGroup.id}`, payload)
        : await api.post('/obligations/groups', payload);
      const savedGroup = {
        id: data.id,
        nickname: data.nickname,
        name: data.name,
        obligations: (data.items || []).map((item) => item.obligation?.name).filter(Boolean),
        obligationIds: (data.items || []).map((item) => item.obligation?.id).filter(Boolean),
      };
      setGroups((current) => {
        if (!nextGroup.id) return [savedGroup, ...current];
        return current.map((group) => group.id === savedGroup.id ? savedGroup : group);
      });
      setEditingGroup(null);
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível salvar o grupo.');
    }
  }

  async function deleteGroup(groupId) {
    if (!window.confirm('Excluir este grupo de obrigações?')) return;
    try {
      await api.delete(`/obligations/groups/${groupId}`);
      setGroups((current) => current.filter((group) => group.id !== groupId));
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível excluir o grupo.');
    }
  }

  return (
    <div>
      <div className="mb-7 flex justify-between">
        <h2 className="text-2xl font-semibold">Grupo de obrigacoes</h2>
        <div className="flex gap-2">
          <button onClick={() => groups[0] && setLinkingGroup(groups[0])} disabled={!groups.length} className="rounded bg-[#f2f2f2] px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50">Vincular por grupo</button>
          <button onClick={() => setEditingGroup({ id: null, nickname: '', name: '', obligations: [] })} className="rounded bg-[#2693d2] px-4 py-2 text-white">+ Novo grupo</button>
        </div>
      </div>
      <TextField label="" value={query} onChange={setQuery} placeholder="Buscar por apelido ou grupo..." />
      {loadingGroups && <p className="mt-3 text-sm text-[#68737a]">Carregando grupos cadastrados...</p>}
      <div className="mt-5 overflow-hidden rounded border border-[#e7ecef]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#f3f3f3]"><tr><th className="px-4 py-3">Apelido</th><th className="px-4 py-3">Grupo de obrigacoes</th><th className="px-4 py-3">Qtd de obrigacoes</th><th className="px-4 py-3"></th></tr></thead>
          <tbody>
            {filtered.map((group) => (
              <tr key={group.id} className="border-t border-[#e7ecef]">
                <td className="px-4 py-3 font-semibold text-[#16829b]">{group.nickname}</td>
                <td className="px-4 py-3">{group.name}</td>
                <td className="px-4 py-3">{group.obligations.length}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-4 text-[#16829b]">
                    <button onClick={() => setLinkingGroup(group)} title="Vincular grupo" aria-label="Vincular grupo"><Link2 size={16} /></button>
                    <button onClick={() => setEditingGroup(group)} title="Editar grupo" aria-label="Editar grupo"><Pencil size={16} /></button>
                    <button onClick={() => deleteGroup(group.id)} title="Excluir grupo" aria-label="Excluir grupo"><Trash2 size={16} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editingGroup && <GroupEditorModal group={editingGroup} obligationRows={obligationRows} onClose={() => setEditingGroup(null)} onSave={saveGroup} />}
      {linkingGroup && <GroupLinkModal group={linkingGroup} groups={groups} setGroup={setLinkingGroup} linkedClients={linkedClients} setLinkedClients={setLinkedClients} setLinkResponsibles={setLinkResponsibles} clientsList={clientsList} clientsData={clientsData} onClose={() => setLinkingGroup(null)} />}
    </div>
  );
}

function GroupEditorModal({ group, obligationRows, onClose, onSave }) {
  const [nickname, setNickname] = useState(group.nickname);
  const [name, setName] = useState(group.name);
  const [selectedObligations, setSelectedObligations] = useState(group.obligations || []);

  function toggleObligation(obligationName) {
    setSelectedObligations((current) => current.includes(obligationName)
      ? current.filter((item) => item !== obligationName)
      : [...current, obligationName]);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/30">
      <div className="absolute left-1/2 top-8 w-[860px] -translate-x-1/2 rounded bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e7ecef] p-5">
          <h2 className="text-2xl font-semibold">{group.id ? 'Editar grupo' : 'Novo grupo'}</h2>
          <button onClick={onClose} className="text-2xl text-[#aaa]">×</button>
        </div>
        <div className="grid grid-cols-2 gap-5 p-5">
          <TextField label="Apelido" value={nickname} onChange={setNickname} placeholder="Ex.: FPD" />
          <TextField label="Nome do grupo" value={name} onChange={setName} placeholder="Ex.: Folha de Pagamento" />
        </div>
        <div className="px-5 pb-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">Obrigacoes do grupo</h3>
            <span className="text-sm text-[#68737a]">{selectedObligations.length} selecionada(s)</span>
          </div>
          <div className="max-h-80 overflow-auto rounded border border-[#e7ecef]">
            {obligationRows.map((row) => (
              <label key={row[0]} className="grid cursor-pointer grid-cols-[32px_1fr_160px_140px] border-b border-[#e7ecef] px-4 py-3 text-sm last:border-b-0">
                <input type="checkbox" checked={selectedObligations.includes(row[0])} onChange={() => toggleObligation(row[0])} />
                <span className="font-semibold text-[#16829b]">{row[0]}</span>
                <span>{row[2]}</span>
                <span>{row[4]}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-3 border-t border-[#e7ecef] p-4">
          <button onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button>
          <button onClick={() => onSave({ id: group.id, nickname: nickname || 'NOVO', name: name || 'Novo grupo', obligations: selectedObligations })} className="rounded bg-[#2693d2] px-5 py-2 text-white">Salvar grupo</button>
        </div>
      </div>
    </div>
  );
}

function GroupLinkModal({ group, groups, setGroup, linkedClients, setLinkedClients, setLinkResponsibles, clientsList, clientsData, onClose }) {
  const visibleClients = clientsList;
  const [selectedClients, setSelectedClients] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(group.id);
  const activeGroup = groups.find((item) => item.id === selectedGroupId) || group;

  function toggleClient(client) {
    setSelectedClients((current) => current.includes(client) ? current.filter((item) => item !== client) : [...current, client]);
  }

  async function applyGroupLink() {
    const clientIds = selectedClients
      .map((clientName) => clientsData.find((client) => client.name === clientName)?.id)
      .filter(Boolean);
    if (!clientIds.length) {
      window.alert('Selecione ao menos um cliente.');
      return;
    }

    try {
      await api.post(`/obligations/groups/${activeGroup.id}/link-clients`, { clientIds });
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível salvar os vínculos.');
      return;
    }

    setLinkedClients((current) => {
      const next = { ...current };
      activeGroup.obligations.forEach((obligation) => {
        const existing = next[obligation] || [];
        next[obligation] = Array.from(new Set([...existing, ...selectedClients]));
      });
      return next;
    });
    setLinkResponsibles((current) => {
      const next = { ...current };
      activeGroup.obligations.forEach((obligation) => {
        selectedClients.forEach((client) => {
          next[`${obligation}::${client}`] = next[`${obligation}::${client}`] || 'Ana Carolina';
        });
      });
      return next;
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/30">
      <div className="absolute left-1/2 top-8 w-[860px] -translate-x-1/2 rounded bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e7ecef] p-5">
          <div>
            <h2 className="text-2xl font-semibold">Vincular por grupo</h2>
            <p className="mt-1 text-sm text-[#68737a]">Aplique varias obrigacoes aos mesmos clientes de uma vez.</p>
          </div>
          <button onClick={onClose} className="text-2xl text-[#aaa]">×</button>
        </div>
        <div className="grid grid-cols-[1fr_1fr] gap-6 p-5">
          <div>
            <SelectField label="Grupo de obrigacoes" value={selectedGroupId} onChange={(id) => { setSelectedGroupId(id); setGroup(groups.find((item) => item.id === id)); }} options={groups.map((item) => ({ value: item.id, label: item.name }))} />
            <div className="mt-4 rounded border border-[#e7ecef]">
              <div className="bg-[#f3f3f3] px-4 py-3 font-semibold">{activeGroup.name}</div>
              <div className="max-h-72 overflow-auto">
                {activeGroup.obligations.map((obligation) => (
                  <div key={obligation} className="border-t border-[#e7ecef] px-4 py-3 text-sm text-[#16829b]">{obligation}</div>
                ))}
              </div>
            </div>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold">Clientes</h3>
              <span className="text-sm text-[#68737a]">{selectedClients.length} selecionado(s)</span>
            </div>
            <div className="max-h-[390px] overflow-y-auto rounded border border-[#e7ecef]">
              {visibleClients.map((client) => (
                <label key={client} className="flex cursor-pointer items-center justify-between border-b border-[#e7ecef] px-4 py-3 last:border-b-0">
                  <span>{client}</span>
                  <input type="checkbox" checked={selectedClients.includes(client)} onChange={() => toggleClient(client)} />
                </label>
              ))}
              {visibleClients.length === 0 && <p className="px-4 py-6 text-center text-sm text-[#68737a]">Nenhum cliente cadastrado.</p>}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-3 border-t border-[#e7ecef] p-4">
          <button onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button>
          <button onClick={applyGroupLink} className="rounded bg-[#2693d2] px-5 py-2 text-white">Vincular grupo</button>
        </div>
      </div>
    </div>
  );
}

function LinksMatrix({ obligationRows, linkedClients, setLinkedClients, linkResponsibles, setLinkResponsibles, clientsList, clientsData }) {
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('Todos');
  const [cell, setCell] = useState(null);
  const [linkIds, setLinkIds] = useState({});
  const availableClients = clientsList;
  const visibleClients = availableClients.filter((client) => client.toLowerCase().includes(query.toLowerCase()));
  const visibleObligations = obligationRows
    .filter((row) => department === 'Todos' || row[2] === department);

  useEffect(() => {
    api.get('/obligations/links/matrix')
      .then(({ data }) => {
        const nextLinked = {};
        const nextResponsibles = {};
        const nextLinkIds = {};
        (data.links || []).forEach((link) => {
          if (!link.active || !link.client?.name || !link.obligation?.id) return;
          const obligationKey = link.obligation.id;
          const clientName = link.client.name;
          nextLinked[obligationKey] = [...(nextLinked[obligationKey] || []), clientName];
          nextResponsibles[`${obligationKey}::${clientName}`] = link.responsible?.name || 'Ana Carolina';
          nextLinkIds[`${obligationKey}::${clientName}`] = link.id;
        });
        setLinkedClients(nextLinked);
        setLinkResponsibles(nextResponsibles);
        setLinkIds(nextLinkIds);
      })
      .catch(() => {});
  }, [setLinkedClients, setLinkResponsibles]);

  function isLinked(obligationKey, client) {
    return (linkedClients[obligationKey] || []).includes(client);
  }

  function responsibleInitials(obligationKey, client) {
    return getInitials(linkResponsibles[`${obligationKey}::${client}`] || 'Ana Carolina');
  }

  return (
    <div className="min-w-0">
      <div className="mb-7 flex justify-between">
        <h2 className="text-2xl font-semibold">Vincular</h2>
        <div className="flex gap-2">
          <button className="rounded bg-[#f2f2f2] px-4 py-2">Atualizar inicio de controle</button>
          <button className="rounded bg-[#f2f2f2] px-4 py-2">Vincular por grupo</button>
        </div>
      </div>
      <div className="mb-6 grid grid-cols-5 gap-4">
        <TextField label="Buscar por" value={query} onChange={setQuery} placeholder="Nome, codigo, CPF/CNPJ" />
        <SelectField label="Departamento" value={department} onChange={setDepartment} options={['Todos', ...departments]} />
        <SelectField label="Regime tributario" value="Todos" onChange={() => {}} options={['Todos', 'Simples Nacional', 'Lucro Real']} />
        <SelectField label="Ramo de atividade" value="Todos" onChange={() => {}} options={['Todos', 'Comercio', 'Servico']} />
        <button className="self-end rounded border border-[#16829b] px-5 py-2 text-[#16829b]">Filtrar</button>
      </div>
      <div className="mb-3 text-sm text-[#68737a]">Clique em um quadradinho para atribuir, alterar responsavel ou remover a tarefa daquele cliente.</div>
      <div className="max-h-[620px] w-full max-w-full overflow-auto rounded border border-[#e7ecef]">
        <table className="table-fixed text-sm" style={{ minWidth: `${360 + visibleObligations.length * 92}px` }}>
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-30 w-[360px] bg-[#eee] p-3 text-left shadow-[4px_0_0_#e7ecef]">Cliente</th>
              {visibleObligations.map((row) => <th key={row[8] || row[0]} className="sticky top-0 z-20 h-36 w-[92px] bg-[#eee] p-3 align-bottom [writing-mode:vertical-rl]">{row[3] || row[0]}</th>)}
            </tr>
          </thead>
          <tbody>
            {visibleClients.map((client) => (
              <tr key={client} className="border-t">
                <td className="sticky left-0 z-10 w-[360px] bg-white p-3 font-semibold shadow-[4px_0_0_#e7ecef]">{client}</td>
                {visibleObligations.map((row) => {
                  const obligation = row[0];
                  const obligationKey = row[8] || row[0];
                  const linked = isLinked(obligationKey, client);
                  const clientId = clientsData.find((item) => item.name === client)?.id;
                  return (
                    <td key={obligationKey} className="w-[92px] p-0 text-center">
                      <button
                        onClick={() => setCell({ obligation, obligationKey, obligationId: row[8], client, clientId, linkId: linkIds[`${obligationKey}::${client}`] })}
                        className={`h-14 w-full border-l border-[#e7ecef] ${linked ? 'bg-emerald-50 text-[#2f3a42]' : 'bg-[#f8f8f8] text-[#b8c0c5] hover:bg-[#eef7fb]'}`}
                        title={`${linked ? 'Alterar' : 'Atribuir'} ${obligation} para ${client}`}
                      >
                        {linked ? responsibleInitials(obligationKey, client) : '+'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {visibleObligations.length === 0 && <p className="p-6 text-center text-sm text-[#68737a]">Nenhuma obrigação encontrada para o filtro selecionado.</p>}
      </div>
      {cell && <LinkCellModal cell={cell} linkedClients={linkedClients} setLinkedClients={setLinkedClients} linkResponsibles={linkResponsibles} setLinkResponsibles={setLinkResponsibles} linkIds={linkIds} setLinkIds={setLinkIds} onClose={() => setCell(null)} />}
    </div>
  );
}

function LinkCellModal({ cell, linkedClients, setLinkedClients, linkResponsibles, setLinkResponsibles, linkIds, setLinkIds, onClose }) {
  const responsibles = ['Ana Carolina', 'Mariana Fiscal', 'Carlos Contabil', 'Beatriz Registro'];
  const obligationKey = cell.obligationKey || cell.obligationId || cell.obligation;
  const linked = (linkedClients[obligationKey] || []).includes(cell.client);
  const [responsible, setResponsible] = useState(linkResponsibles[`${obligationKey}::${cell.client}`] || responsibles[0]);
  const [startsAt, setStartsAt] = useState(new Date().toISOString().slice(0, 10));
  const [endsAt, setEndsAt] = useState(new Date().toISOString().slice(0, 10));

  async function saveLink() {
    if (!cell.clientId || !cell.obligationId) {
      window.alert('Não foi possível identificar o cliente ou a obrigação.');
      return;
    }
    if (!startsAt) {
      window.alert('Informe a data de início do vínculo.');
      return;
    }
    let savedLink = null;
    try {
      const { data } = await api.post('/obligations/links', {
        clientId: cell.clientId,
        obligationId: cell.obligationId,
        active: true,
        startsAt: dateInputToIso(startsAt),
      });
      savedLink = data;
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível salvar o vínculo.');
      return;
    }

    setLinkedClients((current) => {
      const currentClients = current[obligationKey] || [];
      return currentClients.includes(cell.client)
        ? current
        : { ...current, [obligationKey]: [...currentClients, cell.client] };
    });
    setLinkResponsibles((current) => ({ ...current, [`${obligationKey}::${cell.client}`]: responsible }));
    if (savedLink?.id) setLinkIds((current) => ({ ...current, [`${obligationKey}::${cell.client}`]: savedLink.id }));
    onClose();
  }

  async function removeLink() {
    const linkId = cell.linkId || linkIds[`${obligationKey}::${cell.client}`];
    if (!linkId) return;
    if (!endsAt) {
      window.alert('Informe a data de término do vínculo.');
      return;
    }
    try {
      await api.delete(`/obligations/links/${linkId}`, { data: { endsAt: dateInputToIso(endsAt) } });
    } catch (error) {
      window.alert(error.response?.data?.error || 'Não foi possível remover o vínculo.');
      return;
    }

    setLinkedClients((current) => ({
      ...current,
      [obligationKey]: (current[obligationKey] || []).filter((client) => client !== cell.client),
    }));
    setLinkResponsibles((current) => {
      const next = { ...current };
      delete next[`${obligationKey}::${cell.client}`];
      return next;
    });
    setLinkIds((current) => {
      const next = { ...current };
      delete next[`${obligationKey}::${cell.client}`];
      return next;
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/30">
      <div className="absolute left-1/2 top-16 w-[620px] -translate-x-1/2 rounded bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e7ecef] p-5">
          <h2 className="text-2xl font-semibold">{linked ? 'Alterar vinculo' : 'Atribuir tarefa'}</h2>
          <button onClick={onClose} className="text-2xl text-[#aaa]">×</button>
        </div>
        <div className="space-y-4 p-5">
          <div className="rounded bg-[#f7f9fa] p-4">
            <p className="text-sm text-[#68737a]">Cliente</p>
            <p className="font-semibold">{cell.client}</p>
            <p className="mt-3 text-sm text-[#68737a]">Obrigacao</p>
            <p className="font-semibold text-[#16829b]">{cell.obligation}</p>
          </div>
          <SelectField label="Responsavel pela tarefa" value={responsible} onChange={setResponsible} options={responsibles} />
          <p className="text-sm text-[#68737a]">A sigla exibida no quadradinho sera <b>{getInitials(responsible)}</b>.</p>
          {linked ? (
            <DateField label="Data de término do vínculo" value={endsAt} onChange={setEndsAt} />
          ) : (
            <DateField label="Data de início do vínculo" value={startsAt} onChange={setStartsAt} />
          )}
        </div>
        <div className="flex justify-between border-t border-[#e7ecef] p-4">
          <button onClick={removeLink} disabled={!linked} className={`rounded border px-5 py-2 ${linked ? 'border-red-300 text-red-600' : 'cursor-not-allowed border-[#ddd] text-[#aaa]'}`}>Desvincular</button>
          <div className="flex gap-3">
            <button onClick={onClose} className="px-4 py-2 text-[#16829b]">Cancelar</button>
            <button onClick={saveLink} className="rounded bg-[#2693d2] px-5 py-2 text-white">{linked ? 'Salvar responsavel' : 'Atribuir tarefa'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function getInitials(name) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function Responsibilities() {
  const [mode, setMode] = useState('departamento');
  return <div><div className="mb-8 bg-yellow-50 p-4">Para realizar a transferencia do responsavel padrao, <button className="text-[#16829b]">acesse a nova tela de responsabilidade</button></div><h2 className="mb-6 text-2xl font-semibold">Responsabilidades</h2><div className="space-y-4"><label><input type="radio" checked={mode === 'departamento'} onChange={() => setMode('departamento')} /> Transferir responsavel do vinculo por departamento</label><br /><label><input type="radio" checked={mode === 'obrigacao'} onChange={() => setMode('obrigacao')} /> Transferir responsavel do vinculo por obrigacao</label><div className="mt-6 max-w-md"><SelectField label={mode === 'departamento' ? 'Departamento' : 'Obrigacao'} value={mode === 'departamento' ? departments[0] : obligationNames[0]} onChange={() => {}} options={mode === 'departamento' ? departments : obligationNames} /></div></div></div>;
}

function buildMonth(year, month) {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  return Array.from({ length: 35 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return { date, current: date.getMonth() === month, key: date.toISOString() };
  });
}

// Cliente arquivado: tarefas em aberto ficam arquivadas; as já baixadas continuam no histórico.
function isArchivedTask(client, taskStatus) {
  return client?.active === false && !['CONCLUIDA', 'SEM_MOVIMENTO', 'COM_MOVIMENTO'].includes(taskStatus);
}

function buildCalendarTasks(links, year, month) {
  const storedMovements = getStoredMovementStatuses();
  return links
    .filter((link) => link.active && link.client && link.obligation?.status === 'ATIVO')
    .map((link) => {
      const dueDate = getObligationDueDate(link.obligation, year, month);
      if (!dueDate) return null;
      if (!isLinkActiveForDueDate(link, dueDate)) return null;
      const statusRecords = link.statusRecords || [];
      const statusRecord = statusRecords.find((record) => record.year === year && record.month === month + 1);
      const taskStatus = storedMovements[statusStorageKey(link.id, year, month)] || statusRecord?.taskStatus || 'EM_ABERTO';
      if (isArchivedTask(link.client, taskStatus)) return null;
      return {
        id: link.id,
        client: link.client.name,
        code: link.client.code,
        cnpj: link.client.cnpj,
        taxRegime: link.client.taxRegime,
        obligationId: link.obligation.id,
        obligation: link.obligation.name,
        nickname: link.obligation.nickname,
        department: link.obligation.department,
        day: dueDate.getDate(),
        dueDate,
        taskStatus,
        status: calendarStatusFromTaskStatus(taskStatus, 'openOnTime'),
      };
    })
    .filter(Boolean);
}

function buildDemandCalendarTasks(demands, year, month, { includeUndated = false } = {}) {
  return demands
    .filter((demand) => demand.status !== 'CANCELED' && (demand.dueDate || includeUndated))
    .map((demand) => {
      const dueDate = demand.dueDate ? getDemandDueDate(demand, year, month) : null;
      if (demand.dueDate && !dueDate) return null;
      const baseDate = demand.dueDate ? new Date(demand.dueDate) : null;
      const isOriginalCompetence = baseDate ? baseDate.getFullYear() === year && baseDate.getMonth() === month : true;
      const taskStatus = isOriginalCompetence && demand.status === 'DONE' ? 'CONCLUIDA' : isOriginalCompetence && demand.status === 'IN_PROGRESS' ? 'EM_ANDAMENTO' : 'EM_ABERTO';
      if (isArchivedTask(demand.client, taskStatus)) return null;
      return {
        id: `demand-${demand.id}-${year}-${month + 1}`,
        source: 'demand',
        demandId: demand.id,
        client: demand.client?.name || 'Sem cliente',
        code: demand.client?.code,
        cnpj: demand.client?.cnpj,
        taxRegime: demand.client?.taxRegime,
        obligationId: `demand-${demand.id}`,
        obligation: demand.title,
        nickname: demand.title,
        department: demand.department || demandCategoryLabel(demand.category),
        day: dueDate?.getDate() || null,
        dueDate,
        taskStatus,
        status: calendarStatusFromTaskStatus(taskStatus, 'openOnTime'),
      };
    })
    .filter(Boolean);
}

function getDemandDueDate(demand, year, month) {
  const baseDate = new Date(demand.dueDate);
  if (Number.isNaN(baseDate.getTime())) return null;
  const selectedDate = new Date(year, month, safeDueDay(year, month, baseDate.getDate()));
  if (selectedDate < startOfDay(baseDate)) return null;

  const monthDiff = (year - baseDate.getFullYear()) * 12 + month - baseDate.getMonth();
  if (monthDiff < 0) return null;
  if (demand.recurrence === 'MONTHLY') return selectedDate;
  if (demand.recurrence === 'QUARTERLY') return monthDiff % 3 === 0 ? selectedDate : null;
  if (demand.recurrence === 'YEARLY') return month === baseDate.getMonth() ? selectedDate : null;
  return monthDiff === 0 ? selectedDate : null;
}

function demandCategoryLabel(category) {
  const labels = {
    FISCAL: 'Tarefas & Processos - Fiscal',
    CONTABIL: 'Tarefas & Processos - Contábil',
    FOLHA_PAGAMENTO: 'Tarefas & Processos - Folha',
    SOCIETARIO: 'Tarefas & Processos - Societário',
    FINANCEIRO: 'Tarefas & Processos - Financeiro',
    DOCUMENTACAO: 'Tarefas & Processos - Documentação',
    OUTROS: 'Tarefas & Processos',
  };
  return labels[category] || 'Tarefas & Processos';
}

function getObligationDueDate(obligation, year, month) {
  if (obligation.dueControl === false || !obligation.dueDay || obligation.frequency === 'NONE') return null;

  if (obligation.frequency === 'YEARLY') {
    const targetMonth = Number(obligation.ruleMonth || 1) - 1;
    if (targetMonth !== month) return null;
    return adjustDueDate(new Date(year, targetMonth, safeDueDay(year, targetMonth, obligation.dueDay)), obligation);
  }

  if (obligation.frequency === 'QUARTERLY') {
    const baseMonth = obligation.ruleMonth ? Number(obligation.ruleMonth) - 1 : 0;
    const monthDiff = ((month - baseMonth) % 3 + 3) % 3;
    if (monthDiff !== 0) return null;
  }

  return adjustDueDate(new Date(year, month, safeDueDay(year, month, obligation.dueDay)), obligation);
}

function safeDueDay(year, month, dueDay) {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return Math.min(Math.max(Number(dueDay || 1), 1), lastDay);
}

function adjustDueDate(date, obligation) {
  const result = new Date(date);
  const direction = obligation.dueDateRule === 'POSTERGA' ? 1 : -1;
  const saturdayWorks = Boolean(obligation.saturdayBusinessDay);
  while (isNonBusinessDay(result, saturdayWorks)) {
    result.setDate(result.getDate() + direction);
  }
  return result;
}

function summarizeStatuses(tasks, date, today) {
  return Object.entries(tasks.reduce((acc, task) => {
    const status = statusForDate(task, date, today);
    return { ...acc, [status]: (acc[status] || 0) + 1 };
  }, {})).map(([color, value]) => ({ color, value }));
}

function isDoneStatus(status) {
  return ['doneOnTime', 'doneLate', 'noMovement', 'withMovement'].includes(status);
}

function statusForDate(task, date, today) {
  if (isDoneStatus(task.status)) return task.status;
  if (task.taskStatus === 'EM_ANDAMENTO' || task.status === 'inProgress') return 'inProgress';
  const dueDate = startOfDay(date);
  if (dueDate < today) return 'overdue';
  if (dueDate.getTime() === today.getTime()) return 'dueToday';
  return 'openOnTime';
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dateInputToIso(value) {
  return new Date(`${value}T12:00:00`).toISOString();
}

function isLinkActiveForDueDate(link, dueDate) {
  const due = startOfDay(dueDate);
  if (link.startsAt && due < startOfDay(new Date(link.startsAt))) return false;
  if (link.endsAt && due > startOfDay(new Date(link.endsAt))) return false;
  return true;
}

function isSameMonth(date, today) {
  return date.getMonth() === today.getMonth() && date.getFullYear() === today.getFullYear();
}

function statusLabel(status) {
  const labels = {
    doneOnTime: 'Concluida no prazo',
    dueToday: 'Vence hoje',
    openOnTime: 'Dentro do prazo',
    inProgress: 'Em andamento',
    overdue: 'Atrasada',
    doneLate: 'Concluida em atraso',
    noMovement: 'Sem movimento',
    withMovement: 'Com movimento',
  };
  return labels[status] || status;
}

function calendarStatusFromTaskStatus(taskStatus, currentStatus = 'openOnTime') {
  if (taskStatus === 'EM_ANDAMENTO') return 'inProgress';
  if (taskStatus === 'SEM_MOVIMENTO') return 'noMovement';
  if (taskStatus === 'COM_MOVIMENTO') return 'withMovement';
  if (taskStatus === 'CONCLUIDA') return currentStatus === 'overdue' ? 'doneLate' : 'doneOnTime';
  return 'openOnTime';
}

function kanbanColumnForTask(task, columns, customStatuses, year, month) {
  const customColumn = customStatuses[statusStorageKey(task.id, year, month)];
  if (customColumn && columns.some((column) => column.id === customColumn)) return customColumn;
  if (['doneOnTime', 'doneLate', 'noMovement', 'withMovement'].includes(task.status) || ['CONCLUIDA', 'SEM_MOVIMENTO', 'COM_MOVIMENTO'].includes(task.taskStatus)) {
    return columns.find((column) => column.taskStatus === 'CONCLUIDA')?.id || columns[0]?.id;
  }
  if (task.taskStatus === 'EM_ANDAMENTO' || task.status === 'inProgress') {
    return columns.find((column) => column.taskStatus === 'EM_ANDAMENTO')?.id || columns[0]?.id;
  }
  return columns.find((column) => column.taskStatus === 'EM_ABERTO')?.id || columns[0]?.id;
}

function isInvoiceMovementTask(task) {
  const text = `${task.obligation || ''} ${task.nickname || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /\bnfs\b|\bnfse\b|\bnfs-e\b|\bnfe\b|\bnf-e\b|\bnfc\b|\bnfce\b|\bnfc-e\b|nota fiscal/.test(text);
}

function taxRegimeLabel(value) {
  const labels = {
    PESSOA_FISICA: 'Pessoa Física',
    SIMPLES_NACIONAL: 'SIMPLES',
    LUCRO_PRESUMIDO: 'Lucro Presumido',
    LUCRO_REAL: 'Lucro Real',
    MEI: 'MEI',
    IMUNE_ISENTA: 'Imune/Isenta',
  };
  return labels[value] || value || '-';
}

function groupTasks(tasks, by) {
  return tasks.reduce((acc, task) => {
    const key = by === 'cliente' ? task.client : task.obligation;
    return { ...acc, [key]: [...(acc[key] || []), task] };
  }, {});
}

export default function Obligations() {
  const [activeTab, setActiveTab] = useState('Calendário');
  const [tasks, setTasks] = useState([]);
  const [calendarReloadKey, setCalendarReloadKey] = useState(0);
  const [obligationRows, setObligationRows] = useState(seedObligations);
  const [linkedClients, setLinkedClients] = useState({});
  const [serverClients, setServerClients] = useState([]);

  useEffect(() => {
    api.get('/clients')
      .then(({ data }) => setServerClients(data.filter((client) => client.active !== false)))
      .catch(() => setServerClients([]));
  }, []);

  const clientsList = serverClients.map((client) => client.name);
  const content = {
    Calendário: <Calendar tasks={tasks} setTasks={setTasks} reloadKey={calendarReloadKey} />,
    Planilha: <SpreadsheetView tasks={tasks} setTasks={setTasks} reloadKey={calendarReloadKey} />,
    Kanban: <KanbanView tasks={tasks} setTasks={setTasks} reloadKey={calendarReloadKey} />,
    Conferência: <Conference />,
    Protocolos: <Protocols />,
    Relatórios: <Reports tasks={tasks} protocols={[]} />,
    Configurações: <Configurations obligationRows={obligationRows} setObligationRows={setObligationRows} linkedClients={linkedClients} setLinkedClients={setLinkedClients} clientsList={clientsList} clientsData={serverClients} onObligationSaved={() => setCalendarReloadKey((value) => value + 1)} />,
  };

  return (
    <AppShell activeTab={activeTab} setActiveTab={setActiveTab}>
      {content[activeTab]}
    </AppShell>
  );
}
