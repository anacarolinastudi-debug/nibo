const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const prismaPath = require.resolve('../src/lib/prisma');
let processes, deleted, updated;
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {
  taskProcess: {
    findFirst: async ({ where }) => processes.find((p) => p.id === where.id && p.accountingFirmId === where.accountingFirmId) || null,
    delete: async ({ where }) => { deleted.push(where.id); },
    update: async ({ data }) => { updated = data; return data; },
  },
  client: { findFirst: async ({ where }) => (where.id === 'c1' && where.accountingFirmId === 'firm' ? { id: 'c1' } : null) },
  user: { findFirst: async ({ where }) => (where.id === 'u1' && where.accountingFirmId === 'firm' ? { id: 'u1' } : null) },
} };
const ctrl = require('../src/controllers/demands.controller');
const router = require('../src/routes/demands.routes');

beforeEach(() => {
  processes = [{ id: 'p1', accountingFirmId: 'firm' }];
  deleted = [];
  updated = null;
});
async function call(fn, { id = 'p1', body = {}, firm = 'firm' } = {}) {
  const result = { status: 200 };
  const res = { status(v) { result.status = v; return this; }, json(v) { result.body = v; return this; }, send() { return this; } };
  await fn({ params: { id }, body, user: { id: 'u1', accountingFirmId: firm } }, res);
  return result;
}

test('exclui processo do escritório', async () => {
  assert.equal((await call(ctrl.removeProcess)).status, 204);
  assert.deepEqual(deleted, ['p1']);
});

test('não exclui processo de outro escritório', async () => {
  assert.equal((await call(ctrl.removeProcess, { firm: 'outro' })).status, 404);
  assert.equal(deleted.length, 0);
});

test('editar aceita cliente e responsável do escritório', async () => {
  await call(ctrl.updateProcess, { body: { name: 'Novo nome', clientId: 'c1', responsibleId: 'u1', dueDate: null } });
  assert.equal(updated.name, 'Novo nome');
});

test('editar recusa cliente ou responsável de outro escritório', async () => {
  await assert.rejects(call(ctrl.updateProcess, { body: { clientId: 'cx' } }), /Cliente não encontrado/);
  await assert.rejects(call(ctrl.updateProcess, { body: { responsibleId: 'ux' } }), /Responsável não encontrado/);
  assert.equal(updated, null);
});

test('rota de exclusão exige perfil da equipe', () => {
  const layer = router.stack.find((l) => l.route?.path === '/processes/:id' && l.route.methods.delete);
  assert.ok(layer);
  assert.equal(layer.route.stack.length, 2);
});

test('editar sem prazo apaga o prazo', async () => {
  await call(ctrl.updateProcess, { body: { dueDate: null } });
  assert.equal(updated.dueDate, null);
});
