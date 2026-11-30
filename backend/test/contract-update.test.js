const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { Prisma } = require('@prisma/client');
const { TEXTOS_PADRAO } = require('../src/services/contractDocument');

const prismaPath = require.resolve('../src/lib/prisma');
let row, written;
require.cache[prismaPath] = { id: prismaPath, filename: prismaPath, loaded: true, exports: {
  contract: {
    findFirst: async ({ where }) => (where.id === row.id && where.accountingFirmId === row.accountingFirmId ? { ...row } : null),
    // Mesma regra do Prisma real: campo JSON opcional não aceita null puro.
    update: async ({ data }) => {
      if (data.textos === null) throw new Error('Argument `textos` must not be null. Use Prisma.DbNull.');
      written = data;
      return { ...row, ...data, textos: data.textos === Prisma.DbNull ? null : data.textos };
    },
  },
} };
const { update } = require('../src/controllers/contracts.controller');

beforeEach(() => {
  written = null;
  row = { id: 'k1', accountingFirmId: 'firm', number: 2, cnpj: '63.515.940/0001-33', contratante: { razaoSocial: 'NATALIA', complemento: null }, startDate: new Date('2026-11-30T12:00:00Z'), monthlyFee: 394, services: ['FISCAL'], textos: null, status: 'ATIVO' };
});

async function call(body) {
  const result = { status: 200 };
  const res = { status(v) { result.status = v; return this; }, json(v) { result.body = v; return this; } };
  await update({ body, params: { id: 'k1' }, user: { accountingFirmId: 'firm' } }, res);
  return result;
}

// O que a tela envia: todas as cláusulas, com o texto padrão quando não foram mexidas.
const telaSemEdicao = () => ({ startDate: '2026-11-30', monthlyFee: 450, services: ['FISCAL'], contratante: { razaoSocial: 'NATALIA', complemento: null, cep: null }, textos: { ...TEXTOS_PADRAO } });

test('salvar só o valor (nenhuma cláusula alterada) funciona', async () => {
  const result = await call(telaSemEdicao());
  assert.equal(result.status, 200);
  assert.equal(written.textos, Prisma.DbNull);
  assert.equal(written.monthlyFee, 450);
  assert.equal(written.contratante.cnpj, '63.515.940/0001-33');
  assert.equal(result.body.textos, null);
});

test('salvar com uma cláusula alterada guarda só ela', async () => {
  const body = telaSemEdicao();
  body.textos.mora = 'Multa de 5%.';
  await call(body);
  assert.deepEqual(written.textos, { mora: 'Multa de 5%.' });
});

test('contrato de outro escritório não é editado', async () => {
  row.accountingFirmId = 'outro';
  assert.equal((await call(telaSemEdicao())).status, 404);
});
