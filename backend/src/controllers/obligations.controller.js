const { z } = require('zod');
const pdfParse = require('pdf-parse');
const prisma = require('../lib/prisma');
const fileStorage = require('../services/fileStorage.service');
const { sendStoredFile } = require('../utils/sendStoredFile');
const driveConference = require('../services/driveConference.service');
const { periodsFromReference } = require('../services/conferenceIdentify');
const { seedCatalogForFirm } = require('../services/obligationCatalog.service');
const { sendEmail, missingEmailConfig } = require('../services/email.service');

const obligationSchema = z.object({
  name: z.string().min(2),
  type: z.enum(['PAGAMENTO', 'CADASTRAL', 'DECLARACAO', 'DOCUMENTO', 'OUTRO']).default('PAGAMENTO'),
  department: z.string().min(2),
  nickname: z.string().optional().nullable(),
  frequency: z.enum(['NONE', 'MONTHLY', 'QUARTERLY', 'YEARLY']).default('MONTHLY'),
  status: z.enum(['ATIVO', 'INATIVO']).default('ATIVO'),
  defaultRobot: z.boolean().optional(),
  physicalOnly: z.boolean().optional(),
  dueControl: z.boolean().optional(),
  internalGoalDays: z.number().int().optional().nullable(),
  ruleMonth: z.number().int().min(1).max(12).optional().nullable(),
  dueDay: z.number().int().min(1).max(31).optional().nullable(),
  dueDateRule: z.enum(['ANTECIPA', 'POSTERGA']).optional(),
  saturdayBusinessDay: z.boolean().optional(),
});

const groupSchema = z.object({
  nickname: z.string().min(1),
  name: z.string().min(2),
  obligationIds: z.array(z.string()).default([]),
});

const linkSchema = z.object({
  clientId: z.string(),
  obligationId: z.string(),
  responsibleId: z.string().optional().nullable(),
  active: z.boolean().optional(),
  startsAt: z.string().datetime().optional().nullable(),
  endsAt: z.string().datetime().optional().nullable(),
});

const linkStatusSchema = z.object({
  taskStatus: z.enum(['EM_ABERTO', 'EM_ANDAMENTO', 'CONCLUIDA', 'SEM_MOVIMENTO', 'COM_MOVIMENTO']),
  year: z.number().int().optional(),
  month: z.number().int().min(1).max(12).optional(),
});

const unlinkSchema = z.object({
  endsAt: z.string().datetime(),
});

const robotSchema = z.object({
  obligationId: z.string(),
  name: z.string().optional().nullable(),
  identifiers: z.array(z.string().min(1)).default([]),
  active: z.boolean().optional(),
});

function firmWhere(req) {
  return { accountingFirmId: req.user.accountingFirmId };
}

async function ensureObligation(req, id) {
  return prisma.obligation.findFirst({ where: { id, ...firmWhere(req) } });
}

async function listObligations(req, res) {
  const obligations = await prisma.obligation.findMany({
    where: firmWhere(req),
    orderBy: { name: 'asc' },
    include: { _count: { select: { clientLinks: true, groupItems: true, robots: true } } },
  });
  res.json(obligations);
}

async function createObligation(req, res) {
  const data = obligationSchema.parse(req.body);
  const obligation = await prisma.obligation.create({
    data: { ...data, accountingFirmId: req.user.accountingFirmId },
  });
  res.status(201).json(obligation);
}

async function seedCatalog(req, res) {
  res.json(await seedCatalogForFirm(req.user.accountingFirmId));
}

async function updateObligation(req, res) {
  const existing = await ensureObligation(req, req.params.id);
  if (!existing) return res.status(404).json({ error: 'Obrigacao nao encontrada.' });
  const data = obligationSchema.partial().parse(req.body);
  const obligation = await prisma.obligation.update({ where: { id: existing.id }, data });
  res.json(obligation);
}

async function removeObligation(req, res) {
  const existing = await ensureObligation(req, req.params.id);
  if (!existing) return res.status(404).json({ error: 'Obrigacao nao encontrada.' });
  await prisma.obligation.update({ where: { id: existing.id }, data: { status: 'INATIVO' } });
  res.status(204).send();
}

async function listGroups(req, res) {
  const groups = await prisma.obligationGroup.findMany({
    where: firmWhere(req),
    orderBy: { nickname: 'asc' },
    include: { items: { include: { obligation: true } } },
  });
  res.json(groups);
}

async function createGroup(req, res) {
  const data = groupSchema.parse(req.body);
  const group = await prisma.obligationGroup.create({
    data: {
      nickname: data.nickname,
      name: data.name,
      accountingFirmId: req.user.accountingFirmId,
      items: { create: data.obligationIds.map((obligationId) => ({ obligationId })) },
    },
    include: { items: { include: { obligation: true } } },
  });
  res.status(201).json(group);
}

async function updateGroup(req, res) {
  const data = groupSchema.parse(req.body);
  const existing = await prisma.obligationGroup.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Grupo nao encontrado.' });

  const group = await prisma.$transaction(async (tx) => {
    await tx.obligationGroupItem.deleteMany({ where: { groupId: existing.id } });
    return tx.obligationGroup.update({
      where: { id: existing.id },
      data: {
        nickname: data.nickname,
        name: data.name,
        items: { create: data.obligationIds.map((obligationId) => ({ obligationId })) },
      },
      include: { items: { include: { obligation: true } } },
    });
  });
  res.json(group);
}

async function linkGroupToClients(req, res) {
  const schema = z.object({
    clientIds: z.array(z.string()).min(1),
    responsibleId: z.string().optional().nullable(),
  });
  const data = schema.parse(req.body);
  const group = await prisma.obligationGroup.findFirst({
    where: { id: req.params.id, ...firmWhere(req) },
    include: { items: true },
  });
  if (!group) return res.status(404).json({ error: 'Grupo nao encontrado.' });

  const operations = [];
  for (const item of group.items) {
    for (const clientId of data.clientIds) {
      operations.push(prisma.clientObligation.upsert({
        where: { clientId_obligationId: { clientId, obligationId: item.obligationId } },
        update: { active: true, responsibleId: data.responsibleId || req.user.id },
        create: { clientId, obligationId: item.obligationId, responsibleId: data.responsibleId || req.user.id },
      }));
    }
  }
  await prisma.$transaction(operations);
  res.json({ linked: operations.length });
}

async function removeGroup(req, res) {
  const existing = await prisma.obligationGroup.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Grupo nao encontrado.' });
  await prisma.obligationGroup.delete({ where: { id: existing.id } });
  res.status(204).send();
}

async function getLinksMatrix(req, res) {
  const [clients, obligations, links] = await Promise.all([
    prisma.client.findMany({ where: { ...firmWhere(req), active: true }, orderBy: { name: 'asc' } }),
    prisma.obligation.findMany({ where: { ...firmWhere(req), status: 'ATIVO' }, orderBy: { name: 'asc' } }),
    prisma.clientObligation.findMany({
      where: { client: firmWhere(req) },
      include: { client: true, obligation: true, responsible: { select: { id: true, name: true } }, statusRecords: true },
    }),
  ]);
  res.json({ clients, obligations, links });
}

const bulkLinkSchema = z.object({
  clientId: z.string(),
  obligationIds: z.array(z.string()).min(1),
  startsAt: z.string().datetime(),
});

// Vincula várias obrigações a um cliente de uma vez (tudo ou nada).
// Vínculos que já estão ativos não são alterados.
async function linkClientObligations(req, res) {
  const data = bulkLinkSchema.parse(req.body);
  const obligationIds = [...new Set(data.obligationIds)];
  const client = await prisma.client.findFirst({ where: { id: data.clientId, ...firmWhere(req), active: true } });
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado ou arquivado.' });
  const found = await prisma.obligation.count({ where: { id: { in: obligationIds }, ...firmWhere(req), status: 'ATIVO' } });
  if (found !== obligationIds.length) return res.status(404).json({ error: 'Alguma obrigação selecionada não existe mais. Atualize a página.' });

  const activeLinks = await prisma.clientObligation.findMany({ where: { clientId: client.id, active: true }, select: { obligationId: true } });
  const alreadyLinked = new Set(activeLinks.map((link) => link.obligationId));
  const startsAt = new Date(data.startsAt);
  const operations = obligationIds
    .filter((obligationId) => !alreadyLinked.has(obligationId))
    .map((obligationId) => prisma.clientObligation.upsert({
      where: { clientId_obligationId: { clientId: client.id, obligationId } },
      update: { active: true, responsibleId: req.user.id, startsAt, endsAt: null },
      create: { clientId: client.id, obligationId, responsibleId: req.user.id, startsAt },
    }));
  await prisma.$transaction(operations);
  res.status(201).json({ linked: operations.length });
}

async function upsertClientObligation(req, res) {
  const data = linkSchema.parse(req.body);
  const client = await prisma.client.findFirst({ where: { id: data.clientId, ...firmWhere(req) } });
  const obligation = await ensureObligation(req, data.obligationId);
  if (!client || !obligation) return res.status(404).json({ error: 'Cliente ou obrigacao nao encontrados.' });

  const link = await prisma.clientObligation.upsert({
    where: { clientId_obligationId: { clientId: data.clientId, obligationId: data.obligationId } },
    update: {
      active: data.active ?? true,
      responsibleId: data.responsibleId || req.user.id,
      startsAt: data.startsAt ? new Date(data.startsAt) : undefined,
      endsAt: data.active === false && data.endsAt ? new Date(data.endsAt) : null,
    },
    create: {
      clientId: data.clientId,
      obligationId: data.obligationId,
      responsibleId: data.responsibleId || req.user.id,
      startsAt: data.startsAt ? new Date(data.startsAt) : undefined,
      endsAt: data.endsAt ? new Date(data.endsAt) : null,
    },
    include: { client: true, obligation: true, responsible: { select: { id: true, name: true } } },
  });
  res.status(201).json(link);
}

async function removeClientObligation(req, res) {
  const data = unlinkSchema.parse(req.body || {});
  const link = await prisma.clientObligation.findFirst({
    where: { id: req.params.id, client: firmWhere(req) },
  });
  if (!link) return res.status(404).json({ error: 'Vinculo nao encontrado.' });
  const updated = await prisma.clientObligation.update({
    where: { id: link.id },
    data: { active: false, endsAt: new Date(data.endsAt) },
    include: { client: true, obligation: true, responsible: { select: { id: true, name: true } } },
  });
  res.json(updated);
}

async function updateClientObligationStatus(req, res) {
  const data = linkStatusSchema.parse(req.body);
  const existing = await prisma.clientObligation.findFirst({
    where: { id: req.params.id, client: firmWhere(req) },
  });
  if (!existing) return res.status(404).json({ error: 'Vinculo nao encontrado.' });

  const current = new Date();
  const year = data.year || current.getFullYear();
  const month = data.month || current.getMonth() + 1;
  await prisma.clientObligationStatus.upsert({
    where: { linkId_year_month: { linkId: existing.id, year, month } },
    update: { taskStatus: data.taskStatus },
    create: { linkId: existing.id, year, month, taskStatus: data.taskStatus },
  });
  await prisma.clientObligation.update({
    where: { id: existing.id },
    data: { taskStatus: data.taskStatus },
  });
  const link = await prisma.clientObligation.findUnique({
    where: { id: existing.id },
    include: { client: true, obligation: true, responsible: { select: { id: true, name: true } }, statusRecords: true },
  });
  res.json(link);
}

async function listRobots(req, res) {
  const robots = await prisma.obligationRobot.findMany({
    where: firmWhere(req),
    orderBy: { createdAt: 'desc' },
    include: { obligation: true },
  });
  res.json(robots);
}

async function createRobot(req, res) {
  const data = robotSchema.parse(req.body);
  const obligation = await ensureObligation(req, data.obligationId);
  if (!obligation) return res.status(404).json({ error: 'Obrigacao nao encontrada.' });
  const robot = await prisma.obligationRobot.create({
    data: { ...data, accountingFirmId: req.user.accountingFirmId },
    include: { obligation: true },
  });
  res.status(201).json(robot);
}

async function updateRobot(req, res) {
  const data = robotSchema.partial().parse(req.body);
  const existing = await prisma.obligationRobot.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Robo nao encontrado.' });
  const robot = await prisma.obligationRobot.update({
    where: { id: existing.id },
    data,
    include: { obligation: true },
  });
  res.json(robot);
}

async function removeRobot(req, res) {
  const existing = await prisma.obligationRobot.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Robo nao encontrado.' });
  await prisma.obligationRobot.delete({ where: { id: existing.id } });
  res.status(204).send();
}

function normalizeRobotText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function matchRobot(fileName, pdfText, robots) {
  const searchableText = normalizeRobotText(`${fileName} ${pdfText}`);
  const matches = robots
    .filter((robot) => robot.active)
    .flatMap((robot) => robot.identifiers
      .map((identifier) => ({ robot, identifier, normalized: normalizeRobotText(identifier) }))
      .filter(({ normalized }) => normalized && searchableText.includes(normalized)))
    .sort((a, b) => b.normalized.length - a.normalized.length);

  return matches[0] || null;
}

async function extractPdfText(file) {
  if (file.mimetype !== 'application/pdf') return '';
  try {
    const parsed = await pdfParse(file.buffer);
    return parsed.text || '';
  } catch (error) {
    console.warn(`Nao foi possivel ler o PDF ${file.originalname}:`, error.message);
    return '';
  }
}

function onlyDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

async function identifyClient(req, pdfText, requestedClientId) {
  if (requestedClientId) {
    return prisma.client.findFirst({ where: { id: requestedClientId, ...firmWhere(req) } });
  }

  const taxIds = Array.from(new Set((pdfText.match(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g) || []).map(onlyDigits)));
  if (!taxIds.length) return null;

  const clients = await prisma.client.findMany({ where: firmWhere(req), select: { id: true, name: true, cnpj: true } });
  return clients.find((client) => taxIds.includes(onlyDigits(client.cnpj))) || null;
}

async function uploadConferenceFile(req, res) {
  if (!req.file) return res.status(400).json({ error: 'Arquivo nao enviado.' });
const bodySchema = z.object({
    clientId: z.string().optional().nullable(),
    obligationId: z.string().optional().nullable(),
    demandId: z.string().optional().nullable(),
    deliveryType: z.enum(['PORTAL', 'EMAIL', 'FISICA']).default('PORTAL'),
    reference: z.string().optional().nullable(),
  });
  const data = bodySchema.parse(req.body);
  const pdfText = await extractPdfText(req.file);
  const client = await identifyClient(req, pdfText, data.clientId);
  const resolvedObligationId = data.obligationId || null;

  if (client && resolvedObligationId) {
    await prisma.clientObligation.upsert({
      where: { clientId_obligationId: { clientId: client.id, obligationId: resolvedObligationId } },
      update: { active: true },
      create: {
        clientId: client.id,
        obligationId: resolvedObligationId,
        responsibleId: req.user.id,
        active: true,
      },
    });
  }

  const storedFileUrl = await fileStorage.saveFile({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    folder: `${req.user.accountingFirmId}/conferencia`,
  });

  const document = await prisma.protocolDocument.create({
    data: {
      accountingFirmId: req.user.accountingFirmId,
      clientId: client?.id || null,
      obligationId: resolvedObligationId,
      demandId: data.demandId || null,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      mimeType: req.file.mimetype,
      fileUrl: storedFileUrl,
      deliveryType: data.deliveryType,
      reference: data.reference || null,
      status: 'CONFERENCIA',
      robotMatched: false,
      robotIdentifier: null,
      responsibleId: req.user.id,
    },
    include: { client: true, obligation: true, demand: true, responsible: { select: { id: true, name: true } } },
  });

  res.status(201).json(document);
}

async function listProtocols(req, res) {
  const protocols = await prisma.protocolDocument.findMany({
    where: firmWhere(req),
    orderBy: { createdAt: 'desc' },
    include: { client: true, obligation: true, demand: true, responsible: { select: { id: true, name: true } } },
  });
  res.json(protocols);
}

const confirmProtocolSchema = z.object({
  deliveryType: z.enum(['PORTAL', 'EMAIL', 'FISICA']).optional(),
  deliveryNote: z.string().optional().nullable(),
});

async function confirmProtocol(req, res) {
  const existing = await prisma.protocolDocument.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Documento nao encontrado.' });
  const data = confirmProtocolSchema.parse(req.body || {});
  const protocol = await prisma.protocolDocument.update({
    where: { id: existing.id },
    data: {
      status: 'PROTOCOLADO',
      protocolDate: new Date(),
      sentAt: new Date(),
      deliveryType: data.deliveryType || existing.deliveryType,
      deliveryNote: data.deliveryNote || null,
      responsibleId: req.user.id,
    },
    include: { client: true, obligation: true, demand: true, responsible: { select: { id: true, name: true } } },
  });
  res.json(protocol);
}

const createProtocolSchema = z.object({
  fileName: z.string().min(1),
  clientId: z.string().optional().nullable(),
  obligationId: z.string().optional().nullable(),
  demandId: z.string().optional().nullable(),
  documentType: z.string().optional().nullable(),
  documentNumber: z.string().optional().nullable(),
  reference: z.string().optional().nullable(),
  dueDate: z.string().datetime().optional().nullable(),
  payDate: z.string().datetime().optional().nullable(),
  principalValue: z.number().optional().nullable(),
  totalValue: z.number().optional().nullable(),
  recalculo: z.boolean().optional(),
  deliveryType: z.enum(['PORTAL', 'EMAIL', 'FISICA']).default('PORTAL'),
  protocolAs: z.enum(['CORRECAO', 'COMPLEMENTO']).optional().nullable(),
  clientNote: z.string().optional().nullable(),
  deliveryNote: z.string().optional().nullable(),
});

async function createProtocolDocument(req, res) {
  const data = createProtocolSchema.parse(req.body);
  const document = await prisma.protocolDocument.create({
    data: {
      ...data,
      dueDate: data.dueDate ? new Date(data.dueDate) : null,
      payDate: data.payDate ? new Date(data.payDate) : null,
      accountingFirmId: req.user.accountingFirmId,
      responsibleId: req.user.id,
    },
    include: { client: true, obligation: true, demand: true, responsible: { select: { id: true, name: true } } },
  });
  res.status(201).json(document);
}

const updateProtocolSchema = z.object({
  clientId: z.string().optional().nullable(),
  obligationId: z.string().optional().nullable(),
  demandId: z.string().optional().nullable(),
  documentType: z.string().optional().nullable(),
  documentNumber: z.string().optional().nullable(),
  reference: z.string().optional().nullable(),
  dueDate: z.string().datetime().optional().nullable(),
  payDate: z.string().datetime().optional().nullable(),
  principalValue: z.number().optional().nullable(),
  totalValue: z.number().optional().nullable(),
  recalculo: z.boolean().optional(),
  deliveryType: z.enum(['PORTAL', 'EMAIL', 'FISICA']).optional(),
  protocolAs: z.enum(['CORRECAO', 'COMPLEMENTO']).optional().nullable(),
  clientNote: z.string().optional().nullable(),
  deliveryNote: z.string().optional().nullable(),
});

async function updateProtocolDocument(req, res) {
  const existing = await prisma.protocolDocument.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Documento nao encontrado.' });
  const data = updateProtocolSchema.parse(req.body);
  // Se a competência, o vencimento ou a obrigação mudarem, recalcula o mês da tarefa
  // que recebe a baixa ao aprovar o envio.
  let periods = {};
  if (data.reference !== undefined || data.dueDate !== undefined || data.obligationId !== undefined) {
    const obligationId = data.obligationId !== undefined ? data.obligationId : existing.obligationId;
    const obligation = obligationId ? await prisma.obligation.findFirst({ where: { id: obligationId, ...firmWhere(req) }, select: { frequency: true } }) : null;
    const reference = data.reference !== undefined ? data.reference : existing.reference;
    const dueDate = data.dueDate !== undefined ? data.dueDate : existing.dueDate;
    const result = periodsFromReference(reference, { dueDate, frequency: obligation?.frequency });
    periods = {
      competenceYear: result.competence?.year || null,
      competenceMonth: result.competence?.month || null,
      taskYear: result.taskPeriod?.year || null,
      taskMonth: result.taskPeriod?.month || null,
    };
  }
  const protocol = await prisma.protocolDocument.update({
    where: { id: existing.id },
    data: {
      ...data,
      ...periods,
      dueDate: data.dueDate !== undefined ? (data.dueDate ? new Date(data.dueDate) : null) : undefined,
      payDate: data.payDate !== undefined ? (data.payDate ? new Date(data.payDate) : null) : undefined,
    },
    include: { client: true, obligation: true, demand: true, responsible: { select: { id: true, name: true } } },
  });
  res.json(protocol);
}

async function sendProtocolByEmail(req, res) {
  const existing = await prisma.protocolDocument.findFirst({
    where: { id: req.params.id, ...firmWhere(req) },
    include: { client: true, obligation: true, demand: true },
  });
  if (!existing) return res.status(404).json({ error: 'Documento nao encontrado.' });
  if (!existing.client?.email) return res.status(400).json({ error: 'O cliente nao tem e-mail informado no cadastro.' });

  const fileBuffer = existing.fileUrl ? await fileStorage.readFile(existing.fileUrl) : null;
  if (existing.fileUrl && !fileBuffer) {
    return res.status(409).json({ error: 'O arquivo deste protocolo não está mais disponível. Envie o arquivo novamente antes de mandar por e-mail.' });
  }

  const result = await sendEmail({
    to: existing.client.email,
    subject: `Documento enviado: ${existing.obligation?.name || existing.documentType || existing.fileName}`,
    text: [
      `Olá, ${existing.client.name}.`,
      '',
      'Segue o documento/protocolo enviado pelo escritório.',
      existing.reference ? `Competência: ${existing.reference}` : null,
      existing.clientNote ? `Observação: ${existing.clientNote}` : null,
    ].filter(Boolean).join('\n'),
    attachments: fileBuffer ? [{ filename: existing.fileName, content: fileBuffer, contentType: existing.mimeType || undefined }] : [],
  });

  if (!result.sent) {
    const protocol = await prisma.protocolDocument.update({
      where: { id: existing.id },
      data: {
        deliveryType: 'EMAIL',
        emailTo: existing.client.email,
        emailStatus: result.status,
        responsibleId: req.user.id,
      },
      include: { client: true, obligation: true, demand: true, responsible: { select: { id: true, name: true } } },
    });
    return res.status(400).json({ error: `Configure o e-mail do sistema antes de enviar. Faltando: ${missingEmailConfig().join(', ')}`, protocol });
  }

  const protocol = await prisma.protocolDocument.update({
    where: { id: existing.id },
    data: {
      status: 'PROTOCOLADO',
      deliveryType: 'EMAIL',
      protocolDate: new Date(),
      sentAt: new Date(),
      emailTo: existing.client.email,
      emailStatus: 'ENVIADO',
      responsibleId: req.user.id,
    },
    include: { client: true, obligation: true, demand: true, responsible: { select: { id: true, name: true } } },
  });

  res.json(protocol);
}

async function removeProtocolDocument(req, res) {
  const existing = await prisma.protocolDocument.findFirst({ where: { id: req.params.id, ...firmWhere(req) } });
  if (!existing) return res.status(404).json({ error: 'Documento nao encontrado.' });
  await prisma.protocolDocument.delete({ where: { id: existing.id } });
  await fileStorage.deleteFile(existing.fileUrl);
  res.status(204).send();
}

async function syncConferenceDrive(req, res) {
  res.json(await driveConference.syncFirm(req.user.accountingFirmId));
}

async function approveProtocol(req, res) {
  res.json(await driveConference.approveAndSend(req.params.id, req.user));
}

async function downloadProtocolFile(req, res) {
  const clientOnly = req.user.role === 'CLIENT' ? { clientId: req.user.clientId || '__none__' } : {};
  const existing = await prisma.protocolDocument.findFirst({ where: { id: req.params.id, ...firmWhere(req), ...clientOnly } });
  if (!existing?.fileUrl) return res.status(404).json({ error: 'Documento nao encontrado.' });
  await sendStoredFile(res, existing.fileUrl, existing.fileName, existing.mimeType);
}

module.exports = {
  linkClientObligations,
  syncConferenceDrive,
  approveProtocol,
  downloadProtocolFile,
  listObligations,
  createObligation,
  seedCatalog,
  updateObligation,
  removeObligation,
  listGroups,
  createGroup,
  updateGroup,
  linkGroupToClients,
  removeGroup,
  getLinksMatrix,
  upsertClientObligation,
  updateClientObligationStatus,
  removeClientObligation,
  listRobots,
  createRobot,
  updateRobot,
  removeRobot,
  uploadConferenceFile,
  listProtocols,
  confirmProtocol,
  sendProtocolByEmail,
  createProtocolDocument,
  updateProtocolDocument,
  removeProtocolDocument,
};
