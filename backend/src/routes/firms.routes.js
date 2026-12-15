// Cadastro de outras empresas (escritórios separados) e dos itens do menu que cada
// uma pode usar. Só para administradores da empresa dona do sistema (canManageFirms).
const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { MODULES, normalizeModules, clearAccessCache, accessFor } = require('../lib/modules');
const { seedCatalogForFirm } = require('../services/obligationCatalog.service');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const access = await accessFor(req.user.sub || req.user.id);
    if (!access?.canManageFirms) return res.status(403).json({ error: 'Só a empresa dona do sistema cadastra outras empresas.' });
    return next();
  } catch (error) { return next(error); }
});

const modulesSchema = z.array(z.string()).max(50);
const createSchema = z.object({
  firmName: z.string().trim().min(2, 'Informe o nome da empresa.'),
  firmCnpj: z.string().transform((v) => v.replace(/\D/g, '')).refine((v) => v.length === 14 || v.length === 11, 'CNPJ (ou CPF) inválido.'),
  adminName: z.string().trim().min(2, 'Informe o nome do responsável.'),
  adminEmail: z.string().trim().toLowerCase().email('E-mail do responsável inválido.'),
  adminPassword: z.string().min(8, 'A senha temporária precisa ter ao menos 8 caracteres.'),
  modules: modulesSchema,
});

const serialize = (firm) => ({
  id: firm.id,
  name: firm.name,
  cnpj: firm.cnpj,
  email: firm.email,
  createdAt: firm.createdAt,
  canManageFirms: firm.canManageFirms,
  modules: Array.isArray(firm.modules) ? normalizeModules(firm.modules) : null,
  users: firm._count?.users ?? undefined,
});

router.get('/modules', (req, res) => res.json(MODULES));

router.get('/', async (req, res) => {
  const firms = await prisma.accountingFirm.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, cnpj: true, email: true, createdAt: true, canManageFirms: true, modules: true, _count: { select: { users: true } } },
  });
  res.json(firms.map(serialize));
});

router.post('/', async (req, res) => {
  const data = createSchema.parse(req.body);
  if (await prisma.accountingFirm.findUnique({ where: { cnpj: data.firmCnpj } })) return res.status(409).json({ error: 'Já existe uma empresa com esse CNPJ.' });
  if (await prisma.user.findUnique({ where: { email: data.adminEmail } })) return res.status(409).json({ error: 'Esse e-mail já é usado por outro usuário.' });
  const passwordHash = await bcrypt.hash(data.adminPassword, 10);
  const firm = await prisma.accountingFirm.create({
    data: {
      name: data.firmName,
      cnpj: data.firmCnpj,
      email: data.adminEmail,
      modules: normalizeModules(data.modules),
      users: { create: { name: data.adminName, email: data.adminEmail, passwordHash, role: 'ADMIN' } },
    },
    select: { id: true, name: true, cnpj: true, email: true, createdAt: true, canManageFirms: true, modules: true, _count: { select: { users: true } } },
  });
  await seedCatalogForFirm(firm.id);
  await prisma.auditLog.create({ data: { accountingFirmId: req.user.accountingFirmId, userId: req.user.sub || req.user.id, action: `Empresa cadastrada: ${firm.name}`, entity: 'AccountingFirm', entityId: firm.id } }).catch(() => {});
  res.status(201).json(serialize(firm));
});

router.put('/:id/modules', async (req, res) => {
  const modules = normalizeModules(modulesSchema.parse(req.body.modules));
  const firm = await prisma.accountingFirm.findUnique({ where: { id: req.params.id } });
  if (!firm) return res.status(404).json({ error: 'Empresa não encontrada.' });
  if (firm.canManageFirms) return res.status(400).json({ error: 'A empresa dona do sistema sempre tem todos os acessos.' });
  const updated = await prisma.accountingFirm.update({
    where: { id: firm.id },
    data: { modules },
    select: { id: true, name: true, cnpj: true, email: true, createdAt: true, canManageFirms: true, modules: true, _count: { select: { users: true } } },
  });
  clearAccessCache();
  await prisma.auditLog.create({ data: { accountingFirmId: req.user.accountingFirmId, userId: req.user.sub || req.user.id, action: `Acessos alterados: ${firm.name}`, entity: 'AccountingFirm', entityId: firm.id } }).catch(() => {});
  res.json(serialize(updated));
});

module.exports = router;
