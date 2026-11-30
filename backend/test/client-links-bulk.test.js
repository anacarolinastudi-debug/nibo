const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const prismaPath = require.resolve('../src/lib/prisma');
let upserts, existing, client;
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {
  client: { findFirst: async ({ where }) => (client.id === where.id && client.accountingFirmId === where.accountingFirmId && client.active === where.active ? client : null) },
  obligation: { count: async ({ where }) => where.id.in.filter((id) => ['o1', 'o2'].includes(id) && where.accountingFirmId === 'firm' && where.status === 'ATIVO').length },
  clientObligation: { findMany: async () => existing, upsert: (args) => { upserts.push(args); return args; } },
  $transaction: async (operations) => operations,
} };
const { linkClientObligations } = require('../src/controllers/obligations.controller');

beforeEach(() => {
  upserts = [];
  existing = [];
  client = { id: 'c1', accountingFirmId: 'firm', active: true };
});

const valid = { clientId: 'c1', obligationIds: ['o1', 'o2', 'o1'], startsAt: '2026-11-23T15:00:00.000Z' };
async function call(body, firm = 'firm') {
  const result = { status: 200 };
  const res = { status(v) { result.status = v; return this; }, json(v) { result.body = v; return this; } };
  await linkClientObligations({ body, user: { id: 'u', accountingFirmId: firm } }, res);
  return result;
}

test('vincula várias obrigações com data de início, sem repetir', async () => {
  const result = await call(valid);
  assert.equal(result.status, 201);
  assert.equal(result.body.linked, 2);
  assert.deepEqual(upserts[0].create, { clientId: 'c1', obligationId: 'o1', responsibleId: 'u', startsAt: new Date(valid.startsAt) });
});

test('não altera vínculo que já está ativo e reativa o encerrado', async () => {
  existing = [{ obligationId: 'o1' }];
  assert.equal((await call(valid)).body.linked, 1);
  assert.equal(upserts[0].update.active, true);
  assert.equal(upserts[0].update.endsAt, null);
});

test('exige data de início e ao menos uma obrigação', async () => {
  await assert.rejects(call({ ...valid, startsAt: undefined }), { name: 'ZodError' });
  await assert.rejects(call({ ...valid, obligationIds: [] }), { name: 'ZodError' });
});

test('recusa cliente de outro escritório, arquivado ou obrigação desconhecida', async () => {
  assert.equal((await call(valid, 'outro')).status, 404);
  assert.equal((await call({ ...valid, obligationIds: ['o1', 'x'] })).status, 404);
  client.active = false;
  assert.equal((await call(valid)).status, 404);
  assert.equal(upserts.length, 0);
});
