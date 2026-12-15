// Chaves de acesso para conectar IAs e automações ao servidor MCP (/mcp).
// A chave completa aparece uma única vez; no banco fica só o hash SHA-256.
const crypto = require('node:crypto');
const { z } = require('zod');
const prisma = require('../lib/prisma');

const hashKey = (key) => crypto.createHash('sha256').update(String(key)).digest('hex');

function generateKey() {
  return `yk_${crypto.randomBytes(32).toString('base64url')}`;
}

function serialize(row) {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    canWrite: row.canWrite,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
    owner: row.user ? { id: row.user.id, name: row.user.name } : undefined,
  };
}

async function list(req, res) {
  // Administrador vê as chaves do escritório; os demais, só as próprias.
  const where = { accountingFirmId: req.user.accountingFirmId, ...(req.user.role === 'ADMIN' ? {} : { userId: req.user.id }) };
  const rows = await prisma.apiKey.findMany({ where, orderBy: { createdAt: 'desc' }, include: { user: { select: { id: true, name: true } } } });
  res.json(rows.map(serialize));
}

const createSchema = z.object({
  name: z.string().trim().min(2, 'Dê um nome para a chave (ex.: n8n do escritório).').max(80),
  canWrite: z.boolean().default(false),
});

async function create(req, res) {
  const data = createSchema.parse(req.body || {});
  const key = generateKey();
  const row = await prisma.apiKey.create({
    data: {
      accountingFirmId: req.user.accountingFirmId,
      userId: req.user.id,
      name: data.name,
      prefix: key.slice(0, 10),
      keyHash: hashKey(key),
      canWrite: data.canWrite,
    },
  });
  res.status(201).json({ ...serialize(row), key });
}

async function revoke(req, res) {
  const where = { id: req.params.id, accountingFirmId: req.user.accountingFirmId, ...(req.user.role === 'ADMIN' ? {} : { userId: req.user.id }) };
  const row = await prisma.apiKey.findFirst({ where });
  if (!row) return res.status(404).json({ error: 'Chave não encontrada.' });
  if (!row.revokedAt) await prisma.apiKey.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  res.status(204).send();
}

module.exports = { list, create, revoke, hashKey, generateKey };
