const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');

// Banco, criptografia e armazenamento simulados.
const prismaPath = require.resolve('../src/lib/prisma');
const cryptoPath = require.resolve('../src/utils/certCrypto');
const storagePath = require.resolve('../src/services/fileStorage.service');
let firm, docs, saved;
const clients = [
  { id: 'c-loja', cnpj: '11.222.333/0001-81', accountingFirmId: 'firm' },
  { id: 'c-outro', cnpj: '44.555.666/0001-99', accountingFirmId: 'firm' },
];
const match = (row, where) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(row[k]) : row[k] === v));
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {
  accountingFirm: { findUnique: async () => ({ ...firm }), update: async ({ data }) => Object.assign(firm, data) },
  client: { findMany: async () => clients },
  nfeDocument: {
    findUnique: async ({ where }) => docs.find((d) => d.clientId === where.clientId_origem_nsu.clientId && d.origem === where.clientId_origem_nsu.origem && d.nsu === where.clientId_origem_nsu.nsu) || null,
    findFirst: async ({ where }) => docs.find((d) => match(d, where)) || null,
    create: async ({ data }) => { docs.push(data); saved.push(data); return data; },
    updateMany: async ({ where, data }) => { docs.filter((d) => match(d, where)).forEach((d) => Object.assign(d, data)); },
  },
} };
require.cache[cryptoPath] = { id: cryptoPath, filename: cryptoPath, loaded: true, exports: { decrypt: () => Buffer.from('x'), encrypt: (v) => v, isConfigured: () => true } };
require.cache[storagePath] = { id: storagePath, filename: storagePath, loaded: true, exports: { saveFile: async ({ originalName }) => `storage:${originalName}`, isRemote: () => true, readFile: async () => null, deleteFile: async () => {} } };

const { syncOffice, _private } = require('../src/services/nfeDist.service');

const ESCRITORIO = '99888777000166';
const LOJA = '11222333000181';
const FILIAL_LOJA = '11222333000262';
const ESTRANHO = '77666555000144';
const chave = (cnpj, n) => `51261${String(1)}${cnpj}55001${String(n).padStart(9, '0')}1${String(n).padStart(8, '0')}`.slice(0, 44).padEnd(44, '0');
const gz = (xml) => zlib.gzipSync(Buffer.from(xml)).toString('base64');
const proc = (k, emit, dest) => `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${k}" versao="4.00"><ide><serie>1</serie><nNF>${k.slice(-6)}</nNF><dhEmi>2026-12-10T10:00:00-04:00</dhEmi></ide><emit><CNPJ>${emit}</CNPJ><xNome>EMITENTE</xNome></emit><dest><CNPJ>${dest}</CNPJ><xNome>CLIENTE FINAL</xNome></dest><total><ICMSTot><vNF>250.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
const cancel = (k) => `<procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><evento><infEvento><chNFe>${k}</chNFe><dhEvento>2026-12-11T09:00:00-04:00</dhEvento><tpEvento>110111</tpEvento></infEvento></evento></procEventoNFe>`;
const resumo = (k) => `<resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><chNFe>${k}</chNFe><CNPJ>${ESTRANHO}</CNPJ><xNome>FORNECEDOR DO ESCRITORIO</xNome><dhEmi>2026-12-01T10:00:00-04:00</dhEmi><vNF>90.00</vNF><cSitNFe>1</cSitNFe></resNFe>`;
const docZip = (nsu, schema, xml) => `<docZip NSU="${String(nsu).padStart(15, '0')}" schema="${schema}">${gz(xml)}</docZip>`;
const resposta = (items, cStat, ult, max) => `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe"><cStat>${cStat}</cStat><xMotivo>x</xMotivo><ultNSU>${ult}</ultNSU><maxNSU>${max}</maxNSU>${items.length ? `<loteDistDFeZip>${items.join('')}</loteDistDFeZip>` : ''}</retDistDFeInt></soap:Body></soap:Envelope>`;

function reset() {
  firm = { id: 'firm', cnpj: '99.888.777/0001-66', state: 'MT', certificatePfxEncrypted: 'enc', certificatePassphraseEncrypted: 'enc', certificateValidUntil: new Date(Date.now() + 86400000), officeNfeLastNsu: 0n };
  docs = [];
  saved = [];
}

test('chave traz o CNPJ do emitente', () => {
  const k = chave(LOJA, 7);
  assert.equal(k.length, 44);
  assert.equal(_private.emitenteDaChave(k), LOJA);
});

test('baixa as NF-e emitidas pelos clientes com o certificado do escritório', async () => {
  reset();
  const kLoja = chave(LOJA, 1);
  const kFilial = chave(FILIAL_LOJA, 2);
  const kEstranha = chave(ESTRANHO, 3);
  const calls = [];
  const post = async (url, action, xml) => {
    calls.push(xml);
    return { status: 200, text: resposta([
      docZip(1, 'procNFe_v4.00.xsd', proc(kLoja, LOJA, '12345678909')),
      docZip(2, 'procNFe_v4.00.xsd', proc(kFilial, FILIAL_LOJA, ESTRANHO)),
      docZip(3, 'procNFe_v4.00.xsd', proc(kEstranha, ESTRANHO, ESCRITORIO)),
      docZip(4, 'resNFe_v1.01.xsd', resumo(chave(ESTRANHO, 4))),
      docZip(5, 'procEventoNFe_v1.00.xsd', cancel(kLoja)),
    ], '138', '000000000000005', '000000000000005') };
  };
  const result = await syncOffice('firm', { post, pause: 0 });

  assert.match(calls[0], new RegExp(`<cUFAutor>51</cUFAutor><CNPJ>${ESCRITORIO}</CNPJ>`));
  assert.equal(result.saved, 3);
  assert.equal(result.ignorados, 2);
  const nota = docs.find((d) => d.chaveAcesso === kLoja && d.tipo === 'NFE');
  assert.equal(nota.clientId, 'c-loja');
  assert.equal(nota.papel, 'EMITIDA');
  assert.equal(nota.origem, 'ESCRITORIO');
  assert.equal(nota.cancelada, true, 'o cancelamento marca a nota');
  assert.equal(docs.find((d) => d.chaveAcesso === kFilial).clientId, 'c-loja', 'filial cai na matriz cadastrada');
  assert.ok(!docs.some((d) => d.chaveAcesso === kEstranha), 'nota de quem não é cliente não é guardada');
  assert.equal(firm.officeNfeLastNsu, 5n);
  assert.equal(firm.officeNfeLastSyncStatus, 'SUCESSO');
  assert.ok(firm.officeNfeNextAllowedAt > new Date(), 'chegou ao fim: espera 1 hora');
});

test('não duplica nota que o cliente já tem pelo próprio certificado', async () => {
  reset();
  const k = chave(LOJA, 9);
  docs.push({ clientId: 'c-loja', origem: 'EMPRESA', nsu: 50n, chaveAcesso: k, tipo: 'NFE' });
  const post = async () => ({ status: 200, text: resposta([docZip(1, 'procNFe_v4.00.xsd', proc(k, '55666777000188', LOJA))], '138', '000000000000001', '000000000000001') });
  const result = await syncOffice('firm', { post, pause: 0 });
  assert.equal(result.saved, 0);
});

test('sem certificado ou sem UF do escritório, explica o que falta', async () => {
  reset();
  firm.certificatePfxEncrypted = null;
  await assert.rejects(syncOffice('firm', { post: async () => ({}) }), /certificado digital \(e-CNPJ\) do escritório/);
  reset();
  firm.state = null;
  await assert.rejects(syncOffice('firm', { post: async () => ({}) }), /estado \(UF\) do escritório/);
});

test('respeita a espera de 1 hora pedida pela SEFAZ', async () => {
  reset();
  firm.officeNfeNextAllowedAt = new Date(Date.now() + 30 * 60000);
  await assert.rejects(syncOffice('firm', { post: async () => ({}) }), /só permite nova consulta/);
});

test('lista por aba traz os eventos das notas daquele lado', async () => {
  const ctrlPath = require.resolve('../src/controllers/nfse.controller');
  delete require.cache[ctrlPath];
  const prisma = require('../src/lib/prisma');
  const rows = [
    { id: 'a', accountingFirmId: 'firm', clientId: 'c-loja', papel: 'EMITIDA', tipo: 'NFE', chaveAcesso: 'K1', nsu: 1n, dataEmissao: new Date('2026-12-10'), valorTotal: null },
    { id: 'b', accountingFirmId: 'firm', clientId: 'c-loja', papel: 'EVENTO', tipo: 'EVENTO', chaveAcesso: 'K1', nsu: 2n, dataEmissao: new Date('2026-12-11'), valorTotal: null },
    { id: 'c', accountingFirmId: 'firm', clientId: 'c-loja', papel: 'RECEBIDA', tipo: 'NFE', chaveAcesso: 'K2', nsu: 3n, dataEmissao: new Date('2026-12-12'), valorTotal: null },
  ];
  let lastWhere;
  prisma.client.findFirst = async () => ({ id: 'c-loja', nfseConfig: null });
  prisma.nfeDocument.findMany = async ({ where }) => {
    lastWhere = where;
    if (where.OR) return rows.filter((r) => where.OR.some((cond) => (cond.papel ? r.papel === cond.papel : r.tipo === 'EVENTO' && cond.chaveAcesso.in.includes(r.chaveAcesso))));
    return rows.filter((r) => r.papel === where.papel && where.tipo.in.includes(r.tipo));
  };
  const { listNfe } = require('../src/controllers/nfse.controller');
  const res = { json(v) { this.body = v; } };
  await listNfe({ params: { clientId: 'c-loja' }, query: { papel: 'EMITIDA' }, user: { accountingFirmId: 'firm' } }, res);
  assert.deepEqual(res.body.map((d) => d.id), ['a', 'b']);
  assert.ok(lastWhere.OR);
});
