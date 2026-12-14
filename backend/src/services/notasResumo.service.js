// Visão única das notas de cada cliente num mês: NFS-e, NF-e e NFC-e, emitidas e
// recebidas, e um ZIP com tudo separado em pastas.
const prisma = require('../lib/prisma');
const fileStorage = require('./fileStorage.service');

function monthRange(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { gte: new Date(Date.UTC(year, month - 1, 1)), lt: new Date(Date.UTC(year, month, 1)) };
}

const vazio = () => ({ qtd: 0, valor: 0, canceladas: 0 });
const somar = (alvo, valor, cancelada) => {
  if (cancelada) { alvo.canceladas += 1; return; }
  alvo.qtd += 1;
  alvo.valor = Math.round((alvo.valor + Number(valor || 0)) * 100) / 100;
};

function linhaVazia(client) {
  return {
    clientId: client.id,
    nome: client.name,
    codigo: client.code || null,
    cnpj: client.cnpj,
    estado: client.state || null,
    nfseEmitidas: vazio(),
    nfseRecebidas: vazio(),
    nfeEmitidas: vazio(),
    nfeRecebidas: vazio(),
    nfeResumos: 0,
    nfce: vazio(),
  };
}

async function resumoDoMes(firmId, mes, { db = prisma } = {}) {
  const range = monthRange(mes);
  if (!range) throw Object.assign(new Error('Informe o mês no formato AAAA-MM.'), { status: 400 });
  const [clients, nfse, nfe, nfce] = await Promise.all([
    db.client.findMany({ where: { accountingFirmId: firmId, active: true }, select: { id: true, name: true, code: true, cnpj: true, state: true }, orderBy: { name: 'asc' } }),
    db.nfseDocument.findMany({
      where: { accountingFirmId: firmId, papel: { in: ['EMITIDA', 'RECEBIDA'] }, OR: [{ competencia: range }, { competencia: null, dataEmissao: range }] },
      select: { clientId: true, papel: true, valorServico: true, cancelada: true },
    }),
    db.nfeDocument.findMany({
      where: { accountingFirmId: firmId, tipo: { in: ['NFE', 'RESUMO'] }, dataEmissao: range },
      select: { clientId: true, papel: true, tipo: true, valorTotal: true, cancelada: true, chaveAcesso: true },
    }),
    db.nfceDocument.findMany({ where: { accountingFirmId: firmId, dataEmissao: range }, select: { clientId: true, valorTotal: true, cancelada: true } }),
  ]);
  const linhas = new Map(clients.map((client) => [client.id, linhaVazia(client)]));

  for (const doc of nfse) {
    const linha = linhas.get(doc.clientId);
    if (linha) somar(doc.papel === 'EMITIDA' ? linha.nfseEmitidas : linha.nfseRecebidas, doc.valorServico, doc.cancelada);
  }
  // Resumo de NF-e só conta enquanto a nota completa da mesma chave não chegou.
  const completas = new Set(nfe.filter((doc) => doc.tipo === 'NFE').map((doc) => `${doc.clientId}:${doc.chaveAcesso}`));
  for (const doc of nfe) {
    const linha = linhas.get(doc.clientId);
    if (!linha) continue;
    if (doc.tipo === 'RESUMO') {
      if (!completas.has(`${doc.clientId}:${doc.chaveAcesso}`) && !doc.cancelada) linha.nfeResumos += 1;
      continue;
    }
    somar(doc.papel === 'EMITIDA' ? linha.nfeEmitidas : linha.nfeRecebidas, doc.valorTotal, doc.cancelada);
  }
  for (const doc of nfce) {
    const linha = linhas.get(doc.clientId);
    if (linha) somar(linha.nfce, doc.valorTotal, doc.cancelada);
  }

  const lista = [...linhas.values()].map((linha) => ({
    ...linha,
    total: linha.nfseEmitidas.qtd + linha.nfseRecebidas.qtd + linha.nfeEmitidas.qtd + linha.nfeRecebidas.qtd + linha.nfce.qtd
      + linha.nfseEmitidas.canceladas + linha.nfseRecebidas.canceladas + linha.nfeEmitidas.canceladas + linha.nfeRecebidas.canceladas + linha.nfce.canceladas,
  }));
  return { mes, clientes: lista };
}

// Arquivos do mês de um cliente, com as pastas já separadas.
async function arquivosDoCliente(client, mes, { db = prisma, storage = fileStorage, prefixo = '' } = {}) {
  const range = monthRange(mes);
  const [nfse, nfe, nfce] = await Promise.all([
    db.nfseDocument.findMany({ where: { clientId: client.id, OR: [{ competencia: range }, { competencia: null, dataEmissao: range }] }, orderBy: { nsu: 'asc' } }),
    db.nfeDocument.findMany({ where: { clientId: client.id, tipo: { in: ['NFE', 'EVENTO'] }, dataEmissao: range }, orderBy: { nsu: 'asc' } }),
    db.nfceDocument.findMany({ where: { clientId: client.id, dataEmissao: range }, orderBy: { dataEmissao: 'asc' } }),
  ]);
  const files = [];
  const used = new Set();
  let faltando = 0;
  const add = async (ref, name) => {
    const buffer = await storage.readFile(ref);
    if (!buffer) { faltando += 1; return; }
    let finalName = `${prefixo}${name}`;
    for (let n = 2; used.has(finalName); n += 1) finalName = `${prefixo}${name.replace(/\.xml$/, `-${n}.xml`)}`;
    used.add(finalName);
    files.push({ name: finalName, data: buffer });
  };
  const PASTA_NFSE = { EMITIDA: 'Emitidas', RECEBIDA: 'Recebidas', INTERMEDIARIO: 'Intermediario', EVENTO: 'Eventos' };
  for (const doc of nfse) {
    await add(doc.xmlRef, `NFS-e/${PASTA_NFSE[doc.papel] || 'Outros'}/${doc.chaveAcesso || doc.nsu.toString()}${doc.tipoDocumento === 'EVENTO' ? '-evento' : ''}.xml`);
  }
  for (const doc of nfe) {
    const pasta = doc.tipo === 'EVENTO' ? 'Eventos' : { RECEBIDA: 'Recebidas', EMITIDA: 'Emitidas' }[doc.papel] || 'Outras';
    await add(doc.xmlRef, `NF-e/${pasta}/${doc.chaveAcesso || doc.nsu.toString()}${doc.tipo === 'EVENTO' ? '-evento' : ''}.xml`);
  }
  for (const doc of nfce) {
    await add(doc.xmlRef, `NFC-e/${doc.cancelada ? 'Canceladas/' : ''}${doc.chaveAcesso}.xml`);
    if (doc.eventosRef) await add(doc.eventosRef, `NFC-e/Eventos/${doc.chaveAcesso}-eventos.xml`);
  }
  return { files, faltando };
}

const nomeSeguro = (value) => String(value || '').normalize('NFD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, ' ').slice(0, 70);

module.exports = { resumoDoMes, arquivosDoCliente, monthRange, nomeSeguro };
