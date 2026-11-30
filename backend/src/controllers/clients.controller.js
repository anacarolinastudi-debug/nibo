const { z } = require('zod');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { seedCatalogForFirm } = require('../services/obligationCatalog.service');
const secretCrypto = require('../utils/certCrypto');

const optionalText = z.string().optional().nullable();
const clientFields = z.object({
  name: z.string().min(2, 'Nome é obrigatório.'),
  cnpj: z.string().optional().nullable(),
  personType: z.enum(['JURIDICA', 'FISICA']).default('JURIDICA'),
  code: optionalText,
  stateRegistration: optionalText,
  municipalRegistration: optionalText,
  taxRegime: z.enum(['PESSOA_FISICA', 'MEI', 'SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL']),
  email: z.union([z.string().email(), z.literal('')]).optional().nullable(),
  phone: optionalText,
  cep: optionalText,
  street: optionalText,
  number: optionalText,
  complement: optionalText,
  state: optionalText,
  city: optionalText,
  neighborhood: optionalText,
  activity: optionalText,
  cnae: optionalText,
  govbrLogin: optionalText,
  govbrPassword: optionalText,
  allowPublicDocuments: z.boolean().optional(),
  taxReminderEmail: z.boolean().optional(),
  active: z.boolean().optional(),
});
const clientSchema = clientFields.superRefine((data, ctx) => {
  const digits = String(data.cnpj || '').replace(/\D/g, '');
  if (data.personType !== 'FISICA' && digits.length < 11) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['cnpj'], message: 'CNPJ é obrigatório.' });
  }
  if (data.personType === 'FISICA' && data.cnpj && digits.length < 11) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['cnpj'], message: 'CPF inválido.' });
  }
});

const contactSchema = z.object({
  clientId: z.string(),
  name: z.string().min(2, 'Nome do contato é obrigatório.'),
  email: z.union([z.string().email(), z.literal('')]).optional().nullable(),
  whatsapp: optionalText,
  departments: z.array(z.string()).default([]),
  active: z.boolean().optional(),
});

const firmWhere = (req) => ({ accountingFirmId: req.user.accountingFirmId });
const isStaff = (req) => ['ADMIN', 'ACCOUNTANT'].includes(req.user.role);
// Usuário do portal só enxerga o próprio cadastro.
const clientScope = (req) => (isStaff(req) ? firmWhere(req) : { ...firmWhere(req), id: req.user.clientId || '__none__' });

function decryptText(value) {
  if (!value) return '';
  try {
    return secretCrypto.decrypt(value).toString('utf8');
  } catch {
    return '';
  }
}

function serializeClient(client, { includeGovbrAccess = false } = {}) {
  const base = {
    ...client,
    govbrLoginEncrypted: undefined,
    govbrPasswordEncrypted: undefined,
    hasGovbrAccess: Boolean(client.govbrLoginEncrypted || client.govbrPasswordEncrypted),
    govbrAccessUpdatedAt: client.govbrAccessUpdatedAt || null,
  };
  if (includeGovbrAccess) {
    base.govbrLogin = decryptText(client.govbrLoginEncrypted);
    base.govbrPassword = decryptText(client.govbrPasswordEncrypted);
  }
  return base;
}

function prepareClientData(data, { existing } = {}) {
  const { govbrLogin, govbrPassword, ...clientData } = data;
  const prepared = { ...clientData };
  if (Object.prototype.hasOwnProperty.call(clientData, 'cnpj')) {
    const cleanTaxId = String(clientData.cnpj || '').trim();
    prepared.cnpj = cleanTaxId || existing?.cnpj || `PF-${crypto.randomUUID()}`;
  }
  if (Object.prototype.hasOwnProperty.call(clientData, 'email')) {
    prepared.email = clientData.email || null;
  }
  const sensitiveKeysProvided = Object.prototype.hasOwnProperty.call(data, 'govbrLogin') || Object.prototype.hasOwnProperty.call(data, 'govbrPassword');
  if (!sensitiveKeysProvided) return prepared;

  const nextLogin = govbrLogin !== undefined ? String(govbrLogin || '').trim() : decryptText(existing?.govbrLoginEncrypted);
  const nextPassword = govbrPassword !== undefined ? String(govbrPassword || '') : decryptText(existing?.govbrPasswordEncrypted);
  if ((nextLogin || nextPassword) && !secretCrypto.isConfigured()) {
    const error = new Error('Chave de criptografia não configurada no servidor. Configure CERT_ENCRYPTION_KEY antes de salvar acesso Gov.br.');
    error.statusCode = 500;
    throw error;
  }

  return {
    ...prepared,
    govbrLoginEncrypted: nextLogin ? secretCrypto.encrypt(nextLogin) : null,
    govbrPasswordEncrypted: nextPassword ? secretCrypto.encrypt(nextPassword) : null,
    govbrAccessUpdatedAt: nextLogin || nextPassword ? new Date() : null,
  };
}

async function list(req, res) {
  const clients = await prisma.client.findMany({
    where: clientScope(req),
    orderBy: { name: 'asc' },
    include: { _count: { select: { demands: true, contacts: true, obligationLinks: { where: { active: true } } } } },
  });
  res.json(clients.map((client) => serializeClient(client)));
}

async function getById(req, res) {
  if (!isStaff(req) && req.params.id !== req.user.clientId) return res.status(404).json({ error: 'Cliente não encontrado.' });
  const client = await prisma.client.findFirst({ where: { id: req.params.id, ...firmWhere(req) }, include: { contacts: true } });
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado.' });
  res.json(serializeClient(client, { includeGovbrAccess: isStaff(req) }));
}

async function create(req, res) {
  const data = clientSchema.parse(req.body);
  const client = await prisma.client.create({ data: { ...prepareClientData(data), accountingFirmId: req.user.accountingFirmId } });
  res.status(201).json(serializeClient(client));
}

async function update(req, res) {
  const data = clientFields.partial().parse(req.body);
  const existing = await prisma.client.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Cliente não encontrado.' });
  if (data.active === false && existing.active !== false) {
    return res.status(400).json({ error: 'Use a opção Arquivar e informe a data de saída do cliente.' });
  }
  clientSchema.parse({ ...existing, ...data });
  const reactivating = data.active === true && existing.active === false;
  const client = await prisma.client.update({
    where: { id: existing.id },
    data: { ...prepareClientData(data, { existing }), ...(reactivating ? { exitDate: null } : {}) },
  });
  res.json(serializeClient(client, { includeGovbrAccess: true }));
}

// Converte "AAAA-MM-DD" em data (meio-dia UTC, para não mudar de dia no Brasil).
// Devolve null se a data não existir no calendário.
function parseExitDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

// Arquiva o cliente (ou corrige a data de saída de um já arquivado). As tarefas não
// são alteradas: ficam arquivadas enquanto o cliente estiver arquivado.
async function remove(req, res) {
  const existing = await prisma.client.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Cliente não encontrado.' });
  const exitDate = parseExitDate(req.body?.exitDate);
  if (!exitDate) return res.status(400).json({ error: 'Informe a data de saída do cliente.' });
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  if (req.body.exitDate > today) return res.status(400).json({ error: 'A data de saída não pode ser futura.' });
  await prisma.client.update({ where: { id: existing.id }, data: { active: false, exitDate } });
  res.status(204).send();
}

async function clearForSetup(req, res) {
  const firmId = req.user.accountingFirmId;
  const clients = await prisma.client.findMany({ where: { accountingFirmId: firmId }, select: { id: true } });
  const clientIds = clients.map((client) => client.id);

  await prisma.$transaction(async (tx) => {
    await tx.taxPendency.deleteMany({ where: { check: { clientId: { in: clientIds } } } });
    await tx.taxPendencyCheck.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.payrollEntry.deleteMany({ where: { employee: { clientId: { in: clientIds } } } });
    await tx.employee.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.invoiceItem.deleteMany({ where: { invoice: { clientId: { in: clientIds } } } });
    await tx.invoice.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.financialTransaction.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.financialAccount.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.document.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.demandComment.deleteMany({ where: { demand: { clientId: { in: clientIds } } } });
    await tx.demandAttachment.deleteMany({ where: { demand: { clientId: { in: clientIds } } } });
    await tx.protocolDocument.deleteMany({ where: { accountingFirmId: firmId } });
    await tx.demand.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.taskProcess.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.clientContact.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.clientDepartmentResponsible.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.clientObligation.deleteMany({ where: { clientId: { in: clientIds } } });
    await tx.whatsAppMessage.deleteMany({ where: { conversation: { accountingFirmId: firmId } } });
    await tx.whatsAppConversation.deleteMany({ where: { accountingFirmId: firmId } });
    await tx.user.deleteMany({ where: { accountingFirmId: firmId, role: 'CLIENT' } });
    await tx.client.deleteMany({ where: { id: { in: clientIds } } });
  });

  const seeded = await seedCatalogForFirm(firmId);
  res.json({
    removedClients: clientIds.length,
    remainingClients: await prisma.client.count({ where: { accountingFirmId: firmId } }),
    seeded,
  });
}

async function listContacts(req, res) {
  const contacts = await prisma.clientContact.findMany({
    where: {
      client: firmWhere(req),
      ...(req.query.clientId ? { clientId: req.query.clientId } : {}),
      ...(isStaff(req) ? {} : { clientId: req.user.clientId || '__none__' }),
    },
    orderBy: [{ client: { name: 'asc' } }, { name: 'asc' }],
    include: { client: { select: { id: true, name: true, cnpj: true } } },
  });
  res.json(contacts);
}

async function createContact(req, res) {
  const data = contactSchema.parse(req.body);
  const client = await prisma.client.findFirst({ where: { id: data.clientId, ...firmWhere(req) } });
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado.' });
  const contact = await prisma.clientContact.create({
    data: { ...data, email: data.email || null, accountingFirmId: req.user.accountingFirmId },
    include: { client: { select: { id: true, name: true, cnpj: true } } },
  });
  res.status(201).json(contact);
}

async function updateContact(req, res) {
  const data = contactSchema.partial().parse(req.body);
  const existing = await prisma.clientContact.findFirst({ where: { id: req.params.contactId, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Contato não encontrado.' });
  const contact = await prisma.clientContact.update({
    where: { id: existing.id }, data: { ...data, email: data.email || null },
    include: { client: { select: { id: true, name: true, cnpj: true } } },
  });
  res.json(contact);
}

async function removeContact(req, res) {
  const existing = await prisma.clientContact.findFirst({ where: { id: req.params.contactId, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Contato não encontrado.' });
  await prisma.clientContact.delete({ where: { id: existing.id } });
  res.status(204).send();
}

module.exports = { list, getById, create, update, remove, clearForSetup, listContacts, createContact, updateContact, removeContact };
