const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/nfse.controller');
const { requireAuth, requireRole } = require('../middleware/auth');
const uploadMemory = require('../middleware/uploadMemory');

// XMLs de NFS-e e certificados das empresas: só a equipe do escritório.
router.use(requireAuth, requireRole('ADMIN', 'ACCOUNTANT'));
// Notas mudam a cada busca: o navegador não pode guardar respostas (um
// "arquivos indisponíveis" antigo ficava no cache depois da recuperação).
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/clients', ctrl.listClients);
router.post('/clients/:clientId/certificate', uploadMemory.single('file'), ctrl.uploadCertificate);
router.delete('/clients/:clientId/certificate', ctrl.removeCertificate);
router.post('/clients/:clientId/sync', ctrl.syncNow);
router.get('/clients/:clientId/documents', ctrl.listDocuments);
router.get('/clients/:clientId/zip', ctrl.downloadZip);
router.get('/documents/:id/xml', ctrl.downloadXml);

// NF-e (modelo 55) recebidas pela distribuição de DF-e da SEFAZ
router.post('/clients/:clientId/nfe/sync', ctrl.syncNfeNow);
router.get('/office/nfe', ctrl.getOfficeNfe);
router.post('/clients/:clientId/nfce/sync', ctrl.syncNfceNow);
router.get('/clients/:clientId/nfce/documents', ctrl.listNfce);
router.get('/clients/:clientId/nfce/zip', ctrl.downloadNfceZip);
router.get('/nfce/documents/:id/xml', ctrl.downloadNfceXml);
router.post('/office/nfe/sync', ctrl.syncOfficeNfe);
router.get('/clients/:clientId/nfe/documents', ctrl.listNfe);
router.get('/clients/:clientId/nfe/zip', ctrl.downloadNfeZip);
router.get('/nfe/documents/:id/xml', ctrl.downloadNfeXml);

module.exports = router;
