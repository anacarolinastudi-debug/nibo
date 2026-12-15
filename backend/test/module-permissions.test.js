const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'teste-permissoes';

// Banco falso: empresa dona (young), outra empresa (outra) e pessoas com acessos diferentes.
const db = {
  firms: [
    { id: 'young', name: 'Young', cnpj: '52107544000150', email: 'y@y.test', createdAt: new Date(), canManageFirms: true, modules: null },
    { id: 'outra', name: 'Outra', cnpj: '11111111000111', email: 'o@o.test', createdAt: new Date(), canManageFirms: false, modules: ['obrigacoes', 'clientes'] },
  ],
  users: [
    { id: 'dono', role: 'ADMIN', active: true, modules: null, accountingFirmId: 'young', email: 'dono@y.test' },
    { id: 'colab', role: 'ACCOUNTANT', active: true, modules: ['obrigacoes', 'financeiro'], accountingFirmId: 'young', email: 'c@y.test' },
    { id: 'adminOutra', role: 'ADMIN', active: true, modules: null, accountingFirmId: 'outra', email: 'a@o.test' },
  ],
  audit: [],
};
const firmOf = (u) => db.firms.find((f) => f.id === u.accountingFirmId);
const pick = (f) => ({ ...f, _count: { users: db.users.filter((u) => u.accountingFirmId === f.id).length } });

const prismaPath = require.resolve('../src/lib/prisma');
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {
  user: {
    findUnique: async ({ where }) => {
      const u = db.users.find((x) => x.id === where.id || x.email === where.email);
      return u ? { ...u, accountingFirm: firmOf(u) } : null;
    },
    create: async ({ data }) => { db.users.push({ id: `u${db.users.length}`, ...data }); return data; },
  },
  accountingFirm: {
    findMany: async () => db.firms.map(pick),
    findUnique: async ({ where }) => db.firms.find((f) => f.id === where.id || f.cnpj === where.cnpj) || null,
    create: async ({ data }) => {
      const firm = { id: `f${db.firms.length}`, createdAt: new Date(), canManageFirms: false, name: data.name, cnpj: data.cnpj, email: data.email, modules: data.modules };
      db.firms.push(firm);
      db.users.push({ id: `admin-${firm.id}`, role: 'ADMIN', active: true, modules: null, accountingFirmId: firm.id, ...data.users.create });
      return pick(firm);
    },
    update: async ({ where, data }) => pick(Object.assign(db.firms.find((f) => f.id === where.id), data)),
  },
  auditLog: { create: async ({ data }) => { db.audit.push(data); } },
} };
const catalogPath = require.resolve('../src/services/obligationCatalog.service');
require.cache[catalogPath] = { id: catalogPath, filename: catalogPath, loaded: true, exports: { seedCatalogForFirm: async () => {} } };

const { generateToken } = require('../src/utils/jwt');
const { withModule, clearAccessCache, effectiveModules } = require('../src/lib/modules');
const tokenFor = (u) => generateToken({ sub: u.id, role: u.role, accountingFirmId: u.accountingFirmId, clientId: null });
const [dono, colab, adminOutra] = db.users;

let base; let srv;
test.before(async () => {
  require('express-async-errors');
  const app = express();
  app.use(express.json());
  app.use('/api/financial', withModule('financeiro'), (req, res) => res.json({ ok: true }));
  app.use('/api/forms', withModule('formularios'), (req, res) => res.json({ ok: true }));
  app.use('/api/firms', require('../src/routes/firms.routes'));
  app.use(require('../src/middleware/errorHandler'));
  await new Promise((resolve) => { srv = app.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${srv.address().port}`; resolve(); }); });
});
test.after(() => srv?.close());

const get = (path, user) => fetch(base + path, { headers: user ? { Authorization: `Bearer ${tokenFor(user)}` } : {} });
const send = (method, path, user, body) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenFor(user)}` }, body: JSON.stringify(body) });

test('acesso = itens da empresa ∩ itens da pessoa; admin sempre tem Configurações', () => {
  assert.deepEqual(effectiveModules({ modules: ['obrigacoes', 'clientes'] }, { role: 'ACCOUNTANT', modules: ['clientes', 'financeiro'] }), ['clientes']);
  assert.deepEqual(effectiveModules({ modules: ['clientes'] }, { role: 'ADMIN', modules: [] }), ['clientes', 'configuracoes']);
  assert.equal(effectiveModules({ modules: null }, { role: 'ACCOUNTANT', modules: null }).length, 12);
});

test('API de uma área bloqueia quem não tem o item', async () => {
  clearAccessCache();
  assert.equal((await get('/api/financial', colab)).status, 200);
  const r = await get('/api/forms', colab);
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /Formulários/);
  assert.equal((await get('/api/financial', adminOutra)).status, 403);
  assert.equal((await get('/api/financial')).status, 200, 'sem token segue para o próprio router responder');
});

test('só o admin da empresa dona cadastra empresas e escolhe os acessos', async () => {
  clearAccessCache();
  assert.equal((await get('/api/firms', colab)).status, 403);
  assert.equal((await get('/api/firms', adminOutra)).status, 403);
  const lista = await (await get('/api/firms', dono)).json();
  assert.equal(lista.length, 2);

  const criada = await send('POST', '/api/firms', dono, { firmName: 'Escritório Novo', firmCnpj: '22.222.222/0001-22', adminName: 'Fulana', adminEmail: 'Fulana@Novo.test', adminPassword: 'senha-temp-1', modules: ['financeiro', 'inexistente', 'clientes'] });
  assert.equal(criada.status, 201);
  const firm = await criada.json();
  assert.deepEqual(firm.modules, ['financeiro', 'clientes']);
  assert.ok(db.users.some((u) => u.email === 'fulana@novo.test' && u.role === 'ADMIN'));

  assert.equal((await send('POST', '/api/firms', dono, { firmName: 'Repetida', firmCnpj: '22222222000122', adminName: 'X Y', adminEmail: 'x@y.test', adminPassword: 'senha-temp-1', modules: [] })).status, 409);

  const alterada = await (await send('PUT', `/api/firms/${firm.id}/modules`, dono, { modules: ['estudos'] })).json();
  assert.deepEqual(alterada.modules, ['estudos']);
  assert.equal((await send('PUT', '/api/firms/young/modules', dono, { modules: [] })).status, 400, 'a dona não se tranca fora');
  assert.equal(db.audit.length, 2);
});
