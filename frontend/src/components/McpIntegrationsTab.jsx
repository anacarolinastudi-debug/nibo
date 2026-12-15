import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Trash2 } from 'lucide-react';
import api from '../api/client';

const MCP_URL = `${(import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/api\/?$/, '')}/mcp`;
const dateTime = (value) => (value ? new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');

const FERRAMENTAS = [
  ['buscar_clientes', 'Lista os clientes (código, nome, CNPJ, regime, estado).', false],
  ['detalhes_cliente', 'Cadastro, contatos e obrigações vinculadas de um cliente.', false],
  ['obrigacoes_do_mes', 'Obrigações que vencem no mês, situação e atrasos.', false],
  ['listar_tarefas', 'Tarefas avulsas em aberto (ou por situação), por cliente e prazo.', false],
  ['resumo_notas_do_mes', 'NFS-e, NF-e e NFC-e do mês por cliente.', false],
  ['criar_tarefa', 'Cria uma tarefa para um cliente.', true],
  ['atualizar_status_tarefa', 'Muda a situação de uma tarefa.', true],
  ['dar_baixa_obrigacao', 'Dá baixa (ou desfaz) em uma obrigação do mês.', true],
];

function CopyButton({ text, label = 'Copiar' }) {
  const [ok, setOk] = useState(false);
  return <button type="button" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }); }} className="inline-flex items-center gap-1 rounded border border-[#dfe5e8] px-2 py-1 text-xs text-[#16829b] hover:bg-[#f4f7fb]">
    <Copy size={13} aria-hidden="true" /> {ok ? 'Copiado' : label}
  </button>;
}

export default function McpIntegrationsTab() {
  const [keys, setKeys] = useState([]);
  const [name, setName] = useState('');
  const [canWrite, setCanWrite] = useState(false);
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => api.get('/api-keys').then(({ data }) => setKeys(data)).catch(() => setError('Não foi possível carregar as chaves.'));
  useEffect(() => { load(); }, []);

  async function create(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post('/api-keys', { name, canWrite });
      setCreated(data);
      setName('');
      setCanWrite(false);
      load();
    } catch (err) {
      setError(err.response?.data?.details?.[0]?.mensagem || err.response?.data?.error || 'Não foi possível criar a chave.');
    } finally {
      setSaving(false);
    }
  }

  async function revoke(key) {
    if (!window.confirm(`Revogar a chave "${key.name}"? A IA ou automação que usa essa chave para de funcionar na hora.`)) return;
    await api.delete(`/api-keys/${key.id}`);
    load();
  }

  const exemplo = JSON.stringify({ mcpServers: { 'young-contabil': { type: 'http', url: MCP_URL, headers: { Authorization: 'Bearer SUA_CHAVE' } } } }, null, 2);

  return <div className="max-w-5xl p-8 text-sm">
    <h1 className="text-2xl font-semibold">Integrações (MCP)</h1>
    <p className="mt-1 max-w-3xl text-[#68737a]">
      Conecte IAs e automações (n8n, Cursor, agentes e outros clientes MCP) ao sistema. Cada chave age em nome de quem a criou, só enxerga dados deste escritório
      e pode ser revogada a qualquer momento. As alterações feitas por uma IA ficam registradas.
    </p>

    <section className="mt-6 rounded border border-[#dfe5e8] bg-[#f8fbfd] p-4">
      <h2 className="font-semibold">Como conectar</h2>
      <dl className="mt-3 grid gap-2 md:grid-cols-[180px_1fr]">
        <dt className="text-[#68737a]">Endereço do servidor</dt>
        <dd className="flex flex-wrap items-center gap-2"><code className="select-all rounded bg-white px-2 py-1">{MCP_URL}</code><CopyButton text={MCP_URL} /></dd>
        <dt className="text-[#68737a]">Transporte</dt>
        <dd>Streamable HTTP (às vezes chamado de "HTTP" ou "HTTP streamable")</dd>
        <dt className="text-[#68737a]">Autenticação</dt>
        <dd>Cabeçalho <code className="rounded bg-white px-1">Authorization: Bearer SUA_CHAVE</code> (no n8n: "Bearer Auth")</dd>
      </dl>
      <details className="mt-3">
        <summary className="cursor-pointer text-[#16829b]">IAs que criam o conector conversando (Muse da Meta, Manus e similares)</summary>
        <div className="mt-2 rounded bg-white p-3 text-xs leading-5">
          <p>Peça à IA, com estas palavras:</p>
          <p className="mt-1 select-all rounded bg-[#f4f7fb] p-2">Crie um conector para um servidor MCP remoto. Transporte: Streamable HTTP (POST JSON-RPC). Endereço: {MCP_URL}. Autenticação: bearer token, enviado no cabeçalho Authorization como "Bearer CHAVE". Depois rode initialize e tools/list e me mostre as ferramentas.</p>
          <p className="mt-1">Quando ela pedir a chave, cole só na janela segura de credenciais da própria IA, nunca no meio da conversa.</p>
        </div>
      </details>
      <details className="mt-3">
        <summary className="cursor-pointer text-[#16829b]">Exemplo de configuração em arquivo (Cursor, Claude Code e similares)</summary>
        <div className="mt-2 flex items-start gap-2"><pre className="flex-1 overflow-x-auto rounded bg-white p-3 text-xs">{exemplo}</pre><CopyButton text={exemplo} /></div>
      </details>
    </section>

    <section className="mt-6">
      <h2 className="font-semibold">Gerar chave de acesso</h2>
      <form onSubmit={create} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="block"><span className="mb-1 block text-xs font-medium">Nome (onde vai ser usada)</span><input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: n8n do escritório" className="h-10 w-72 rounded border border-[#dfe5e8] px-3" /></label>
        <fieldset className="flex items-center gap-4 pb-2">
          <legend className="sr-only">Permissão</legend>
          <label className="flex items-center gap-2"><input type="radio" checked={!canWrite} onChange={() => setCanWrite(false)} /> Só consultar</label>
          <label className="flex items-center gap-2"><input type="radio" checked={canWrite} onChange={() => setCanWrite(true)} /> Consultar e alterar</label>
        </fieldset>
        <button disabled={saving} className="inline-flex h-10 items-center gap-2 rounded bg-[#2693d2] px-4 text-white disabled:opacity-50"><KeyRound size={16} aria-hidden="true" /> {saving ? 'Gerando…' : 'Gerar chave'}</button>
      </form>
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      {created && <div role="status" className="mt-4 rounded border border-amber-300 bg-amber-50 p-4">
        <p className="font-semibold text-amber-900">Copie a chave agora: ela não aparece de novo.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2"><code className="select-all break-all rounded bg-white px-2 py-1">{created.key}</code><CopyButton text={created.key} label="Copiar chave" /></div>
        <p className="mt-2 text-xs text-amber-900">Guarde-a só na ferramenta que vai usar. Quem tiver a chave acessa os dados do escritório{created.canWrite ? ' e pode criar tarefas e dar baixas' : ''}. Se vazar, revogue abaixo.</p>
        <button type="button" onClick={() => setCreated(null)} className="mt-2 text-xs text-[#16829b] underline">Já copiei, fechar</button>
      </div>}
    </section>

    <section className="mt-6">
      <h2 className="font-semibold">Chaves</h2>
      <div className="mt-3 overflow-x-auto rounded border border-[#dfe5e8]">
        <table className="w-full min-w-[720px] text-left">
          <thead className="bg-[#f3f3f3]"><tr><th className="px-3 py-2">Nome</th><th className="px-3 py-2">Início</th><th className="px-3 py-2">Permissão</th><th className="px-3 py-2">Criada por</th><th className="px-3 py-2">Último uso</th><th className="px-3 py-2"><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {keys.map((key) => <tr key={key.id} className={`border-t ${key.revokedAt ? 'text-[#9aa5ad]' : ''}`}>
              <td className="px-3 py-2">{key.name}</td>
              <td className="px-3 py-2"><code>{key.prefix}…</code></td>
              <td className="px-3 py-2">{key.canWrite ? 'Consultar e alterar' : 'Só consultar'}</td>
              <td className="px-3 py-2">{key.owner?.name || '—'}</td>
              <td className="px-3 py-2">{key.revokedAt ? `Revogada em ${dateTime(key.revokedAt)}` : dateTime(key.lastUsedAt)}</td>
              <td className="px-3 py-2 text-right">{!key.revokedAt && <button type="button" onClick={() => revoke(key)} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"><Trash2 size={13} aria-hidden="true" /> Revogar</button>}</td>
            </tr>)}
            {!keys.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#78838a]">Nenhuma chave criada.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    <section className="mt-6">
      <h2 className="font-semibold">O que a IA pode fazer</h2>
      <ul className="mt-2 grid gap-1 md:grid-cols-2">
        {FERRAMENTAS.map(([nome, desc, escreve]) => <li key={nome} className="rounded border border-[#eef1f3] px-3 py-2"><code className="text-[#16829b]">{nome}</code>{escreve && <span className="ml-2 rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">altera</span>}<span className="block text-xs text-[#68737a]">{desc}</span></li>)}
      </ul>
      <p className="mt-2 text-xs text-[#78838a]">Nenhuma ferramenta devolve senhas, acessos gov.br ou certificados.</p>
    </section>
  </div>;
}
