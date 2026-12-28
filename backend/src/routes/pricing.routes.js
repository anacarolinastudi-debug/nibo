const crypto = require('crypto');
const express = require('express');
const { z } = require('zod');
const { requireAuth, requireRole } = require('../middleware/auth');

const amount = z.number().finite().min(0).max(100000000);
// Dados tributários: só o escritório altera. Guarda apenas o que o regime usa.
const configSchema = z.discriminatedUnion('regime', [
  z.object({ regime: z.literal('simples'), activityId: z.enum(['commerce', 'industry']), simplesRate: z.number().finite().positive().max(33) }),
  z.object({ regime: z.literal('hibrido'), activityId: z.enum(['commerce', 'industry']), simplesRate: z.number().finite().positive().max(33) }),
  z.object({ regime: z.literal('mei'), activityId: z.enum(['commerce', 'industry']), meiDas: amount.min(0.01).max(10000) }),
  z.object({ regime: z.literal('presumido'), activityId: z.enum(['commerce', 'industry']), icms: z.number().finite().min(0).max(99.99) }),
]);
const companySchema = z.object({ name: z.string().trim().min(2).max(120), clientId: z.string().uuid().nullable().default(null), config: configSchema });

// Dados do cliente: guardados como foram digitados, para salvar também o que ainda está incompleto.
const typed = z.string().max(20).regex(/^[-+\deE.]*$/);
const dataSchema = z.object({
  monthlyRevenue: typed, fixedExpenses: typed,
  // Itens que formam o total de fixedExpenses (opcional: dados salvos antes da lista só têm o total).
  expenses: z.array(z.object({ key: z.enum(['rent', 'staff', 'owner', 'energy', 'water', 'internet', 'accounting', 'software', 'other']), name: z.string().max(80), value: typed }).strict()).max(40).optional(),
  products: z.array(z.object({
    name: z.string().max(80), cost: typed, credit: typed, variable: typed, card: typed,
    commission: typed, margin: typed, currentPrice: typed, quantity: typed,
  }).strict()).min(1).max(50),
}).strict();
const saveSchema = z.object({ version: z.number().int().min(0), data: dataSchema }).strict();

const newToken = () => crypto.randomBytes(24).toString('hex');
const fail = (message, status) => Object.assign(new Error(message), { status });
const getDb = db => db || require('../lib/prisma');

function forStaff(row) {
  const { data, accountingFirmId, ...rest } = row;
  return { ...rest, productCount: data?.products?.length || 0 };
}

function createStaffRouter({ db } = {}) {
  const router = express.Router();
  router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  router.use(requireAuth, requireRole('ADMIN', 'ACCOUNTANT'));
  const table = () => getDb(db).pricingCompany;
  const scope = req => ({ id: req.params.id, accountingFirmId: req.user.accountingFirmId });

  async function checkClient(req, clientId) {
    if (!clientId) return;
    const client = await getDb(db).client.findFirst({ where: { id: clientId, accountingFirmId: req.user.accountingFirmId }, select: { id: true } });
    if (!client) throw fail('Cliente não encontrado.', 404);
  }
  async function change(req, res, data) {
    const { count } = await table().updateMany({ where: scope(req), data });
    if (!count) throw fail('Empresa não encontrada.', 404);
    res.json(forStaff(await table().findFirst({ where: scope(req) })));
  }

  router.get('/companies', async (req, res) => {
    const rows = await table().findMany({ where: { accountingFirmId: req.user.accountingFirmId }, orderBy: { name: 'asc' } });
    res.json(rows.map(forStaff));
  });
  router.post('/companies', async (req, res) => {
    const input = companySchema.parse(req.body);
    await checkClient(req, input.clientId);
    const row = await table().create({ data: { ...input, accountingFirmId: req.user.accountingFirmId, token: newToken() } });
    res.status(201).json(forStaff(row));
  });
  router.put('/companies/:id', async (req, res) => {
    const input = companySchema.parse(req.body);
    await checkClient(req, input.clientId);
    await change(req, res, { ...input, configUpdatedAt: new Date() });
  });
  router.patch('/companies/:id/active', async (req, res) => {
    const { active } = z.object({ active: z.boolean() }).parse(req.body);
    await change(req, res, { active });
  });
  // Link novo: o anterior para de funcionar na hora; os dados salvos continuam.
  router.post('/companies/:id/new-link', async (req, res) => change(req, res, { token: newToken() }));
  router.delete('/companies/:id', async (req, res) => {
    const { count } = await table().deleteMany({ where: scope(req) });
    if (!count) throw fail('Empresa não encontrada.', 404);
    res.status(204).end();
  });
  return router;
}

// Limite por minuto e por visitante, em memória (uma instância no Render).
function createMinuteLimiter({ max = 120, now = () => Date.now() } = {}) {
  let minute = 0, hits = new Map();
  return ip => {
    const current = Math.floor(now() / 60000);
    if (current !== minute) { minute = current; hits = new Map(); }
    const count = (hits.get(ip) || 0) + 1;
    hits.set(ip, count);
    return count <= max;
  };
}

const forClient = row => ({ name: row.name, config: row.config, data: row.data, version: row.version, savedAt: row.clientSavedAt });

function createClientRouter({ db, limiter = createMinuteLimiter() } = {}) {
  const router = express.Router();
  const table = () => getDb(db).pricingCompany;
  router.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    if (!limiter(req.ip || 'desconhecido')) return res.status(429).json({ error: 'Muitas tentativas seguidas. Aguarde um minuto.' });
    next();
  });
  async function find(token) {
    const row = /^[a-f0-9]{48}$/.test(token) ? await table().findUnique({ where: { token } }) : null;
    if (!row || !row.active) throw fail('Este link não está mais ativo. Peça um novo ao seu escritório de contabilidade.', 404);
    return row;
  }
  router.get('/:token', async (req, res) => res.json(forClient(await find(req.params.token))));
  router.put('/:token', async (req, res) => {
    const { version, data } = saveSchema.parse(req.body);
    const row = await find(req.params.token);
    // Só grava por cima da versão que a pessoa abriu: evita apagar o que foi salvo em outro aparelho.
    const { count } = await table().updateMany({ where: { id: row.id, token: row.token, active: true, version }, data: { data, version: { increment: 1 }, clientSavedAt: new Date() } });
    if (!count) throw fail('Os dados foram alterados em outro aparelho ou aba. Recarregue a página para ver a versão mais recente.', 409);
    const saved = await find(req.params.token);
    res.json({ config: saved.config, version: version + 1, savedAt: saved.clientSavedAt });
  });
  return router;
}

module.exports = { createStaffRouter, createClientRouter, createMinuteLimiter, configSchema };
