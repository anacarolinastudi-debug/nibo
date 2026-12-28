require('dotenv').config({ path: process.env.APP_ENV_FILE || '.env' });
require('express-async-errors'); // permite usar async/await nas rotas sem try/catch repetitivo

const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth.routes');
const clientsRoutes = require('./routes/clients.routes');
const demandsRoutes = require('./routes/demands.routes');
const usersRoutes = require('./routes/users.routes');
const financialRoutes = require('./routes/financial.routes');
const invoicesRoutes = require('./routes/invoices.routes');
const payrollRoutes = require('./routes/payroll.routes');
const documentsRoutes = require('./routes/documents.routes');
const obligationsRoutes = require('./routes/obligations.routes');
const formsRoutes = require('./routes/forms.routes');
const whatsappRoutes = require('./routes/whatsapp.routes');
const ecacRoutes = require('./routes/ecac.routes');
const firmRoutes = require('./routes/firm.routes');
const departmentsRoutes = require('./routes/departments.routes');
const { withModule } = require('./lib/modules');
const { startEcacScheduler } = require('./jobs/ecacScheduler');
const errorHandler = require('./middleware/errorHandler');
const prisma = require('./lib/prisma');

const app = express();
// O Render fica atrás de um proxy: usa o IP real do visitante (para o limite de login).
app.set('trust proxy', 1);

// Content-Disposition liberado para o navegador ler o nome dos arquivos baixados (ZIP de NFS-e).
app.use(cors({ origin: process.env.FRONTEND_URL || '*', exposedHeaders: ['Content-Disposition', 'X-Arquivos-Faltando', 'X-Nfse-Faltando'] }));
app.use('/api/content', express.json({ limit: '2mb' }));
app.use(express.json());
app.use((req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body) => originalJson(stripSensitiveClientFields(body));
  next();
});

// Arquivos enviados NÃO são servidos publicamente. O acesso passa pelas rotas
// autenticadas /api/documents/:id/file e /api/obligations/protocols/:id/file.

// Rota de saúde, útil para checar se o servidor está de pé depois do deploy
app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.get('/health/db', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('Database health check failed:', error);
    res.status(503).json({
      status: 'error',
      database: 'unavailable',
      message: 'Banco de dados indisponível. Confira a variável DATABASE_URL no Render.',
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/clients', clientsRoutes);
app.use('/api/demands', demandsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/financial', withModule('financeiro'), financialRoutes);
app.use('/api/invoices', invoicesRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/documents', documentsRoutes);
app.use('/api/obligations', obligationsRoutes);
app.use('/api/forms', withModule('formularios'), formsRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/ecac', withModule('radar_ecac'), ecacRoutes);
app.use('/api/firm', firmRoutes);
app.use('/api/departments', departmentsRoutes);
app.use('/api/content', withModule('conteudos'), require('./routes/content.routes'));
app.use('/api/updates', require('./routes/updates.routes'));
app.use('/api/api-keys', require('./routes/apiKeys.routes'));
// Servidor MCP para IAs e automações (chave em Configurações > Integrações).
app.use('/mcp', require('./mcp/server').router);
app.use('/api/study', withModule('estudos'), require('./routes/study.routes'));
app.use('/api/nfse', withModule('xml_notas'), require('./routes/nfse.routes'));
// Cadastro de outras empresas e seus acessos (só a empresa dona do sistema).
app.use('/api/firms', require('./routes/firms.routes'));
app.use('/api/contracts', require('./routes/contracts.routes'));
// Precificação: cadastro pelo escritório (com login) e preenchimento pelo cliente (link secreto).
app.use('/api/pricing', withModule('precificacao'), require('./routes/pricing.routes').createStaffRouter());
app.use('/api/public/pricing', require('./routes/pricing.routes').createClientRouter());
app.use('/api/public', require('./routes/public.routes').createPublicRouter());

// Precisa ser o último middleware
app.use(errorHandler);

const PORT = process.env.PORT || 4000;
app.listen(PORT, process.env.HOST, () => {
  console.log(`API rodando em http://localhost:${PORT}`);
  startEcacScheduler();
  require('./jobs/accountingNewsScheduler').startAccountingNewsScheduler();
  require('./jobs/driveConferenceScheduler').startDriveConferenceScheduler();
  require('./jobs/nfseScheduler').startNfseScheduler();
});

function stripSensitiveClientFields(value) {
  if (Array.isArray(value)) return value.map(stripSensitiveClientFields);
  if (!value || typeof value !== 'object') return value;
  if (value instanceof Date || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const cleaned = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'govbrLoginEncrypted' || key === 'govbrPasswordEncrypted') continue;
    cleaned[key] = stripSensitiveClientFields(item);
  }
  return cleaned;
}
