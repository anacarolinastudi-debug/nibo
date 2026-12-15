// Servidor MCP (Model Context Protocol) do sistema, para IAs e automações.
// Transporte "Streamable HTTP" sem sessão: cada POST em /mcp leva uma mensagem
// JSON-RPC 2.0 (ou um lote) e recebe a resposta em JSON. Autenticação por
// "Authorization: Bearer yk_..." (chave criada em Configurações > Integrações).
const express = require('express');
const prisma = require('../lib/prisma');
const { hashKey } = require('../controllers/apiKeys.controller');
const { tools, ToolError } = require('./tools');

const PROTOCOLOS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'young-contabil', title: 'Young Contábil', version: '1.0.0' };
const INSTRUCOES = 'Sistema do escritório de contabilidade Young Contábil. Use buscar_clientes para achar o cliente e depois as outras ferramentas. '
  + 'Datas: mês AAAA-MM e dia AAAA-MM-DD. Valores em reais. Ferramentas que alteram dados só funcionam com chave de consulta e alteração.';
const LIMITE_POR_MINUTO = 120;

// ---------- Autenticação ----------

const uso = new Map(); // limite simples por chave

// Diagnóstico: últimas chamadas recusadas (sem valores de cabeçalhos nem chaves),
// para descobrir o que uma IA está enviando quando a conexão não funciona.
const recusas = [];
function formatoAutorizacao(req) {
  const auth = String(req.headers.authorization || '').trim();
  if (!auth) return req.headers['x-api-key'] ? 'x-api-key' : 'ausente';
  const [esquema, resto] = auth.includes(' ') ? [auth.slice(0, auth.indexOf(' ')), auth.slice(auth.indexOf(' ') + 1).trim()] : ['', auth];
  const valor = resto.startsWith('yk_') ? `yk_… (${resto.length} caracteres)` : `outro valor (${resto.length} caracteres)`;
  return esquema ? `${esquema} ${valor}` : `sem esquema, ${valor}`;
}
function registrarRecusa(req, status, motivo) {
  recusas.unshift({
    quando: new Date().toISOString(),
    metodo: req.method,
    caminho: req.originalUrl.split('?')[0],
    status,
    motivo,
    autorizacao: formatoAutorizacao(req),
    contentType: req.headers['content-type'] || null,
    accept: req.headers.accept || null,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 120) || null,
    cabecalhos: Object.keys(req.headers).filter((nome) => !/cookie/i.test(nome)).sort(),
  });
  recusas.length = Math.min(recusas.length, 30);
}

// Aceita "Authorization: Bearer yk_..." (qualquer caixa), a chave sozinha no
// Authorization ou o cabeçalho X-API-Key. A chave sempre é conferida pelo hash.
function extrairChave(req) {
  const auth = String(req.headers.authorization || '').trim();
  const semEsquema = auth.replace(/^bearer\s+/i, '').trim();
  if (semEsquema.startsWith('yk_')) return semEsquema;
  const apiKey = String(req.headers['x-api-key'] || '').trim();
  return apiKey.startsWith('yk_') ? apiKey : '';
}

async function autenticar(req, res, next) {
  const key = extrairChave(req);
  if (!key) {
    registrarRecusa(req, 401, 'sem chave yk_ no Authorization nem no X-API-Key');
    res.set('WWW-Authenticate', 'Bearer realm="young-contabil"');
    return res.status(401).json({ error: 'Envie a chave de acesso no cabeçalho Authorization: Bearer yk_...' });
  }
  const row = await prisma.apiKey.findUnique({ where: { keyHash: hashKey(key) }, include: { user: { select: { id: true, active: true, role: true, accountingFirmId: true } } } });
  if (!row || row.revokedAt || !row.user?.active || !['ADMIN', 'ACCOUNTANT'].includes(row.user.role) || row.user.accountingFirmId !== row.accountingFirmId) {
    registrarRecusa(req, 401, !row ? 'chave não encontrada (digitada errada ou incompleta)' : 'chave revogada ou usuário inativo');
    return res.status(401).json({ error: 'Chave de acesso inválida ou revogada.' });
  }
  const agora = Date.now();
  const janela = uso.get(row.id);
  if (!janela || janela.reset < agora) uso.set(row.id, { count: 1, reset: agora + 60000 });
  else if (++janela.count > LIMITE_POR_MINUTO) return res.status(429).json({ error: 'Muitas chamadas por minuto. Aguarde um pouco.' });
  if (!row.lastUsedAt || agora - new Date(row.lastUsedAt).getTime() > 5 * 60000) {
    prisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  req.mcp = { firmId: row.accountingFirmId, userId: row.userId, canWrite: row.canWrite, keyId: row.id };
  return next();
}

// ---------- JSON-RPC ----------

const resultado = (id, result) => ({ jsonrpc: '2.0', id, result });
const erro = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

function listaFerramentas(ctx) {
  return tools.map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.write && !ctx.canWrite ? `${tool.description} (Indisponível: esta chave é só de consulta.)` : tool.description,
    inputSchema: tool.inputSchema,
    annotations: { readOnlyHint: !tool.write, destructiveHint: false, idempotentHint: !tool.write || tool.name !== 'criar_tarefa', openWorldHint: false },
  }));
}

async function chamarFerramenta(ctx, params) {
  const tool = tools.find((item) => item.name === params?.name);
  if (!tool) return { content: [{ type: 'text', text: `Ferramenta desconhecida: ${params?.name}` }], isError: true };
  if (tool.write && !ctx.canWrite) {
    return { content: [{ type: 'text', text: 'Esta chave de acesso é só de consulta. Gere uma chave de consulta e alteração em Configurações > Integrações (MCP).' }], isError: true };
  }
  try {
    const data = await tool.run(ctx, params.arguments || {});
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data };
  } catch (error) {
    if (error instanceof ToolError) return { content: [{ type: 'text', text: error.message }], isError: true };
    console.error(`MCP ${tool.name}:`, error);
    return { content: [{ type: 'text', text: 'Erro interno ao executar a ferramenta.' }], isError: true };
  }
}

async function tratar(ctx, msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return msg && Object.prototype.hasOwnProperty.call(msg, 'id') ? erro(msg.id, -32600, 'Requisição inválida.') : null;
  }
  const notificacao = !Object.prototype.hasOwnProperty.call(msg, 'id');
  if (notificacao) return null; // notifications/initialized, cancelled etc.
  switch (msg.method) {
    case 'initialize': {
      const pedido = msg.params?.protocolVersion;
      return resultado(msg.id, {
        protocolVersion: PROTOCOLOS.includes(pedido) ? pedido : PROTOCOLOS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCOES,
      });
    }
    case 'ping':
      return resultado(msg.id, {});
    case 'tools/list':
      return resultado(msg.id, { tools: listaFerramentas(ctx) });
    case 'tools/call':
      return resultado(msg.id, await chamarFerramenta(ctx, msg.params));
    case 'resources/list':
      return resultado(msg.id, { resources: [] });
    case 'prompts/list':
      return resultado(msg.id, { prompts: [] });
    default:
      return erro(msg.id, -32601, `Método não suportado: ${msg.method}`);
  }
}

const router = express.Router();
router.use(express.json({ limit: '1mb' }));
router.post('/', autenticar, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const body = req.body;
  if (Array.isArray(body)) {
    const respostas = (await Promise.all(body.map((msg) => tratar(req.mcp, msg)))).filter(Boolean);
    return respostas.length ? res.json(respostas) : res.status(202).end();
  }
  const resposta = await tratar(req.mcp, body);
  return resposta ? res.json(resposta) : res.status(202).end();
});
// Sem sessão nem fluxo de eventos: GET e DELETE não são usados.
router.all('/', (req, res) => {
  registrarRecusa(req, 405, `método ${req.method} não usado (só POST)`);
  res.set('Allow', 'POST').status(405).json({ error: 'Use POST com mensagens JSON-RPC.' });
});
router.use((req, res, next) => {
  if (req.path === '/' ) return next();
  registrarRecusa(req, 404, 'endereço diferente de /mcp');
  return res.status(404).json({ error: 'O servidor MCP fica em /mcp (POST).' });
});
router.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    registrarRecusa(req, 400, 'corpo não é JSON válido');
    return res.status(400).json(erro(null, -32700, 'JSON inválido.'));
  }
  return next(err);
});

module.exports = { router, recusas: () => recusas.slice(), _private: { tratar, listaFerramentas, extrairChave } };
