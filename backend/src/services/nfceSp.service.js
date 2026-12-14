// NFC-e (modelo 65) emitidas pelo cliente, pelos "Serviços de Apoio à Escrituração
// da NFC-e" da SEFAZ-SP (Nota Técnica 2026, versão 1.00):
// - NFCeListagemChaves: chaves das NFC-e do CNPJ do certificado num período (até 2000
//   por consulta; cStat 101 = lista incompleta, continuar a partir de dhEmisUltNfce).
// - NFCeDownloadXML: XML da NFC-e e eventos, pela chave.
// Só o e-CNPJ do próprio contribuinte é aceito. Limite: últimos 100 dias e um número
// de consultas por minuto por IP (excesso = 656, consumo indevido).
const https = require('node:https');
const tls = require('node:tls');
const fs = require('node:fs');
const path = require('node:path');
const { XMLParser } = require('fast-xml-parser');
const prisma = require('../lib/prisma');
const certCrypto = require('../utils/certCrypto');
const fileStorage = require('./fileStorage.service');
const { assertPermanentStorage } = require('./nfseAdn.service');

const BASE = process.env.NFCE_SP_BASE_URL || 'https://nfce.fazenda.sp.gov.br/ws';
const TP_AMB = process.env.NFCE_SP_TP_AMB || '1';
const NS_NFE = 'http://www.portalfiscal.inf.br/nfe';
const UMA_HORA = 60 * 60 * 1000;
const DIAS_LIMITE = 99; // a SEFAZ aceita até 100 dias para trás; 1 dia de folga
const MAX_LISTAGENS = 20;
const MAX_DOWNLOADS = 400;
const PAUSA_MS = 1200;

const SERVICOS = {
  listagem: { nome: 'NFCeListagemChaves', operacao: 'nfceListagemChaves' },
  download: { nome: 'NFCeDownloadXML', operacao: 'nfceDownloadXML' },
};

// O certificado TLS da SEFAZ-SP é da ICP-Brasil (AC SOLUTI SSL EV G4 → Autoridade
// Certificadora Raiz Brasileira v10), que não vem na lista padrão do Node. A raiz
// oficial (ITI, SHA-256 6E:0B:FF:06:...:89:F6) é somada às raízes padrão só aqui.
const ICP_BRASIL_V10 = fs.readFileSync(path.join(__dirname, '..', 'certs', 'icp-brasil-raiz-v10.pem'), 'utf8');
const TRUSTED_CA = [...tls.rootCertificates, ICP_BRASIL_V10];

const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, trimValues: true });
const onlyDigits = (value) => String(value || '').replace(/\D/g, '');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findKey(node, key) {
  if (!node || typeof node !== 'object') return undefined;
  if (Object.prototype.hasOwnProperty.call(node, key)) return node[key];
  for (const value of Object.values(node)) {
    const found = findKey(value, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

// Data e hora de Brasília no formato pedido pela SEFAZ-SP: AAAA-MM-DDThh:mm
function spDateTime(date) {
  const local = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

// ---------- HTTP / SOAP ----------

function httpsOnce(url, { method = 'GET', body, headers = {}, pfx, passphrase, tls12 = false }) {
  return new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(body, 'utf8') : null;
    const req = https.request(url, {
      method,
      pfx,
      passphrase,
      ca: TRUSTED_CA,
      ...(tls12 ? { maxVersion: 'TLSv1.2' } : {}),
      timeout: 60000,
      headers: { ...headers, ...(payload ? { 'Content-Length': payload.length } : {}) },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('A SEFAZ-SP não respondeu em 60 segundos.')));
    req.on('error', (error) => {
      if (/mac verify|bad decrypt|PKCS12/i.test(error.message)) reject(new Error('Não foi possível abrir o certificado da empresa. Envie o .pfx novamente com a senha correta.'));
      else reject(error);
    });
    if (payload) req.end(payload); else req.end();
  });
}

// A SEFAZ-SP corta conexões em TLS 1.3 (ECONNRESET): usa TLS 1.2. Se mesmo assim
// cortar, testa a conexão sem certificado para dizer se o bloqueio é do endereço do servidor.
let preferTls12 = true;
async function httpsRequest(url, options) {
  try {
    return await httpsOnce(url, { ...options, tls12: preferTls12 });
  } catch (error) {
    if (!/ECONNRESET|socket hang up/i.test(`${error.code} ${error.message}`)) throw error;
    if (!preferTls12) {
      try {
        const res = await httpsOnce(url, { ...options, tls12: true });
        preferTls12 = true;
        return res;
      } catch {
        // segue para o diagnóstico
      }
    }
    let semCertificado;
    try {
      const probe = await httpsOnce(url, { method: 'GET' });
      semCertificado = `sem certificado a SEFAZ-SP responde (HTTP ${probe.status})`;
    } catch (probeError) {
      semCertificado = `nem sem certificado a SEFAZ-SP aceita a conexão (${probeError.code || probeError.message})`;
    }
    throw new Error(`A SEFAZ-SP cortou a conexão (${error.code || error.message}); ${semCertificado}. Se ela recusa até sem certificado, o bloqueio é do endereço do servidor (fora do Brasil).`);
  }
}

// O endereço lógico (namespace) e a ação SOAP só aparecem no WSDL, que exige o
// certificado. Lê uma vez por serviço; se não conseguir, usa o padrão do MOC.
const wsdlCache = new Map();
async function descobrirServico(servico, cert, request) {
  if (wsdlCache.has(servico.nome)) return wsdlCache.get(servico.nome);
  const padrao = {
    namespace: `http://www.portalfiscal.inf.br/nfe/wsdl/${servico.nome}`,
    action: `http://www.portalfiscal.inf.br/nfe/wsdl/${servico.nome}/${servico.operacao}`,
  };
  try {
    const res = await request(`${BASE}/${servico.nome}.asmx?WSDL`, { ...cert });
    if (res.status === 200) {
      const namespace = (res.text.match(/targetNamespace="([^"]+)"/) || [])[1];
      const actions = [...res.text.matchAll(/soapAction="([^"]+)"/g)].map((m) => m[1]);
      const action = actions.find((a) => a.toLowerCase().endsWith(servico.operacao.toLowerCase())) || actions[0];
      const found = { namespace: namespace || padrao.namespace, action: action || padrao.action, fromWsdl: Boolean(namespace) };
      wsdlCache.set(servico.nome, found);
      return found;
    }
  } catch {
    // segue com o padrão
  }
  return padrao;
}

function envelope(namespace, dados) {
  return '<?xml version="1.0" encoding="utf-8"?>'
    + '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">'
    + `<soap12:Body><nfeDadosMsg xmlns="${namespace}">${dados}</nfeDadosMsg></soap12:Body></soap12:Envelope>`;
}

function listagemXml({ inicio, fim }) {
  return `<nfceListagemChaves xmlns="${NS_NFE}" versao="1.00"><tpAmb>${TP_AMB}</tpAmb><dataHoraInicial>${inicio}</dataHoraInicial>`
    + `${fim ? `<dataHoraFinal>${fim}</dataHoraFinal>` : ''}</nfceListagemChaves>`;
}

function downloadXml(chave) {
  return `<nfceDownloadXML xmlns="${NS_NFE}" versao="1.00"><tpAmb>${TP_AMB}</tpAmb><chNFCe>${chave}</chNFCe></nfceDownloadXML>`;
}

async function chamar(servico, dados, cert, request) {
  const info = await descobrirServico(servico, cert, request);
  const res = await request(`${BASE}/${servico.nome}.asmx`, {
    method: 'POST',
    body: envelope(info.namespace, dados),
    headers: { 'Content-Type': `application/soap+xml; charset=utf-8; action="${info.action}"` },
    ...cert,
  });
  if (res.status === 403) throw new Error('A SEFAZ-SP recusou o certificado (HTTP 403). Confira se é o e-CNPJ da própria empresa e se está válido.');
  return res;
}

function trecho(text) {
  return String(text || '').replace(/\s+/g, ' ').slice(0, 500);
}

function parseListagem(text) {
  const ret = findKey(parser.parse(text), 'retNfceListagemChaves');
  if (!ret) throw new Error(`Resposta inesperada da SEFAZ-SP na listagem de NFC-e. Trecho: ${trecho(text)}`);
  let chaves = ret.chNFCe || [];
  if (!Array.isArray(chaves)) chaves = [chaves];
  return {
    cStat: String(ret.cStat || ''),
    xMotivo: String(ret.xMotivo || ''),
    chaves: chaves.map((item) => String(item).trim()).filter((item) => item.length === 44),
    dhEmisUltNfce: ret.dhEmisUltNfce ? String(ret.dhEmisUltNfce) : null,
  };
}

// Extrai a NFC-e (elemento NFe assinado) e os eventos do retorno do download.
function parseDownload(text) {
  const tree = parser.parse(text);
  const ret = findKey(tree, 'retNfceDownloadXML');
  if (!ret) throw new Error(`Resposta inesperada da SEFAZ-SP no download de NFC-e. Trecho: ${trecho(text)}`);
  const result = { cStat: String(ret.cStat || ''), xMotivo: String(ret.xMotivo || '') };
  if (result.cStat !== '200') return result;
  const raw = String(text);
  const nfe = (raw.match(/<(?:[\w-]+:)?NFe\b[\s\S]*?<\/(?:[\w-]+:)?NFe>/) || [])[0] || null;
  const eventos = [...raw.matchAll(/<(?:[\w-]+:)?procEventoNFe\b[\s\S]*?<\/(?:[\w-]+:)?procEventoNFe>/g)].map((m) => m[0]);
  const proc = ret.proc || {};
  const nfeProc = proc.nfeProc || {};
  const inf = nfeProc.NFe?.infNFe || {};
  let procEventos = proc.procEventoNFe || [];
  if (!Array.isArray(procEventos)) procEventos = [procEventos];
  const cancelada = procEventos.some((ev) => ['110111', '110112'].includes(String(ev?.evento?.infEvento?.tpEvento || '')));
  return {
    ...result,
    nfeXml: nfe && !/xmlns=/.test(nfe.slice(0, 200)) ? nfe.replace(/^<((?:[\w-]+:)?NFe)\b/, `<$1 xmlns="${NS_NFE}"`) : nfe,
    eventosXml: eventos,
    numero: inf.ide?.nNF ? String(inf.ide.nNF) : null,
    serie: inf.ide?.serie !== undefined ? String(inf.ide.serie) : null,
    dataEmissao: inf.ide?.dhEmi ? new Date(inf.ide.dhEmi) : null,
    valorTotal: inf.total?.ICMSTot?.vNF !== undefined ? Number(inf.total.ICMSTot.vNF) : null,
    destinatarioDoc: onlyDigits(inf.dest?.CNPJ || inf.dest?.CPF) || null,
    protocolo: nfeProc.nProt ? String(nfeProc.nProt) : null,
    cancelada,
  };
}

// ---------- Rotina por cliente ----------

const running = new Set();

async function syncClient(clientId, { request = httpsRequest, pause = PAUSA_MS, force = false, db = prisma, storage = fileStorage, now = () => new Date() } = {}) {
  assertPermanentStorage();
  if (running.has(clientId)) throw Object.assign(new Error('A busca de NFC-e deste cliente já está em andamento.'), { status: 409 });
  running.add(clientId);
  const client = await db.client.findUnique({ where: { id: clientId }, include: { nfseConfig: true } });
  try {
    const config = client?.nfseConfig;
    if (!config) throw Object.assign(new Error('Cadastre o certificado digital da empresa antes de buscar as notas.'), { status: 400 });
    if (String(client.state || '').toUpperCase() !== 'SP') {
      throw Object.assign(new Error('A busca automática de NFC-e existe só para empresas de São Paulo (serviço da SEFAZ-SP). Confira o estado no cadastro do cliente.'), { status: 400 });
    }
    if (config.certificateValidUntil && config.certificateValidUntil < now()) {
      throw Object.assign(new Error('O certificado digital desta empresa está vencido. Envie o certificado novo.'), { status: 400 });
    }
    if (onlyDigits(client.cnpj).length !== 14) throw Object.assign(new Error('A busca de NFC-e exige o CNPJ da empresa no cadastro.'), { status: 400 });
    if (!force && config.nfceNextAllowedAt && config.nfceNextAllowedAt > now()) {
      const hora = config.nfceNextAllowedAt.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
      throw Object.assign(new Error(`A SEFAZ-SP só permite nova consulta desta empresa a partir das ${hora} (horário de Brasília).`), { status: 429 });
    }

    await db.clientNfseConfig.update({ where: { id: config.id }, data: { nfceLastSyncStatus: 'EM_ANDAMENTO', nfceLastSyncError: null } });
    const cert = {
      pfx: certCrypto.decrypt(config.certificatePfxEncrypted),
      passphrase: certCrypto.decrypt(config.certificatePassphraseEncrypted).toString('utf8'),
    };

    // Começa um dia antes da última NFC-e guardada (pega as que chegaram atrasadas),
    // nunca antes do limite de 100 dias da SEFAZ.
    const limite = new Date(now().getTime() - DIAS_LIMITE * 24 * UMA_HORA);
    const ultima = await db.nfceDocument.findFirst({ where: { clientId }, orderBy: { dataEmissao: 'desc' }, select: { dataEmissao: true } });
    let inicio = ultima?.dataEmissao ? new Date(Math.max(ultima.dataEmissao.getTime() - 24 * UMA_HORA, limite.getTime())) : limite;

    const chaves = new Set();
    let nextAllowedAt = null;
    let aviso = '';
    let ultimaResposta = '';
    for (let i = 0; i < MAX_LISTAGENS; i += 1) {
      const res = await chamar(SERVICOS.listagem, listagemXml({ inicio: spDateTime(inicio) }), cert, request);
      const ret = parseListagem(res.text);
      ultimaResposta = `SEFAZ-SP ${ret.cStat} - ${ret.xMotivo}`;
      ret.chaves.forEach((chave) => chaves.add(chave));
      if (ret.cStat === '656') { nextAllowedAt = new Date(now().getTime() + UMA_HORA); aviso = 'A SEFAZ-SP pediu para aguardar (consumo indevido). A próxima busca continua.'; break; }
      if (ret.cStat === '104' && i === 0) { inicio = new Date(limite.getTime() + 24 * UMA_HORA); continue; }
      if (ret.cStat === '100' || ret.cStat === '107') break;
      if (ret.cStat === '101' && ret.dhEmisUltNfce) {
        const proximo = new Date(`${ret.dhEmisUltNfce.slice(0, 16)}:00-03:00`);
        if (!(proximo > inicio)) break; // proteção contra laço
        inicio = proximo;
        if (pause) await sleep(pause);
        continue;
      }
      throw new Error(`A SEFAZ-SP respondeu ${ret.cStat} - ${ret.xMotivo}`);
    }

    const existentes = new Set((await db.nfceDocument.findMany({ where: { clientId, chaveAcesso: { in: [...chaves] } }, select: { chaveAcesso: true } })).map((row) => row.chaveAcesso));
    const novas = [...chaves].filter((chave) => !existentes.has(chave));
    let saved = 0;
    let falhas = 0;
    for (const chave of novas.slice(0, MAX_DOWNLOADS)) {
      if (nextAllowedAt) break;
      if (pause) await sleep(pause);
      const res = await chamar(SERVICOS.download, downloadXml(chave), cert, request);
      const ret = parseDownload(res.text);
      if (ret.cStat === '656') { nextAllowedAt = new Date(now().getTime() + UMA_HORA); aviso = 'A SEFAZ-SP pediu para aguardar (consumo indevido). As NFC-e restantes vêm na próxima busca.'; break; }
      if (ret.cStat !== '200' || !ret.nfeXml) { falhas += 1; ultimaResposta = `SEFAZ-SP ${ret.cStat} - ${ret.xMotivo} (chave ${chave})`; continue; }
      const folder = `nfce/${client.accountingFirmId}/${client.id}`;
      const xmlRef = await storage.saveFile({ buffer: Buffer.from(ret.nfeXml, 'utf8'), originalName: `${chave}.xml`, mimeType: 'application/xml', folder });
      const eventosRef = ret.eventosXml.length
        ? await storage.saveFile({ buffer: Buffer.from(`<eventos xmlns="${NS_NFE}">${ret.eventosXml.join('')}</eventos>`, 'utf8'), originalName: `${chave}-eventos.xml`, mimeType: 'application/xml', folder })
        : null;
      await db.nfceDocument.create({
        data: {
          accountingFirmId: client.accountingFirmId,
          clientId: client.id,
          chaveAcesso: chave,
          numero: ret.numero,
          serie: ret.serie,
          dataEmissao: ret.dataEmissao,
          valorTotal: ret.valorTotal,
          destinatarioDoc: ret.destinatarioDoc,
          protocolo: ret.protocolo,
          cancelada: ret.cancelada,
          xmlRef,
          eventosRef,
        },
      });
      saved += 1;
    }
    const restantes = Math.max(novas.length - saved - falhas, 0);

    const mensagem = [
      saved ? `${saved} NFC-e nova(s).` : 'Sem NFC-e novas.',
      restantes ? `${restantes} ainda para baixar na próxima busca.` : '',
      falhas ? `${falhas} não puderam ser baixadas.` : '',
      aviso,
    ].filter(Boolean).join(' ');
    await db.clientNfseConfig.update({
      where: { id: config.id },
      data: {
        nfceLastSyncAt: now(),
        nfceLastSyncStatus: 'SUCESSO',
        nfceLastSyncError: [mensagem, ultimaResposta].filter(Boolean).join(' | '),
        nfceLastSyncCount: saved,
        nfceNextAllowedAt: nextAllowedAt,
      },
    });
    return { saved, restantes, falhas, message: mensagem };
  } catch (error) {
    if (client?.nfseConfig) {
      await db.clientNfseConfig.update({
        where: { id: client.nfseConfig.id },
        data: { nfceLastSyncAt: now(), nfceLastSyncStatus: 'ERRO', nfceLastSyncError: String(error.message).slice(0, 1000) },
      }).catch(() => {});
    }
    throw error;
  } finally {
    running.delete(clientId);
  }
}

module.exports = {
  syncClient,
  isRunning: (clientId) => running.has(clientId),
  _private: { listagemXml, downloadXml, envelope, parseListagem, parseDownload, spDateTime, descobrirServico, resetWsdlCache: () => wsdlCache.clear() },
};
