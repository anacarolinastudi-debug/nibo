const test = require('node:test');
const assert = require('node:assert/strict');

const cryptoPath = require.resolve('../src/utils/certCrypto');
require.cache[cryptoPath] = { id: cryptoPath, filename: cryptoPath, loaded: true, exports: { decrypt: () => Buffer.from('x'), encrypt: (v) => v, isConfigured: () => true } };
const { syncClient, _private } = require('../src/services/nfceSp.service');

const CNPJ = '11222333000181';
const chave = (n) => `35261211222333000181650010${String(n).padStart(9, '0')}1${String(n).padStart(8, '0')}`.slice(0, 44);

const listResp = (cStat, chaves, dhUlt) => `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg><retNfceListagemChaves xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><tpAmb>1</tpAmb><verAplic>SP</verAplic><dhReq>2026-12-14T10:00:00</dhReq><cStat>${cStat}</cStat><xMotivo>m</xMotivo>${chaves.map((c) => `<chNFCe>${c}</chNFCe>`).join('')}${dhUlt ? `<dhEmisUltNfce>${dhUlt}</dhEmisUltNfce>` : ''}</retNfceListagemChaves></nfeResultMsg></soap:Body></soap:Envelope>`;
const nfe = (c, n, valor) => `<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${c}" versao="4.00"><ide><mod>65</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>2026-12-10T15:30:00-03:00</dhEmi></ide><emit><CNPJ>${CNPJ}</CNPJ></emit><total><ICMSTot><vNF>${valor}</vNF></ICMSTot></total></infNFe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></NFe>`;
const cancelamento = (c) => `<procEventoNFe versao="1.00"><dhInc>2026-12-10T16:00:00-03:00</dhInc><nProt>135260000000002</nProt><evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><infEvento><chNFe>${c}</chNFe><tpEvento>110111</tpEvento></infEvento></evento></procEventoNFe>`;
const downResp = (cStat, c, n, valor, cancelada) => `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg><retNfceDownloadXML xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><tpAmb>1</tpAmb><verAplic>SP</verAplic><dhReq>2026-12-14T10:00:00</dhReq><cStat>${cStat}</cStat><xMotivo>m</xMotivo>${cStat === '200' ? `<proc><nfeProc versao="1.00"><dhInc>2026-12-10T15:30:05-03:00</dhInc><nProt>135260000000001</nProt>${nfe(c, n, valor)}</nfeProc>${cancelada ? cancelamento(c) : ''}</proc>` : ''}</retNfceDownloadXML></nfeResultMsg></soap:Body></soap:Envelope>`;
const WSDL = '<definitions targetNamespace="http://www.portalfiscal.inf.br/nfe/wsdl/NFCeListagemChaves"><binding><operation name="nfceListagemChaves"><soap12:operation soapAction="http://www.portalfiscal.inf.br/nfe/wsdl/NFCeListagemChaves/nfceListagemChaves"/></operation></binding></definitions>';

function fakeDb({ state = 'SP', existentes = [], ultima = null } = {}) {
  const created = [];
  const config = { id: 'cfg', certificatePfxEncrypted: 'e', certificatePassphraseEncrypted: 'e', certificateValidUntil: new Date('2030-01-01') };
  return {
    created,
    config,
    client: { findUnique: async () => ({ id: 'c1', accountingFirmId: 'firm', cnpj: '11.222.333/0001-81', state, nfseConfig: config }) },
    clientNfseConfig: { update: async ({ data }) => Object.assign(config, data) },
    nfceDocument: {
      findFirst: async () => (ultima ? { dataEmissao: ultima } : null),
      findMany: async ({ where }) => existentes.filter((c) => where.chaveAcesso.in.includes(c)).map((c) => ({ chaveAcesso: c })),
      create: async ({ data }) => { created.push(data); return data; },
    },
  };
}
const storage = { saveFile: async ({ originalName }) => `storage:${originalName}` };
const NOW = () => new Date('2026-12-14T13:00:00Z');

test('mensagens seguem o leiaute da nota técnica', () => {
  assert.equal(_private.listagemXml({ inicio: '2026-09-06T10:00' }), '<nfceListagemChaves xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><tpAmb>1</tpAmb><dataHoraInicial>2026-09-06T10:00</dataHoraInicial></nfceListagemChaves>');
  assert.match(_private.downloadXml(chave(1)), /^<nfceDownloadXML xmlns="http:\/\/www\.portalfiscal\.inf\.br\/nfe" versao="1\.00"><tpAmb>1<\/tpAmb><chNFCe>\d{44}<\/chNFCe><\/nfceDownloadXML>$/);
  assert.equal(_private.spDateTime(new Date('2026-12-14T13:05:00Z')), '2026-12-14T10:05');
});

test('lista em partes (101), baixa só as novas e marca a cancelada', async () => {
  _private.resetWsdlCache();
  const db = fakeDb({ existentes: [chave(1)] });
  const calls = [];
  const request = async (url, { body, headers } = {}) => {
    calls.push({ url, body, action: headers?.['Content-Type'] });
    if (url.endsWith('?WSDL')) return { status: 200, text: WSDL };
    if (url.includes('NFCeListagemChaves')) {
      return calls.filter((c) => c.body && c.url.includes('Listagem')).length === 1
        ? { status: 200, text: listResp('101', [chave(1), chave(2)], '2026-12-10T15:30:00') }
        : { status: 200, text: listResp('100', [chave(2), chave(3)]) };
    }
    const c = body.match(/<chNFCe>(\d{44})<\/chNFCe>/)[1];
    return { status: 200, text: downResp('200', c, c === chave(2) ? '12' : '13', c === chave(2) ? '45.90' : '10.00', c === chave(3)) };
  };
  const result = await syncClient('c1', { request, pause: 0, db, storage, now: NOW });

  const listagens = calls.filter((c) => c.body && c.url.includes('Listagem'));
  assert.match(listagens[0].body, /<dataHoraInicial>2026-09-06T10:00<\/dataHoraInicial>/, 'começa no limite de 100 dias');
  assert.match(listagens[1].body, /<dataHoraInicial>2026-12-10T15:30<\/dataHoraInicial>/, 'continua de dhEmisUltNfce');
  assert.match(listagens[0].body, /<nfeDadosMsg xmlns="http:\/\/www\.portalfiscal\.inf\.br\/nfe\/wsdl\/NFCeListagemChaves">/);
  assert.match(listagens[0].action, /action="http:\/\/www\.portalfiscal\.inf\.br\/nfe\/wsdl\/NFCeListagemChaves\/nfceListagemChaves"/);
  assert.equal(result.saved, 2);
  assert.deepEqual(db.created.map((d) => d.chaveAcesso), [chave(2), chave(3)]);
  const n2 = db.created[0];
  assert.equal(n2.numero, '12');
  assert.equal(n2.valorTotal, 45.9);
  assert.equal(n2.protocolo, '135260000000001');
  assert.equal(n2.eventosRef, null);
  assert.equal(db.created[1].cancelada, true);
  assert.ok(db.created[1].eventosRef);
  assert.equal(db.config.nfceLastSyncStatus, 'SUCESSO');
});

test('o XML guardado é a NFC-e assinada original', () => {
  const ret = _private.parseDownload(downResp('200', chave(5), '5', '1.00', false));
  assert.match(ret.nfeXml, /^<NFe xmlns="http:\/\/www\.portalfiscal\.inf\.br\/nfe"><infNFe Id="NFe\d{44}"/);
  assert.match(ret.nfeXml, /<Signature/);
});

test('continua da última NFC-e guardada, um dia antes', async () => {
  _private.resetWsdlCache();
  const db = fakeDb({ ultima: new Date('2026-12-01T12:00:00Z') });
  let body = '';
  const request = async (url, opts = {}) => {
    if (url.endsWith('?WSDL')) return { status: 403, text: '' };
    if (url.includes('Listagem')) { body = opts.body; return { status: 200, text: listResp('107', []) }; }
    throw new Error('não deveria baixar');
  };
  const result = await syncClient('c1', { request, pause: 0, db, storage, now: NOW });
  assert.match(body, /<dataHoraInicial>2026-11-30T09:00<\/dataHoraInicial>/);
  assert.equal(result.saved, 0);
});

test('consumo indevido (656) para e marca a espera', async () => {
  _private.resetWsdlCache();
  const db = fakeDb();
  const request = async (url) => {
    if (url.endsWith('?WSDL')) return { status: 403, text: '' };
    if (url.includes('Listagem')) return { status: 200, text: listResp('100', [chave(7), chave(8)]) };
    return { status: 200, text: downResp('656') };
  };
  const result = await syncClient('c1', { request, pause: 0, db, storage, now: NOW });
  assert.equal(result.saved, 0);
  assert.ok(db.config.nfceNextAllowedAt > NOW());
  assert.match(db.config.nfceLastSyncError, /aguardar/);
});

test('empresa fora de SP recebe explicação', async () => {
  const db = fakeDb({ state: 'MT' });
  await assert.rejects(syncClient('c1', { request: async () => ({}), db, storage, now: NOW }), /só para empresas de São Paulo/);
  assert.equal(db.config.nfceLastSyncStatus, 'ERRO');
});
