const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const prismaPath = require.resolve('../src/lib/prisma');
let record, writes, demandWhere, processWhere;
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {
  client: {
    findFirst: async ({ where }) => (where.id === record.id && where.accountingFirmId === record.accountingFirmId ? { ...record } : null),
    update: async ({ data }) => { writes.push(data); Object.assign(record, data); return { ...record }; },
  },
  demand: { findMany: async ({ where }) => { demandWhere = where; return []; } },
  taskProcess: { findMany: async ({ where }) => { processWhere = where; return []; } },
} };
const clients = require('../src/controllers/clients.controller');
const demands = require('../src/controllers/demands.controller');

const user = { id: 'u', role: 'ADMIN', accountingFirmId: 'firm' };
beforeEach(() => {
  writes = [];
  record = { id: 'c1', accountingFirmId: 'firm', name: 'Cliente', personType: 'JURIDICA', cnpj: '12.345.678/0001-90', taxRegime: 'SIMPLES_NACIONAL', active: true, exitDate: null };
});

async function call(fn, body, extra = {}) {
  const result = { status: 200 };
  const res = { status(v) { result.status = v; return this; }, json(v) { result.body = v; return this; }, send() { return this; } };
  await fn({ body, query: {}, params: { id: 'c1' }, user, ...extra }, res);
  return result;
}

test('arquivar exige data de saída válida e não futura', async () => {
  for (const body of [undefined, {}, { exitDate: '' }, { exitDate: '2026-02-30' }, { exitDate: '23/11/2026' }, { exitDate: '2999-01-01' }]) {
    assert.equal((await call(clients.remove, body)).status, 400);
  }
  assert.equal(writes.length, 0);
});

test('arquivar grava a data de saída', async () => {
  assert.equal((await call(clients.remove, { exitDate: '2025-10-31' })).status, 204);
  assert.equal(record.active, false);
  assert.equal(record.exitDate.toISOString(), '2025-10-31T12:00:00.000Z');
});

test('cliente de outro escritório não pode ser arquivado', async () => {
  assert.equal((await call(clients.remove, { exitDate: '2025-10-31' }, { user: { ...user, accountingFirmId: 'outro' } })).status, 404);
});

test('a edição não permite arquivar sem data', async () => {
  assert.equal((await call(clients.update, { active: false })).status, 400);
  assert.equal(writes.length, 0);
});

test('editar cliente arquivado preserva a saída; reativar limpa', async () => {
  Object.assign(record, { active: false, exitDate: new Date('2025-10-31T12:00:00Z') });
  await call(clients.update, { name: 'Novo nome', active: false });
  assert.ok(record.exitDate);
  await call(clients.update, { active: true });
  assert.equal(record.active, true);
  assert.equal(record.exitDate, null);
});

test('listas escondem tarefas em aberto e processos de clientes arquivados', async () => {
  await call(demands.list);
  assert.deepEqual(demandWhere.OR, [{ client: { active: true } }, { status: 'DONE' }]);
  await call(demands.list, undefined, { query: { archived: 'all' } });
  assert.equal(demandWhere.OR, undefined);
  assert.deepEqual(demandWhere.client, { accountingFirmId: 'firm' });
  await call(demands.listProcesses);
  assert.deepEqual(processWhere.client, { active: true });
});
