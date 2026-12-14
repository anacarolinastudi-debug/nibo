const test = require('node:test');
const assert = require('node:assert/strict');
const { importFiles, _private } = require('../src/services/nfeImport.service');

const LOJA = '11222333000181';
const FORNECEDOR = '55666777000188';
const ESTRANHO = '77666555000144';
const chave = (cnpj, mod, n) => `5126${'12'}${cnpj}${mod}001${String(n).padStart(9, '0')}1${String(n).padStart(8, '0')}0`.slice(0, 44);
const nfe = (c, mod, emit, dest, n, valor) => `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${c}" versao="4.00"><ide><mod>${mod}</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>2026-11-20T10:00:00-04:00</dhEmi></ide><emit><CNPJ>${emit}</CNPJ><xNome>EMIT</xNome></emit>${dest ? `<dest><CNPJ>${dest}</CNPJ><xNome>DEST</xNome></dest>` : ''}<total><ICMSTot><vNF>${valor}</vNF></ICMSTot></total></infNFe></NFe><protNFe><infProt><chNFe>${c}</chNFe><nProt>151260000000001</nProt></infProt></protNFe></nfeProc>`;
const cancel = (c) => `<procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><evento versao="1.00"><infEvento Id="ID110111${c}01"><CNPJ>${c.slice(6, 20)}</CNPJ><chNFe>${c}</chNFe><dhEvento>2026-11-21T09:00:00-04:00</dhEvento><tpEvento>110111</tpEvento></infEvento></evento></procEventoNFe>`;

function fakeDb() {
  const nfe = [];
  const nfce = [];
  const match = (row, where) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(row[k]) : row[k] === v));
  return {
    nfe,
    nfce,
    client: { findMany: async () => [{ id: 'c-loja', name: 'LOJA', cnpj: '11.222.333/0001-81', accountingFirmId: 'firm' }] },
    nfeDocument: {
      findFirst: async ({ where }) => nfe.find((r) => match(r, where)) || null,
      findUnique: async ({ where }) => nfe.find((r) => r.clientId === where.clientId_origem_nsu.clientId && r.origem === where.clientId_origem_nsu.origem && r.nsu === where.clientId_origem_nsu.nsu) || null,
      create: async ({ data }) => { nfe.push({ ...data, accountingFirmId: data.accountingFirmId }); return data; },
      updateMany: async ({ where, data }) => { nfe.filter((r) => match(r, where)).forEach((r) => Object.assign(r, data)); },
    },
    nfceDocument: {
      findFirst: async ({ where }) => nfce.find((r) => match(r, where)) || null,
      create: async ({ data }) => { nfce.push({ id: `n${nfce.length}`, ...data }); return data; },
      update: async ({ where, data }) => Object.assign(nfce.find((r) => r.id === where.id), data),
    },
  };
}
const storage = { saveFile: async ({ originalName }) => `storage:${originalName}` };
const file = (name, xml) => ({ name, buffer: Buffer.from(xml) });

test('classifica NF-e, NFC-e, evento e o que não serve', () => {
  assert.equal(_private.classify(nfe(chave(LOJA, '55', 1), '55', LOJA, ESTRANHO, 1, '10.00')).tipo, 'NFE');
  assert.equal(_private.classify(nfe(chave(LOJA, '65', 2), '65', LOJA, null, 2, '5.00')).tipo, 'NFCE');
  assert.equal(_private.classify(cancel(chave(LOJA, '55', 1))).tipo, 'EVENTO');
  assert.match(_private.classify('<CompNfse><Nfse/></CompNfse>').motivo, /NFS-e/);
  assert.equal(_private.classify('não é xml').tipo, 'INVALIDO');
});

test('importa por cliente, marca cancelamento e ignora o que não é de cliente', async () => {
  const db = fakeDb();
  const kVenda = chave(LOJA, '55', 1);
  const kCompra = chave(FORNECEDOR, '55', 2);
  const kCupom = chave(LOJA, '65', 3);
  const files = [
    file('cancel.xml', cancel(kVenda)), // vem antes da nota no ZIP: precisa achar a nota mesmo assim
    file('venda.xml', nfe(kVenda, '55', LOJA, ESTRANHO, 1, '100.00')),
    file('compra.xml', nfe(kCompra, '55', FORNECEDOR, LOJA, 2, '50.00')),
    file('cupom.xml', nfe(kCupom, '65', LOJA, null, 3, '9.90')),
    file('cupom-cancel.xml', cancel(kCupom)),
    file('estranha.xml', nfe(chave(ESTRANHO, '55', 4), '55', ESTRANHO, FORNECEDOR, 4, '1.00')),
    file('nfse.xml', '<CompNfse><Nfse/></CompNfse>'),
  ];
  const resumo = await importFiles('firm', files, { db, storage });
  assert.equal(resumo.nfeEmitidas, 1);
  assert.equal(resumo.nfeRecebidas, 1);
  assert.equal(resumo.nfce, 1);
  assert.equal(resumo.eventos, 2);
  assert.equal(resumo.ignorados.length, 2);
  assert.equal(resumo.porCliente['c-loja'].nfeEmitidas, 1);
  const venda = db.nfe.find((r) => r.chaveAcesso === kVenda && r.tipo === 'NFE');
  assert.equal(venda.papel, 'EMITIDA');
  assert.equal(venda.origem, 'IMPORTACAO');
  assert.equal(venda.cancelada, true);
  assert.equal(db.nfe.find((r) => r.chaveAcesso === kCompra).papel, 'RECEBIDA');
  assert.equal(db.nfce[0].cancelada, true);
  assert.equal(db.nfce[0].valorTotal, 9.9);

  const deNovo = await importFiles('firm', files, { db, storage });
  assert.equal(deNovo.nfeEmitidas + deNovo.nfeRecebidas + deNovo.nfce + deNovo.eventos, 0);
  assert.equal(deNovo.repetidos, 5);
});
