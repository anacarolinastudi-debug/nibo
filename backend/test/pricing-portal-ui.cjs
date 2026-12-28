// Fluxo completo no navegador: escritório cadastra, cliente preenche pelo link e os dados ficam salvos.
require('express-async-errors');
process.env.JWT_SECRET ||= 'segredo-de-teste-precificacao';
const { chromium } = require('playwright');
const express = require('express'), jwt = require('jsonwebtoken'), path = require('node:path'), fs = require('node:fs');
const assert = require('node:assert/strict');
const parsePdf = require('pdf-parse');
const { fakeDb, CLIENT_A } = require('./pricing-fake-db.cjs');
const { createStaffRouter, createClientRouter } = require('../src/routes/pricing.routes');
async function main() {
  const dist = path.resolve(__dirname, '../../frontend/dist');
  const output = path.resolve(__dirname, '../../tmp/precificacao'); fs.mkdirSync(output, { recursive: true });
  const db = fakeDb(), app = express(); let failSaves = false;
  const user = { id: 'u1', name: 'Ana', role: 'ADMIN', accountingFirmId: 'firm-a', modules: ['obrigacoes', 'precificacao', 'configuracoes'] };
  app.use(express.json());
  app.get('/api/auth/me', (req, res) => res.json(user));
  app.get('/api/clients', (req, res) => res.json([{ id: CLIENT_A, name: 'Loja da Maria', taxRegime: 'LUCRO_PRESUMIDO', active: true }]));
  app.use('/api/pricing', createStaffRouter({ db }));
  app.use('/api/public/pricing', (req, res, next) => failSaves && req.method === 'PUT' ? res.status(500).json({ error: 'Erro interno do servidor.' }) : next(), createClientRouter({ db }));
  app.use('/api', (req, res) => res.json([]));
  app.use(express.static(dist)); app.use((req, res) => res.sendFile(path.join(dist, 'index.html')));
  app.use((error, req, res, next) => res.status(error.status || 500).json({ error: error.message }));
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const errors = [];
    const open = async viewport => {
      const context = await browser.newContext({ viewport, acceptDownloads: true });
      // O build usa http://localhost:4000/api: encaminha para o servidor deste teste.
      await context.route('http://localhost:4000/api/**', async route => route.fulfill({ response: await route.fetch({ url: route.request().url().replace('http://localhost:4000', origin) }) }));
      const page = await context.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message)); return page;
    };
    const office = await open({ width: 1440, height: 900 });
    await office.goto(origin + '/login');
    await office.evaluate(([token, data]) => { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(data)); }, [jwt.sign({ sub: 'u1', role: 'ADMIN', accountingFirmId: 'firm-a' }, process.env.JWT_SECRET), user]);
    await office.goto(origin + '/precificacao');
    await office.getByText('Nenhuma empresa cadastrada ainda.').waitFor();
    assert.ok(await office.getByRole('link', { name: 'Precificação' }).isVisible());
    await office.getByRole('button', { name: 'Nova empresa' }).click();
    await office.getByLabel('Cliente do escritório').selectOption(CLIENT_A);
    assert.equal(await office.getByLabel('Nome da empresa').inputValue(), 'Loja da Maria');
    assert.equal(await office.getByLabel('Regime de tributação').inputValue(), 'presumido');
    await office.getByLabel('Tipo de atividade').selectOption('commerce');
    await office.getByLabel(/Alíquota de ICMS/).fill('18');
    await office.screenshot({ path: path.join(output, 'escritorio-cadastro.png') });
    await office.getByRole('button', { name: 'Salvar' }).click();
    await office.getByText('Ainda não preencheu').waitFor();
    const link = await office.getByRole('link', { name: 'Abrir Loja da Maria' }).getAttribute('href');

    const client = await open({ width: 390, height: 844 });
    const status = () => client.getByTestId('save-status');
    await client.goto(link);
    await client.getByRole('heading', { name: 'Loja da Maria', exact: true }).waitFor();
    assert.equal(await client.getByText(/Configurado pela sua contabilidade|\bIA\b/).count(), 0);
    assert.equal(await client.getByRole('combobox').count(), 0, 'cliente não altera os tributos');
    assert.equal(await client.getByRole('button', { name: 'Limpar dados' }).count(), 0);
    await client.waitForTimeout(1200); assert.equal(db.rows[0].version, 0, 'abrir a página não grava nada');
    await client.getByRole('spinbutton', { name: /^Faturamento médio/ }).fill('20000');
    await client.getByRole('spinbutton', { name: 'Aluguel' }).fill('1500.50');
    await client.getByRole('spinbutton', { name: /^Funcionários/ }).fill('1000');
    await client.getByRole('button', { name: 'Adicionar outra despesa' }).click();
    await client.getByRole('textbox', { name: 'Nome da despesa' }).fill('Marketing');
    await client.getByRole('spinbutton', { name: 'Valor de Marketing' }).fill('499.50');
    assert.match(await client.getByTestId('expenses-total').textContent(), /3\.000,00/);
    assert.ok(await client.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await client.screenshot({ path: path.join(output, 'despesas.png'), fullPage: true });
    await client.getByRole('button', { name: 'Continuar' }).click();
    const product = client.getByRole('group', { name: 'Produto 1' });
    await product.getByLabel('Nome do produto').fill('Camiseta');
    for (const [label, value] of [['Custo', '50'], ['Crédito', '5'], ['Frete', '5'], ['Taxa', '3'], ['Comissão', '2'], ['Margem', '10']]) await product.getByRole('spinbutton', { name: new RegExp(`^${label}`) }).fill(value);
    await status().filter({ hasText: /Salvo em/ }).waitFor();
    assert.equal(db.rows[0].data.products[0].cost, '50');
    assert.equal(db.rows[0].data.fixedExpenses, '3000');
    assert.deepEqual(db.rows[0].data.expenses.at(-1), { key: 'other', name: 'Marketing', value: '499.50' });
    await client.getByRole('button', { name: 'Calcular preços' }).click();
    assert.match(await client.getByTestId('price-0').textContent(), /110,18/);
    assert.ok(await client.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await client.screenshot({ path: path.join(output, 'cliente.png') });
    const download = client.waitForEvent('download');
    await client.getByRole('button', { name: 'Baixar preços em PDF' }).click();
    assert.match((await parsePdf(fs.readFileSync(await (await download).path()))).text, /Loja da Maria/);

    // Falha ao salvar: avisa, mantém o que foi digitado e permite tentar de novo.
    failSaves = true;
    await product.getByRole('spinbutton', { name: /^Margem/ }).fill('12');
    await client.getByRole('alert').filter({ hasText: /Ainda não foi salvo/ }).waitFor();
    failSaves = false;
    await client.getByRole('button', { name: 'Salvar agora' }).click();
    await status().filter({ hasText: /Salvo em/ }).waitFor();
    assert.equal(db.rows[0].data.products[0].margin, '12');

    // Outro aparelho abre os dados salvos; quem ficou com a versão antiga é avisado e não apaga nada.
    const second = await open({ width: 1280, height: 900 });
    await second.goto(link);
    assert.equal(await second.getByRole('spinbutton', { name: /^Faturamento médio/ }).inputValue(), '20000');
    assert.equal(await second.getByRole('spinbutton', { name: 'Valor de Marketing' }).inputValue(), '499.50');
    await second.getByRole('button', { name: 'Remover Marketing' }).click();
    await second.getByRole('spinbutton', { name: 'Aluguel' }).fill('3000');
    await second.getByTestId('save-status').filter({ hasText: /Salvo em/ }).waitFor();
    await second.waitForFunction(() => !/Salvando/.test(document.querySelector('[data-testid=save-status]').textContent));
    await product.getByLabel('Nome do produto').fill('Camiseta azul');
    await client.getByRole('alert').filter({ hasText: /outro aparelho/ }).waitFor();
    assert.equal(db.rows[0].data.fixedExpenses, '4000');
    await client.getByRole('button', { name: 'Recarregar' }).click();
    await status().waitFor();
    assert.match(await client.getByTestId('expenses-total').textContent(), /4\.000,00/);

    // Escritório muda o regime; o cliente recebe os tributos novos sem perder os dados.
    await office.reload();
    await office.getByText('1 produto').waitFor();
    await office.screenshot({ path: path.join(output, 'escritorio-lista.png') });
    await office.getByRole('button', { name: 'Editar Loja da Maria' }).click();
    await office.getByLabel('Regime de tributação').selectOption('simples');
    assert.equal(await office.getByLabel(/Receita bruta/).count(), 0);
    await office.getByLabel(/Alíquota efetiva do Simples/).fill('6.5');
    await office.screenshot({ path: path.join(output, 'escritorio-simples.png') });
    await office.getByRole('button', { name: 'Salvar' }).click();
    await office.getByText('Simples Nacional', { exact: false }).first().waitFor();
    const saved = client.waitForResponse(response => response.request().method() === 'PUT');
    await client.getByRole('spinbutton', { name: 'Aluguel' }).fill('2000');
    await saved; await status().filter({ hasText: /Salvo em/ }).waitFor();
    await client.getByRole('tab', { name: 'Produtos' }).click();
    await client.getByRole('button', { name: 'Calcular preços' }).click();
    assert.match(await client.getByTestId('tax-rate').textContent(), /^6,5%$/);
    const simplesPdf = client.waitForEvent('download');
    await client.getByRole('button', { name: 'Baixar preços em PDF' }).click();
    assert.match((await parsePdf(fs.readFileSync(await (await simplesPdf).path()))).text, /informada pela contabilidade/);
    assert.equal(db.rows[0].data.fixedExpenses, '3000');

    // Dados salvos antes da lista existir (só o total) continuam valendo.
    await status().filter({ hasText: /Salvo em/ }).waitFor();
    db.rows[0].config = { regime: 'simples', activityId: 'industry', revenue12: 0 }; // cadastro antigo
    delete db.rows[0].data.expenses; db.rows[0].data.fixedExpenses = '5000';
    await client.goto(link);
    assert.equal(await client.getByRole('spinbutton', { name: 'Valor de Total informado antes' }).inputValue(), '5000');
    assert.match(await client.getByTestId('expenses-total').textContent(), /5\.000,00/);

    await client.getByRole('tab', { name: 'Produtos' }).click();
    await client.getByRole('button', { name: 'Calcular preços' }).click();
    assert.match(await client.getByTestId('tax-rate').textContent(), /^4,5%$/);
    await office.reload();
    await office.getByText(/Alíquota 4,5%/).waitFor();
    await office.getByRole('button', { name: 'Editar Loja da Maria' }).click();
    assert.equal(await office.getByLabel(/Alíquota efetiva do Simples/).inputValue(), '4.5');
    await office.getByRole('button', { name: 'Cancelar' }).click();

    office.on('dialog', dialog => dialog.accept());
    await office.getByRole('button', { name: 'Desativar o link de Loja da Maria' }).click();
    await office.getByText('Link desativado').waitFor();
    await client.goto(link);
    await client.getByRole('alert').filter({ hasText: /não está mais ativo/ }).waitFor();
    await office.getByRole('button', { name: 'Excluir Loja da Maria' }).click();
    await office.getByText('Nenhuma empresa cadastrada ainda.').waitFor();
    assert.equal(db.rows.length, 0);
    assert.deepEqual(errors, []);
    console.log('PASS: cadastro, tributos travados, salvamento automático, falha, conflito, mudança de regime, link desativado, exclusão, celular, PDF');
  } finally { if (browser) await browser.close(); server.closeAllConnections?.(); server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
