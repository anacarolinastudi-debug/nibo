const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/apiKeys.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

// Só a equipe do escritório cria chaves para IAs e automações.
router.use(requireAuth, requireRole('ADMIN', 'ACCOUNTANT'));
router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.delete('/:id', ctrl.revoke);

module.exports = router;
