// Banco em memória para os testes da precificação por empresa.
const CLIENT_A = '11111111-1111-4111-8111-111111111111';
const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
function fakeDb() {
  const rows = []; let n = 0;
  const apply = (row, data) => { for (const [key, value] of Object.entries(data)) row[key] = value?.increment ? row[key] + value.increment : value; };
  return { rows,
    client: { findFirst: async ({ where }) => (where.id === CLIENT_A && where.accountingFirmId === 'firm-a' ? { id: CLIENT_A } : null) },
    pricingCompany: {
      findMany: async ({ where }) => rows.filter(row => matches(row, where)),
      findFirst: async ({ where }) => rows.find(row => matches(row, where)) || null,
      findUnique: async ({ where }) => { const row = rows.find(item => matches(item, where)); return row ? { ...row } : null; },
      create: async ({ data }) => { const row = { id: `c${++n}`, active: true, version: 0, data: null, clientSavedAt: null, ...data }; rows.push(row); return row; },
      updateMany: async ({ where, data }) => { const found = rows.filter(row => matches(row, where)); found.forEach(row => apply(row, data)); return { count: found.length }; },
      deleteMany: async ({ where }) => { const found = rows.filter(row => matches(row, where)); found.forEach(row => rows.splice(rows.indexOf(row), 1)); return { count: found.length }; },
    } };
}
module.exports = { fakeDb, CLIENT_A };
