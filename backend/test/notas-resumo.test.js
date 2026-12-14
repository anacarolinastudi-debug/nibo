const test = require('node:test');
const assert = require('node:assert/strict');
const { resumoDoMes, arquivosDoCliente, monthRange } = require('../src/services/notasResumo.service');

const db = {
  client: { findMany: async () => [{ id: 'c1', name: 'LOJA', code: '6', cnpj: '1', state: 'SP' }, { id: 'c2', name: 'SERVICOS', code: null, cnpj: '2', state: 'MT' }] },
  nfseDocument: { findMany: async ({ where }) => (where.clientId ? [
    { xmlRef: 's1', papel: 'EMITIDA', tipoDocumento: 'NFSE', chaveAcesso: 'S1', nsu: 1n },
    { xmlRef: 's2', papel: 'EVENTO', tipoDocumento: 'EVENTO', chaveAcesso: 'S1', nsu: 2n },
  ] : [
    { clientId: 'c2', papel: 'EMITIDA', valorServico: 1000, cancelada: false },
    { clientId: 'c2', papel: 'EMITIDA', valorServico: 500, cancelada: true },
    { clientId: 'c2', papel: 'RECEBIDA', valorServico: 200, cancelada: false },
  ]) },
  nfeDocument: { findMany: async ({ where }) => (where.clientId ? [
    { xmlRef: 'e1', tipo: 'NFE', papel: 'EMITIDA', chaveAcesso: 'K1', nsu: 1n },
    { xmlRef: 'e2', tipo: 'EVENTO', papel: 'EVENTO', chaveAcesso: 'K1', nsu: 2n },
  ] : [
    { clientId: 'c1', papel: 'EMITIDA', tipo: 'NFE', valorTotal: 100.1, cancelada: false, chaveAcesso: 'K1' },
    { clientId: 'c1', papel: 'RECEBIDA', tipo: 'RESUMO', valorTotal: 50, cancelada: false, chaveAcesso: 'K2' },
    { clientId: 'c1', papel: 'RECEBIDA', tipo: 'NFE', valorTotal: 30, cancelada: false, chaveAcesso: 'K3' },
    { clientId: 'c1', papel: 'RECEBIDA', tipo: 'RESUMO', valorTotal: 30, cancelada: false, chaveAcesso: 'K3' },
  ]) },
  nfceDocument: { findMany: async ({ where }) => (where.clientId ? [
    { xmlRef: 'n1', chaveAcesso: 'C1', cancelada: false, eventosRef: null },
    { xmlRef: 'n2', chaveAcesso: 'C2', cancelada: true, eventosRef: 'ev2' },
  ] : [
    { clientId: 'c1', valorTotal: 9.9, cancelada: false },
    { clientId: 'c1', valorTotal: 0.2, cancelada: false },
    { clientId: 'c1', valorTotal: 5, cancelada: true },
  ]) },
};

test('mês inválido é recusado', async () => {
  assert.equal(monthRange('2026-13'), null);
  await assert.rejects(resumoDoMes('firm', '11/2026', { db }), /AAAA-MM/);
});

test('resume cada tipo de nota por cliente, sem contar resumo já completo', async () => {
  const { clientes } = await resumoDoMes('firm', '2026-11', { db });
  const loja = clientes.find((c) => c.clientId === 'c1');
  assert.deepEqual(loja.nfeEmitidas, { qtd: 1, valor: 100.1, canceladas: 0 });
  assert.deepEqual(loja.nfeRecebidas, { qtd: 1, valor: 30, canceladas: 0 });
  assert.equal(loja.nfeResumos, 1, 'só o resumo cuja nota completa ainda não chegou');
  assert.deepEqual(loja.nfce, { qtd: 2, valor: 10.1, canceladas: 1 });
  const servicos = clientes.find((c) => c.clientId === 'c2');
  assert.deepEqual(servicos.nfseEmitidas, { qtd: 1, valor: 1000, canceladas: 1 });
  assert.equal(servicos.nfseRecebidas.qtd, 1);
  assert.equal(servicos.total, 3);
  assert.equal(loja.total, 5);
});

test('ZIP do cliente separa NFS-e, NF-e e NFC-e em pastas e conta arquivos sumidos', async () => {
  const storage = { readFile: async (ref) => (ref === 'n1' ? null : Buffer.from(ref)) };
  const { files, faltando } = await arquivosDoCliente({ id: 'c1' }, '2026-11', { db, storage, prefixo: '6 - LOJA/' });
  assert.deepEqual(files.map((f) => f.name), [
    '6 - LOJA/NFS-e/Emitidas/S1.xml',
    '6 - LOJA/NFS-e/Eventos/S1-evento.xml',
    '6 - LOJA/NF-e/Emitidas/K1.xml',
    '6 - LOJA/NF-e/Eventos/K1-evento.xml',
    '6 - LOJA/NFC-e/Canceladas/C2.xml',
    '6 - LOJA/NFC-e/Eventos/C2-eventos.xml',
  ]);
  assert.equal(faltando, 1);
});
