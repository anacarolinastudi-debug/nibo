const express = require('express');
const { ZodError } = require('zod');
const { analyzePricing, createDailyLimiter } = require('../services/pricingAi.service');

// Rotas públicas (sem login), usadas pelas calculadoras abertas aos clientes.
// A análise por IA usa a mesma chave de IA configurada em Conteúdos e tem limite diário para não gerar custo alto.
async function defaultResolveKey() {
  const prisma = require('../lib/prisma');
  const crypto = require('../utils/certCrypto');
  const firmId = process.env.PUBLIC_CALCULATOR_FIRM_ID;
  const row = firmId
    ? await prisma.contentStudioSettings.findUnique({ where: { accountingFirmId: firmId } })
    : await prisma.contentStudioSettings.findFirst({ where: { OR: [{ apiKeyEncrypted: { not: null } }, { geminiKeyEncrypted: { not: null } }] }, orderBy: { updatedAt: 'desc' } });
  const provider = row?.provider || 'openai';
  const encrypted = provider === 'gemini' ? row?.geminiKeyEncrypted : row?.apiKeyEncrypted;
  if (encrypted) {
    try { return { provider, apiKey: crypto.decrypt(encrypted).toString('utf8') }; } catch { return null; }
  }
  return process.env.OPENAI_API_KEY ? { provider: 'openai', apiKey: process.env.OPENAI_API_KEY } : null;
}

function createPublicRouter({
  resolveKey = defaultResolveKey,
  analyze = analyzePricing,
  limiter = createDailyLimiter({ perIp: Number(process.env.PUBLIC_AI_PER_IP_DAY) || 3, perDay: Number(process.env.PUBLIC_AI_PER_DAY) || 100 }),
  maxActive = 3,
} = {}) {
  const router = express.Router();
  let active = 0;
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.post('/pricing-analysis', express.json({ limit: '64kb' }), async (req, res) => {
    if (active >= maxActive) return res.status(429).json({ error: 'Muitas análises ao mesmo tempo. Tente de novo em alguns segundos.' });
    const ip = req.ip || req.socket?.remoteAddress || 'desconhecido';
    const slot = limiter(ip);
    if (!slot.ok) return res.status(429).json({ error: slot.reason === 'ip' ? 'Você já usou as análises por IA de hoje. Amanhã libera de novo.' : 'O limite de análises por IA de hoje acabou. Tente amanhã.' });
    active += 1;
    try {
      const key = await resolveKey();
      if (!key) { slot.release(); return res.status(503).json({ error: 'A análise por IA não está disponível agora.' }); }
      const analysis = await analyze({ ...key, summary: req.body?.summary });
      res.json({ ...analysis, remaining: slot.remaining });
    } catch (error) {
      slot.release();
      if (error instanceof ZodError) return res.status(400).json({ error: 'Calcule os preços de novo antes de pedir a análise.' });
      res.status(error.status && error.status < 600 ? error.status : 502).json({ error: error.status ? error.message : 'A análise por IA não está disponível agora.' });
    } finally { active -= 1; }
  });
  return router;
}

module.exports = { createPublicRouter };
