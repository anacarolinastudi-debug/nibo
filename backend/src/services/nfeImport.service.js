// Importação de XMLs de NF-e (modelo 55), NFC-e (modelo 65) e eventos, para os casos
// em que a SEFAZ não entrega as notas ao escritório (NFC-e fora de SP, NF-e emitidas
// sem autXML). Cada arquivo é ligado ao cliente pelo CNPJ do emitente ou do destinatário.
const crypto = require('node:crypto');
const { XMLParser } = require('fast-xml-parser');
const prisma = require('../lib/prisma');
const fileStorage = require('./fileStorage.service');

const NS_NFE = 'http://www.portalfiscal.inf.br/nfe';
const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, trimValues: true, processEntities: false });
const onlyDigits = (value) => String(value || '').replace(/\D/g, '');
const root = (value) => onlyDigits(value).slice(0, 8);
const EVENTOS = { 110110: 'Carta de correção', 110111: 'Cancelamento', 110112: 'Cancelamento por substituição' };
const CANCELA = new Set(['110111', '110112']);

function toDate(value) {
  if (!value) return null;
  const date = new Date(String(value).length === 10 ? `${value}T12:00:00-03:00` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Lê um XML e diz o que ele é. Não grava nada.
function classify(text) {
  const xml = String(text || '').replace(/^﻿/, '').trim();
  if (!xml.startsWith('<')) return { tipo: 'INVALIDO', motivo: 'O arquivo não é um XML.' };
  let tree;
  try {
    tree = parser.parse(xml);
  } catch {
    return { tipo: 'INVALIDO', motivo: 'XML com erro de leitura.' };
  }
  const inf = tree.nfeProc?.NFe?.infNFe || tree.NFe?.infNFe;
  if (inf) {
    const chave = onlyDigits(String(inf['@_Id'] || '').replace(/^NFe/, '')) || onlyDigits(tree.nfeProc?.protNFe?.infProt?.chNFe);
    const modelo = String(inf.ide?.mod || chave.slice(20, 22) || '');
    if (!['55', '65'].includes(modelo)) return { tipo: 'INVALIDO', motivo: `Modelo de documento ${modelo || 'desconhecido'} não suportado.` };
    return {
      tipo: modelo === '65' ? 'NFCE' : 'NFE',
      chave,
      completa: Boolean(tree.nfeProc),
      numero: inf.ide?.nNF ? String(inf.ide.nNF) : null,
      serie: inf.ide?.serie !== undefined ? String(inf.ide.serie) : null,
      dataEmissao: toDate(inf.ide?.dhEmi || inf.ide?.dEmi),
      valorTotal: inf.total?.ICMSTot?.vNF !== undefined ? Number(inf.total.ICMSTot.vNF) : null,
      emitenteDoc: onlyDigits(inf.emit?.CNPJ || inf.emit?.CPF) || null,
      emitenteNome: inf.emit?.xNome || null,
      destinatarioDoc: onlyDigits(inf.dest?.CNPJ || inf.dest?.CPF) || null,
      destinatarioNome: inf.dest?.xNome || null,
      protocolo: tree.nfeProc?.protNFe?.infProt?.nProt ? String(tree.nfeProc.protNFe.infProt.nProt) : null,
      xml,
    };
  }
  const evento = tree.procEventoNFe?.evento?.infEvento || tree.evento?.infEvento;
  if (evento) {
    const codigo = String(evento.tpEvento || '');
    const chave = onlyDigits(evento.chNFe);
    return {
      tipo: 'EVENTO',
      chave,
      modelo: chave.slice(20, 22),
      codigo,
      cancela: CANCELA.has(codigo),
      descricao: EVENTOS[codigo] || evento.detEvento?.descEvento || `Evento ${codigo}`,
      dataEmissao: toDate(evento.dhEvento),
      autorDoc: onlyDigits(evento.CNPJ || evento.CPF) || null,
      xml,
    };
  }
  if (tree.CompNfse || tree.NFSe || tree.ConsultarNfseResposta || tree.Nfse) {
    return { tipo: 'INVALIDO', motivo: 'NFS-e: essas já vêm automaticamente pelo Ambiente Nacional.' };
  }
  if (tree.resNFe) return { tipo: 'INVALIDO', motivo: 'Resumo de NF-e não é a nota completa.' };
  return { tipo: 'INVALIDO', motivo: 'Não é NF-e, NFC-e nem evento de NF-e.' };
}

function clientMatcher(clients) {
  const byDoc = new Map();
  const byRoot = new Map();
  for (const client of clients) {
    const digits = onlyDigits(client.cnpj);
    if (digits.length !== 14 && digits.length !== 11) continue;
    byDoc.set(digits, client);
    if (digits.length === 14) byRoot.set(root(digits), [...(byRoot.get(root(digits)) || []), client]);
  }
  return (document) => {
    const digits = onlyDigits(document);
    if (!digits) return null;
    if (byDoc.has(digits)) return byDoc.get(digits);
    const same = digits.length === 14 ? byRoot.get(root(digits)) || [] : [];
    return same.length === 1 ? same[0] : null;
  };
}

// Número de controle para a coluna NSU (única por cliente e origem) a partir da chave.
function pseudoNsu(chave, sufixo = '') {
  const hex = crypto.createHash('sha1').update(`${chave}:${sufixo}`).digest('hex').slice(0, 13);
  return BigInt(`0x${hex}`);
}

async function importFiles(firmId, files, { db = prisma, storage = fileStorage } = {}) {
  const clients = await db.client.findMany({ where: { accountingFirmId: firmId }, select: { id: true, name: true, cnpj: true, accountingFirmId: true } });
  const matchClient = clientMatcher(clients);
  const resumo = { nfeEmitidas: 0, nfeRecebidas: 0, nfce: 0, eventos: 0, repetidos: 0, ignorados: [], porCliente: {} };
  const contar = (client, campo) => {
    const item = resumo.porCliente[client.id] || (resumo.porCliente[client.id] = { cliente: client.name, nfeEmitidas: 0, nfeRecebidas: 0, nfce: 0, eventos: 0 });
    item[campo] += 1;
    resumo[campo] += 1;
  };
  const ignorar = (nome, motivo) => resumo.ignorados.push({ arquivo: nome, motivo });

  // Notas antes de eventos, para o cancelamento achar a nota do mesmo lote.
  const lidos = files.map((file) => ({ nome: file.name, info: classify(file.buffer.toString('utf8')) }));
  lidos.sort((a, b) => Number(a.info.tipo === 'EVENTO') - Number(b.info.tipo === 'EVENTO'));

  for (const { nome, info } of lidos) {
    if (info.tipo === 'INVALIDO') { ignorar(nome, info.motivo); continue; }
    if (!info.chave || info.chave.length !== 44) { ignorar(nome, 'Chave de acesso não encontrada.'); continue; }

    if (info.tipo === 'NFCE') {
      const client = matchClient(info.emitenteDoc);
      if (!client) { ignorar(nome, `Emitente ${info.emitenteDoc || '?'} não é cliente cadastrado.`); continue; }
      if (await db.nfceDocument.findFirst({ where: { clientId: client.id, chaveAcesso: info.chave }, select: { id: true } })) { resumo.repetidos += 1; continue; }
      const xmlRef = await storage.saveFile({ buffer: Buffer.from(info.xml, 'utf8'), originalName: `${info.chave}.xml`, mimeType: 'application/xml', folder: `nfce/${firmId}/${client.id}` });
      await db.nfceDocument.create({
        data: {
          accountingFirmId: firmId, clientId: client.id, chaveAcesso: info.chave, numero: info.numero, serie: info.serie,
          dataEmissao: info.dataEmissao, valorTotal: info.valorTotal, destinatarioDoc: info.destinatarioDoc, protocolo: info.protocolo,
          origem: 'IMPORTACAO', xmlRef,
        },
      });
      contar(client, 'nfce');
      continue;
    }

    if (info.tipo === 'NFE') {
      const emitente = matchClient(info.emitenteDoc);
      const destinatario = matchClient(info.destinatarioDoc);
      const client = emitente || destinatario;
      if (!client) { ignorar(nome, 'Nem o emitente nem o destinatário são clientes cadastrados.'); continue; }
      const papel = emitente ? 'EMITIDA' : 'RECEBIDA';
      if (await db.nfeDocument.findFirst({ where: { clientId: client.id, chaveAcesso: info.chave, tipo: 'NFE' }, select: { id: true } })) { resumo.repetidos += 1; continue; }
      const xmlRef = await storage.saveFile({ buffer: Buffer.from(info.xml, 'utf8'), originalName: `${info.chave}.xml`, mimeType: 'application/xml', folder: `nfe/${firmId}/${client.id}` });
      await db.nfeDocument.create({
        data: {
          accountingFirmId: firmId, clientId: client.id, origem: 'IMPORTACAO', nsu: pseudoNsu(info.chave), chaveAcesso: info.chave,
          tipo: 'NFE', papel, numero: info.numero, serie: info.serie, dataEmissao: info.dataEmissao, valorTotal: info.valorTotal,
          emitenteDoc: info.emitenteDoc, emitenteNome: info.emitenteNome, destinatarioDoc: info.destinatarioDoc, destinatarioNome: info.destinatarioNome,
          xmlRef,
        },
      });
      contar(client, papel === 'EMITIDA' ? 'nfeEmitidas' : 'nfeRecebidas');
      continue;
    }

    // Evento: liga à nota já guardada (NF-e ou NFC-e); se não houver, pelo CNPJ da chave.
    const emitenteDaChave = info.chave.slice(6, 20);
    if (info.modelo === '65') {
      const nota = await db.nfceDocument.findFirst({ where: { accountingFirmId: firmId, chaveAcesso: info.chave } });
      if (!nota) { ignorar(nome, 'Evento de NFC-e cuja nota ainda não está no sistema. Importe a nota junto.'); continue; }
      if (nota.eventosRef) { resumo.repetidos += 1; continue; }
      const eventosRef = await storage.saveFile({ buffer: Buffer.from(`<eventos xmlns="${NS_NFE}">${info.xml.replace(/^<\?xml[^>]*\?>/, '')}</eventos>`, 'utf8'), originalName: `${info.chave}-eventos.xml`, mimeType: 'application/xml', folder: `nfce/${firmId}/${nota.clientId}` });
      await db.nfceDocument.update({ where: { id: nota.id }, data: { eventosRef, ...(info.cancela ? { cancelada: true } : {}) } });
      contar(clients.find((c) => c.id === nota.clientId) || { id: nota.clientId, name: '' }, 'eventos');
      continue;
    }
    const nota = await db.nfeDocument.findFirst({ where: { accountingFirmId: firmId, chaveAcesso: info.chave, tipo: { in: ['NFE', 'RESUMO'] } }, select: { clientId: true } });
    const client = (nota && clients.find((c) => c.id === nota.clientId)) || matchClient(emitenteDaChave);
    if (!client) { ignorar(nome, 'Evento de NF-e que não é de cliente cadastrado.'); continue; }
    const nsu = pseudoNsu(info.chave, `${info.codigo}:${info.dataEmissao?.toISOString() || ''}`);
    if (await db.nfeDocument.findUnique({ where: { clientId_origem_nsu: { clientId: client.id, origem: 'IMPORTACAO', nsu } } })) { resumo.repetidos += 1; continue; }
    const xmlRef = await storage.saveFile({ buffer: Buffer.from(info.xml, 'utf8'), originalName: `${info.chave}-evento.xml`, mimeType: 'application/xml', folder: `nfe/${firmId}/${client.id}` });
    await db.nfeDocument.create({
      data: {
        accountingFirmId: firmId, clientId: client.id, origem: 'IMPORTACAO', nsu, chaveAcesso: info.chave, tipo: 'EVENTO', papel: 'EVENTO',
        dataEmissao: info.dataEmissao, eventoDescricao: info.descricao, xmlRef,
      },
    });
    if (info.cancela) await db.nfeDocument.updateMany({ where: { clientId: client.id, chaveAcesso: info.chave, tipo: { in: ['NFE', 'RESUMO'] } }, data: { cancelada: true, ciencia: null } });
    contar(client, 'eventos');
  }
  return resumo;
}

module.exports = { importFiles, _private: { classify, pseudoNsu, clientMatcher } };
