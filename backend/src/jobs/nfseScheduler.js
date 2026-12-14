const cron = require('node-cron');
const prisma = require('../lib/prisma');
const nfseAdn = require('../services/nfseAdn.service');
const nfeDist = require('../services/nfeDist.service');
const nfceSp = require('../services/nfceSp.service');

// Todo dia às 5h: busca as NFS-e novas de cada empresa que tem certificado
// cadastrado e válido. Uma empresa por vez, para não sobrecarregar a API.
function startNfseScheduler() {
  // Buscas que estavam rodando quando o servidor reiniciou foram interrompidas.
  prisma.clientNfseConfig.updateMany({
    where: { lastSyncStatus: 'EM_ANDAMENTO' },
    data: { lastSyncStatus: 'ERRO', lastSyncError: 'Busca interrompida porque o servidor reiniciou. Clique em Buscar agora.' },
  }).catch((error) => console.error('Falha ao liberar buscas de NFS-e interrompidas:', error.message));
  prisma.clientNfseConfig.updateMany({
    where: { nfeLastSyncStatus: 'EM_ANDAMENTO' },
    data: { nfeLastSyncStatus: 'ERRO', nfeLastSyncError: 'Busca interrompida porque o servidor reiniciou. Tente de novo.' },
  }).catch((error) => console.error('Falha ao liberar buscas de NF-e interrompidas:', error.message));
  prisma.accountingFirm.updateMany({
    where: { officeNfeLastSyncStatus: 'EM_ANDAMENTO' },
    data: { officeNfeLastSyncStatus: 'ERRO', officeNfeLastSyncError: 'Busca interrompida porque o servidor reiniciou. Tente de novo.' },
  }).catch((error) => console.error('Falha ao liberar busca de NF-e emitidas interrompida:', error.message));
  prisma.clientNfseConfig.updateMany({
    where: { nfceLastSyncStatus: 'EM_ANDAMENTO' },
    data: { nfceLastSyncStatus: 'ERRO', nfceLastSyncError: 'Busca interrompida porque o servidor reiniciou. Tente de novo.' },
  }).catch((error) => console.error('Falha ao liberar buscas de NFC-e interrompidas:', error.message));
  cron.schedule('0 5 * * *', async () => {
    const configs = await prisma.clientNfseConfig.findMany({
      where: {
        client: { active: true },
        OR: [{ certificateValidUntil: null }, { certificateValidUntil: { gt: new Date() } }],
      },
      select: { clientId: true, client: { select: { state: true } } },
    });
    for (const { clientId, client } of configs) {
      try {
        await nfseAdn.syncClient(clientId);
      } catch (error) {
        console.error(`Busca automática de NFS-e (${clientId}):`, error.message);
      }
      try {
        await nfeDist.syncClient(clientId);
      } catch (error) {
        console.error(`Busca automática de NF-e (${clientId}):`, error.message);
      }
      if (String(client?.state || '').toUpperCase() === 'SP') {
        try {
          await nfceSp.syncClient(clientId);
        } catch (error) {
          console.error(`Busca automática de NFC-e (${clientId}):`, error.message);
        }
      }
    }
    // NF-e emitidas pelos clientes (autXML com o CNPJ do escritório).
    const firms = await prisma.accountingFirm.findMany({ where: { certificatePfxEncrypted: { not: null } }, select: { id: true } });
    for (const { id } of firms) {
      try {
        await nfeDist.syncOffice(id);
      } catch (error) {
        console.error(`Busca automática de NF-e emitidas (${id}):`, error.message);
      }
    }
  }, { timezone: 'America/Cuiaba' });
}

module.exports = { startNfseScheduler };
