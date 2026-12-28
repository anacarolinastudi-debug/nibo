// Itens do menu lateral que viram permissões. A mesma lista existe no site
// (frontend/src/lib/modules.js): ao criar um item novo no menu, inclua nos dois.
const prisma = require('./prisma');

const MODULES = [
  { key: 'obrigacoes', label: 'Obrigações' },
  { key: 'tarefas', label: 'Tarefas & Processos' },
  { key: 'relacionamento', label: 'Relacionamento' },
  { key: 'radar_ecac', label: 'Radar e-CAC' },
  { key: 'financeiro', label: 'Financeiro' },
  { key: 'conteudos', label: 'Conteúdos' },
  { key: 'atualizacoes', label: 'Atualizações' },
  { key: 'estudos', label: 'Estudos' },
  { key: 'xml_notas', label: 'XML de notas' },
  { key: 'precificacao', label: 'Precificação' },
  { key: 'clientes', label: 'Clientes' },
  { key: 'formularios', label: 'Formulários' },
  { key: 'configuracoes', label: 'Configurações' },
];
const ALL_KEYS = MODULES.map((m) => m.key);

// Aceita só chaves conhecidas, sem repetição, na ordem do menu. null/undefined = "todos".
function normalizeModules(value) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw Object.assign(new Error('Lista de acessos inválida.'), { status: 400 });
  const set = new Set(value.map(String));
  return ALL_KEYS.filter((key) => set.has(key));
}

// Acessos de uma pessoa = itens da empresa ∩ itens da pessoa.
// Administrador tem todos os itens da empresa e sempre Configurações (para não se trancar fora).
function effectiveModules(firm, user) {
  const firmMods = Array.isArray(firm?.modules) ? normalizeModules(firm.modules) : ALL_KEYS.slice();
  if (user.role === 'ADMIN') return firmMods.includes('configuracoes') ? firmMods : [...firmMods, 'configuracoes'];
  if (!Array.isArray(user.modules)) return firmMods;
  const own = new Set(normalizeModules(user.modules));
  return firmMods.filter((key) => own.has(key));
}

// Cache curto para não consultar o banco em toda chamada; limpo quando os acessos mudam.
const cache = new Map();
const TTL = 30 * 1000;
async function accessFor(userId) {
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now()) return hit.value;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, modules: true, active: true, accountingFirm: { select: { modules: true, canManageFirms: true } } },
  });
  const value = user && user.active
    ? { modules: effectiveModules(user.accountingFirm, user), canManageFirms: Boolean(user.accountingFirm?.canManageFirms) }
    : null;
  cache.set(userId, { value, until: Date.now() + TTL });
  return value;
}
function clearAccessCache() { cache.clear(); }

// Bloqueia a API de um item para quem não tem o acesso. Usuários do portal do
// cliente (CLIENT) seguem as regras próprias de cada rota.
function requireModule(key) {
  return async (req, res, next) => {
    if (!req.user || req.user.role === 'CLIENT') return next();
    try {
      const access = await accessFor(req.user.sub || req.user.id);
      if (!access) return res.status(401).json({ error: 'Usuário inativo.' });
      if (!access.modules.includes(key)) {
        const label = MODULES.find((m) => m.key === key)?.label || key;
        return res.status(403).json({ error: `Você não tem acesso a ${label}. Peça ao administrador da empresa.` });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

// Para montar antes do router de cada área: lê o token se houver (sem exigir) e
// aplica requireModule. Sem token válido segue adiante e o próprio router responde.
function withModule(key) {
  const { verifyToken } = require('../utils/jwt');
  const check = requireModule(key);
  return (req, res, next) => {
    const header = String(req.headers.authorization || '');
    if (!header.startsWith('Bearer ')) return next();
    let payload;
    try { payload = verifyToken(header.slice(7)); } catch { return next(); }
    req.user = { ...payload, id: payload.sub };
    return check(req, res, next);
  };
}

module.exports = { withModule, MODULES, ALL_KEYS, normalizeModules, effectiveModules, accessFor, clearAccessCache, requireModule };
