require('express-async-errors');
process.env.JWT_SECRET ||= 'segredo-de-teste-precificacao';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const jwt = require('jsonwebtoken');
const errorHandler = require('../src/middleware/errorHandler');
const { createStaffRouter, createClientRouter, createMinuteLimiter } = require('../src/routes/pricing.routes');

const { fakeDb, CLIENT_A } = require('./pricing-fake-db.cjs');
const token = (firm, role = 'ADMIN') => jwt.sign({ sub: 'u1', role, accountingFirmId: firm }, process.env.JWT_SECRET);
async function serve(run, limiter) {
  const db = fakeDb(); const app = express();
  app.use(express.json());
  app.use('/api/pricing', createStaffRouter({ db }));
  app.use('/api/public/pricing', createClientRouter({ db, limiter }));
  app.use(errorHandler);
  const server = http.createServer(app); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const log = console.error; console.error = () => {};
  const call = async (method, path, body, auth) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body && JSON.stringify(body) });
    const text = await response.text(); return { status: response.status, body: text ? JSON.parse(text) : null };
  };
  try { await run(call, db); } finally { console.error = log; await new Promise(resolve => server.close(resolve)); }
}
const company = { name: 'Loja Teste', clientId: CLIENT_A, config: { regime: 'presumido', activityId: 'commerce', icms: 18 } };
const blank = { name: '', cost: '', credit: '', variable: '', card: '', commission: '', margin: '', currentPrice: '', quantity: '' };
const data = { monthlyRevenue: '20000', fixedExpenses: '', products: [{ ...blank, name: 'Camiseta', cost: '50.5' }] };

test('office registers, client fills through the link and data persists', () => serve(async (call, db) => {
  const created = await call('POST', '/pricing/companies', company, token('firm-a'));
  assert.equal(created.status, 201); assert.match(created.body.token, /^[a-f0-9]{48}$/); assert.equal(created.body.accountingFirmId, undefined);
  const link = `/public/pricing/${created.body.token}`;
  const opened = await call('GET', link);
  assert.deepEqual(Object.keys(opened.body).sort(), ['config', 'data', 'name', 'savedAt', 'version']);
  assert.deepEqual(opened.body.config, company.config); assert.equal(opened.body.data, null);
  const saved = await call('PUT', link, { version: 0, data });
  assert.equal(saved.status, 200); assert.equal(saved.body.version, 1); assert.ok(saved.body.savedAt);
  assert.deepEqual((await call('GET', link)).body.data, data);
  const itemized = { ...data, fixedExpenses: '1500', expenses: [{ key: 'rent', name: 'Aluguel', value: '1200' }, { key: 'other', name: 'Marketing', value: '300' }] };
  assert.equal((await call('PUT', link, { version: 1, data: itemized })).status, 200);
  assert.deepEqual((await call('GET', link)).body.data.expenses, itemized.expenses);
  assert.equal((await call('PUT', link, { version: 2, data: { ...data, expenses: [{ key: 'x', name: '', value: '1' }] } })).status, 400);
  // Outra aba com versão antiga não apaga o que foi salvo.
  assert.equal((await call('PUT', link, { version: 0, data: { ...data, monthlyRevenue: '1' } })).status, 409);
  assert.equal(db.rows[0].data.monthlyRevenue, '20000');
  // O escritório muda o tributário sem mexer nos dados do cliente.
  const edited = await call('PUT', `/pricing/companies/${created.body.id}`, { ...company, config: { regime: 'mei', activityId: 'commerce', meiDas: 88.05, icms: 18 } }, token('firm-a'));
  assert.deepEqual(edited.body.config, { regime: 'mei', activityId: 'commerce', meiDas: 88.05 });
  assert.equal(edited.body.productCount, 1); assert.equal(db.rows[0].data.monthlyRevenue, '20000');
}));

test('client cannot change tax settings and malformed data is rejected', () => serve(async (call, db) => {
  const { body } = await call('POST', '/pricing/companies', company, token('firm-a'));
  const link = `/public/pricing/${body.token}`;
  for (const bad of [{ version: 0, data, config: { regime: 'mei' } }, { version: 0, data: { ...data, regime: 'mei' } }, { version: 0, data: { ...data, products: [] } }, { version: 0, data: { ...data, monthlyRevenue: '<b>' } }, { data }]) {
    assert.equal((await call('PUT', link, bad)).status, 400);
  }
  assert.deepEqual(db.rows[0].config, company.config); assert.equal(db.rows[0].version, 0);
}));

test('disabled, replaced and unknown links stop working', () => serve(async call => {
  const auth = token('firm-a'); const { body } = await call('POST', '/pricing/companies', company, auth);
  await call('PATCH', `/pricing/companies/${body.id}/active`, { active: false }, auth);
  assert.equal((await call('GET', `/public/pricing/${body.token}`)).status, 404);
  assert.equal((await call('PUT', `/public/pricing/${body.token}`, { version: 0, data })).status, 404);
  await call('PATCH', `/pricing/companies/${body.id}/active`, { active: true }, auth);
  const renewed = await call('POST', `/pricing/companies/${body.id}/new-link`, {}, auth);
  assert.notEqual(renewed.body.token, body.token);
  assert.equal((await call('GET', `/public/pricing/${body.token}`)).status, 404);
  assert.equal((await call('GET', `/public/pricing/${renewed.body.token}`)).status, 200);
  assert.equal((await call('GET', '/public/pricing/abc')).status, 404);
}));

test('office routes need staff login and never cross offices', () => serve(async (call, db) => {
  const { body } = await call('POST', '/pricing/companies', company, token('firm-a'));
  assert.equal((await call('GET', '/pricing/companies')).status, 401);
  assert.equal((await call('GET', '/pricing/companies', null, token('firm-a', 'CLIENT'))).status, 403);
  const other = token('firm-b');
  assert.deepEqual((await call('GET', '/pricing/companies', null, other)).body, []);
  assert.equal((await call('POST', '/pricing/companies', company, other)).status, 404); // cliente de outro escritório
  assert.equal((await call('PUT', `/pricing/companies/${body.id}`, { ...company, clientId: null }, other)).status, 404);
  assert.equal((await call('POST', `/pricing/companies/${body.id}/new-link`, {}, other)).status, 404);
  assert.equal((await call('DELETE', `/pricing/companies/${body.id}`, null, other)).status, 404);
  assert.equal(db.rows.length, 1);
  assert.equal((await call('DELETE', `/pricing/companies/${body.id}`, null, token('firm-a'))).status, 204);
  assert.deepEqual((await call('POST', '/pricing/companies', { ...company, config: { regime: 'simples', activityId: 'industry', simplesRate: 6.728 } }, token('firm-a'))).body.config, { regime: 'simples', activityId: 'industry', simplesRate: 6.728 });
  for (const config of [{ regime: 'simples', activityId: 'commerce' }, { regime: 'presumido', activityId: 'commerce', icms: 100 }, { regime: 'real', activityId: 'commerce' }, { regime: 'simples', activityId: 'commerce', simplesRate: 0 }, { regime: 'hibrido', activityId: 'commerce', simplesRate: 34 }]) {
    assert.equal((await call('POST', '/pricing/companies', { ...company, config }, token('firm-a'))).status, 400);
  }
}));

test('link attempts are rate limited per minute', () => {
  let now = 0; const take = createMinuteLimiter({ max: 2, now: () => now });
  assert.ok(take('a') && take('a')); assert.equal(take('a'), false); assert.ok(take('b'));
  now += 60000; assert.ok(take('a'));
});
