const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');

const hash = (k) => crypto.createHash('sha256').update(k).digest('hex');
const LEITURA = 'yk_leitura_teste_123';
const ESCRITA = 'yk_escrita_teste_456';
const state = { demands: [], statuses: [], audit: [] };

const clients = [
  { id: 'c1', accountingFirmId: 'firm', name: 'MACIEL COMERCIO LTDA', code: '10', cnpj: '09.180.915/0001-09', active: true, personType: 'JURIDICA', taxRegime: 'SIMPLES_NACIONAL', state: 'MT' },
  { id: 'c2', accountingFirmId: 'firm', name: 'MACIEL SERVICOS LTDA', code: '11', cnpj: '11.111.111/0001-11', active: true, personType: 'JURIDICA', taxRegime: 'MEI', state: 'SP' },
  { id: 'cx', accountingFirmId: 'outro', name: 'DE OUTRO ESCRITORIO', code: '99', cnpj: '99', active: true },
];
const das = { id: 'o1', name: 'DAS - Simples Nacional', nickname: 'DAS', department: 'Departamento Fiscal', frequency: 'MONTHLY', dueDay: 20, dueDateRule: 'ANTECIPA', status: 'ATIVO', dueControl: true };
const links = [{ id: 'l1', clientId: 'c1', active: true, startsAt: null, endsAt: null, obligation: das, client: clients[0], responsible: { name: 'Ana' } }];

const prismaPath = require.resolve('../src/lib/prisma');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {
  apiKey: {
    findUnique: async ({ where }) => {
      const keys = {
        [hash(LEITURA)]: { id: 'k1', accountingFirmId: 'firm', userId: 'u1', canWrite: false },
        [hash(ESCRITA)]: { id: 'k2', accountingFirmId: 'firm', userId: 'u1', canWrite: true },
        [hash('yk_revogada')]: { id: 'k3', accountingFirmId: 'firm', userId: 'u1', canWrite: true, revokedAt: new Date() },
      };
      const row = keys[where.keyHash];
      return row ? { ...row, user: { id: 'u1', active: true, role: 'ADMIN', accountingFirmId: 'firm' } } : null;
    },
    update: async () => ({}),
  },
  client: {
    findMany: async ({ where }) => clients.filter((c) => c.accountingFirmId === where.accountingFirmId && (where.active === undefined || c.active === where.active)),
    findFirst: async ({ where }) => ({ ...clients.find((c) => c.id === where.id && c.accountingFirmId === where.accountingFirmId), contacts: [], obligationLinks: links.filter((l) => l.clientId === where.id) }),
  },
  clientObligation: {
    findMany: async ({ where }) => links.filter((l) => !where.clientId || l.clientId === where.clientId).map((l) => ({ ...l, statusRecords: state.statuses.filter((s) => s.linkId === l.id && (!where.year || true)) })),
  },
  clientObligationStatus: { upsert: async ({ create, update, where }) => { state.statuses = state.statuses.filter((s) => !(s.linkId === where.linkId_year_month.linkId && s.year === create.year && s.month === create.month)); state.statuses.push({ ...create, ...update }); } },
  demand: {
    create: async ({ data }) => { const row = { id: `d${state.demands.length + 1}`, ...data }; state.demands.push(row); return row; },
    findMany: async () => state.demands.map((d) => ({ ...d, status: d.status || 'PENDING', client: clients[0], assignedTo: null })),
    findFirst: async ({ where }) => state.demands.find((d) => d.id === where.id) || null,
    update: async ({ where, data }) => Object.assign(state.demands.find((d) => d.id === where.id), data),
  },
  user: { findFirst: async () => null },
  auditLog: { create: async ({ data }) => { state.audit.push(data); } },
} };

const { router } = require('../src/mcp/server');
const { _private } = require('../src/mcp/tools');

let base;
let srv;
test.before(async () => {
  const app = express();
  app.use('/mcp', router);
  await new Promise((resolve, reject) => { srv = app.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${srv.address().port}/mcp`; resolve(); }); srv.on('error', reject); });
});
test.after(() => srv?.close());

let seq = 0;
async function rpc(key, method, params) {
  const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: ++seq, method, params }) });
  return { status: res.status, body: res.status === 202 ? null : await res.json() };
}
const call = async (key, name, args) => (await rpc(key, 'tools/call', { name, arguments: args })).body.result;
const dados = (r) => JSON.parse(r.content[0].text);

test('sem chave, com chave inválida ou revogada: 401', async () => {
  assert.equal((await rpc(null, 'tools/list')).status, 401);
  assert.equal((await rpc('yk_errada', 'tools/list')).status, 401);
  assert.equal((await rpc('yk_revogada', 'tools/list')).status, 401);
});

test('handshake MCP: initialize, notificação e lista de ferramentas', async () => {
  const init = await rpc(LEITURA, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'teste', version: '1' } });
  assert.equal(init.body.result.protocolVersion, '2025-03-26');
  assert.equal(init.body.result.serverInfo.name, 'young-contabil');
  assert.ok(init.body.result.capabilities.tools);
  const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LEITURA}` }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  assert.equal(res.status, 202);
  const lista = (await rpc(LEITURA, 'tools/list')).body.result.tools;
  assert.ok(lista.some((t) => t.name === 'obrigacoes_do_mes' && t.annotations.readOnlyHint));
  assert.match(lista.find((t) => t.name === 'criar_tarefa').description, /só de consulta/);
  assert.equal((await rpc(LEITURA, 'metodo/inexistente')).body.error.code, -32601);
  assert.equal((await fetch(base)).status, 405);
});

test('busca só clientes do próprio escritório e explica nome ambíguo', async () => {
  const r = dados(await call(LEITURA, 'buscar_clientes', { busca: 'maciel' }));
  assert.equal(r.total, 2);
  assert.ok(!JSON.stringify(r).includes('OUTRO ESCRITORIO'));
  const amb = await call(LEITURA, 'detalhes_cliente', { cliente: 'maciel' });
  assert.equal(amb.isError, true);
  assert.match(amb.content[0].text, /Mais de um cliente/);
  assert.equal(dados(await call(LEITURA, 'detalhes_cliente', { cliente: '10' })).nome, 'MACIEL COMERCIO LTDA');
});

test('vencimento segue a regra do calendário (antecipa fim de semana)', () => {
  // 20/12/2026 é domingo → antecipa para sexta 18/12
  assert.equal(_private.vencimentoNoMes(das, 2026, 12).toISOString().slice(0, 10), '2026-12-18');
  assert.equal(_private.vencimentoNoMes({ ...das, dueDateRule: 'POSTERGA' }, 2026, 12).toISOString().slice(0, 10), '2026-12-21');
  assert.equal(_private.vencimentoNoMes({ ...das, frequency: 'YEARLY', ruleMonth: 3 }, 2026, 12), null);
});

test('chave de consulta não altera nada', async () => {
  const r = await call(LEITURA, 'criar_tarefa', { cliente: '10', titulo: 'Teste' });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /só de consulta/);
  assert.equal(state.demands.length, 0);
});

test('chave de alteração cria tarefa, dá baixa e registra quem fez', async () => {
  const criada = dados(await call(ESCRITA, 'criar_tarefa', { cliente: '09.180.915/0001-09', titulo: 'Pedir extratos de novembro', prazo: '2026-12-20', categoria: 'CONTABIL' }));
  assert.equal(criada.criada, true);
  assert.equal(state.demands[0].createdById, 'u1');
  assert.equal(state.demands[0].clientId, 'c1');

  const antes = dados(await call(ESCRITA, 'obrigacoes_do_mes', { mes: '2026-12', situacao: 'pendentes' }));
  assert.equal(antes.total, 1);
  assert.equal(antes.obrigacoes[0].vencimento, '2026-12-18');

  const baixa = dados(await call(ESCRITA, 'dar_baixa_obrigacao', { cliente: '10', obrigacao: 'das', mes: '2026-12', status: 'CONCLUIDA' }));
  assert.equal(baixa.atualizada, true);
  assert.deepEqual(state.statuses[0], { linkId: 'l1', year: 2026, month: 12, taskStatus: 'CONCLUIDA' });
  const depois = dados(await call(ESCRITA, 'obrigacoes_do_mes', { mes: '2026-12', situacao: 'pendentes' }));
  assert.equal(depois.total, 0);
  assert.equal(state.audit.length, 2);
  assert.match(state.audit[1].action, /^MCP: baixa CONCLUIDA 2026-12/);

  const erroMes = await call(ESCRITA, 'obrigacoes_do_mes', { mes: '12/2026' });
  assert.equal(erroMes.isError, true);
});

test('lote JSON-RPC responde cada pedido', async () => {
  const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LEITURA}` }, body: JSON.stringify([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 'b', method: 'tools/list' }]) });
  const body = await res.json();
  assert.deepEqual(body.map((r) => r.id), ['a', 'b']);
});

test('aceita a chave sem "Bearer", com "bearer" minúsculo ou em X-API-Key, e registra recusas', async () => {
  const { recusas } = require('../src/mcp/server');
  const corpo = JSON.stringify({ jsonrpc: '2.0', id: 900, method: 'tools/list' });
  const enviar = (headers) => fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: corpo });
  assert.equal((await enviar({ Authorization: LEITURA })).status, 200);
  assert.equal((await enviar({ Authorization: `bearer ${LEITURA}` })).status, 200);
  assert.equal((await enviar({ 'X-API-Key': LEITURA })).status, 200);
  assert.equal((await enviar({ Authorization: `Token ${LEITURA.slice(3)}` })).status, 401);
  assert.equal((await fetch(base)).status, 405);
  assert.equal((await fetch(`${base}/sse`)).status, 404);
  const [ultima, , antepenultima] = recusas();
  assert.equal(ultima.caminho, '/mcp/sse');
  assert.equal(antepenultima.status, 401);
  assert.match(antepenultima.autorizacao, /^Token outro valor/);
  assert.ok(!JSON.stringify(recusas()).includes(LEITURA.slice(3)), 'não guarda a chave');
});
