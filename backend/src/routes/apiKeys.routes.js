const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/apiKeys.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

// Só a equipe do escritório cria chaves para IAs e automações.
router.use(requireAuth, requireRole('ADMIN', 'ACCOUNTANT'));
router.get('/', ctrl.list);
// Últimas chamadas recusadas pelo servidor MCP (para achar erro de configuração).
router.get('/diagnostico', requireRole('ADMIN'), (req, res) => res.json(require('../mcp/server').recusas()));
router.post('/', ctrl.create);
router.delete('/:id', ctrl.revoke);

module.exports = router;
