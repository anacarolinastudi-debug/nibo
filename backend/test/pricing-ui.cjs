const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const parsePdf = require('pdf-parse');
async function main() {
  const root = path.resolve(__dirname, '../../frontend/dist');
  const output = path.resolve(__dirname, '../../tmp/precificacao'); fs.mkdirSync(output, { recursive: true });
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = pathname.startsWith('/assets/') || pathname.startsWith('/content/') ? path.join(root, pathname) : path.join(root, 'index.html');
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.setHeader('Content-Type', { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff' }[path.extname(file)] || 'text/html');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
    const errors = [], apiRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    const aiCalls = []; let aiStatus = 200;
    await page.route('**/api/**', route => {
      const url = route.request().url();
      if (url.endsWith('/api/public/pricing-analysis')) {
        aiCalls.push(route.request().postDataJSON());
        return aiStatus === 200
          ? route.fulfill({ status: 200, json: { summary: 'A camiseta está com prejuízo no preço atual.', points: [{ title: 'Revise o preço', text: 'O preço de R$ 70,00 não cobre os custos.' }, { title: 'Taxas', text: 'Cartão e comissão pesam 5%.' }], cautions: ['Estimativa com os dados informados.'], remaining: 2 } })
          : route.fulfill({ status: 429, json: { error: 'Você já usou as análises por IA de hoje. Amanhã libera de novo.' } });
      }
      apiRequests.push(url); return route.fulfill({ status: 401, json: { error: 'expired' } });
    });
    const origin = process.env.TEST_BASE_URL || `http://127.0.0.1:${server.address().port}`;
    await page.goto(origin + '/calculadora-precificacao');
    await page.evaluate(() => { localStorage.setItem('token', 'expired'); localStorage.setItem('user', '{broken-json'); });
    await page.goto(origin + '/Calculadora-Precificacao/');
    await page.getByRole('heading', { name: 'Calculadora de preço de venda', exact: true }).waitFor();
    // Sem regime não avança.
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('alert').filter({ hasText: /regime/ }).waitFor();
    await page.getByLabel('Regime de tributação').selectOption('simples');
    await page.getByLabel('Tipo de atividade').selectOption('commerce');
    await page.getByRole('spinbutton', { name: /^Receita bruta/ }).fill('120000');
    await page.getByRole('spinbutton', { name: /^Faturamento médio/ }).fill('20000');
    await page.getByRole('spinbutton', { name: 'Aluguel' }).fill('3000');
    assert.match(await page.getByTestId('expenses-total').textContent(), /3\.000,00/);
    await page.getByRole('button', { name: 'Continuar' }).click();
    const first = page.getByRole('group', { name: 'Produto 1' });
    await first.getByLabel('Nome do produto').fill('Camiseta');
    await first.getByRole('spinbutton', { name: /^Custo do produto/ }).fill('50');
    await first.getByRole('spinbutton', { name: /^Frete/ }).fill('5');
    await first.getByRole('spinbutton', { name: /^Taxa de cartão/ }).fill('3');
    await first.getByRole('spinbutton', { name: /^Comissão/ }).fill('2');
    await first.getByRole('spinbutton', { name: /^Margem/ }).fill('10');
    await first.getByRole('spinbutton', { name: /^Preço que você cobra/ }).fill('70');
    await page.getByRole('button', { name: 'Adicionar produto' }).click();
    const second = page.getByRole('group', { name: 'Produto 2' });
    // O produto anterior vira uma linha resumida e o novo já abre pronto para digitar.
    assert.match(await first.getByRole('button', { expanded: false }).textContent(), /Camiseta.*Custo R\$\s50,00 · margem 10%/);
    assert.equal(await first.getByRole('spinbutton').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.id.startsWith('pr-name-')), true);
    await second.getByLabel('Nome do produto').fill('Boné 🧢');
    await second.getByRole('spinbutton', { name: /^Custo do produto/ }).fill('20');
    await second.getByRole('spinbutton', { name: /^Margem/ }).fill('20');
    await page.getByRole('button', { name: 'Calcular preços' }).click();
    await page.getByTestId('price-0').waitFor();
    // Vários produtos: só o resumo; os detalhes abrem ao clicar.
    assert.match(await page.getByTestId('product-0').getByRole('button').textContent(), /Camiseta.*Prejuízo no preço atual.*83,34.*8,34/);
    assert.equal(await page.getByTestId('contribution-0').isVisible(), false);
    await page.getByTestId('product-0').getByRole('button').click();
    assert.equal(await page.getByTestId('contribution-0').isVisible(), true);
    assert.equal(await page.getByTestId('contribution-1').isVisible(), false);
    await page.getByRole('button', { name: 'Expandir todos os resultados' }).click();
    assert.equal(await page.getByTestId('contribution-1').isVisible(), true);
    await page.getByRole('button', { name: 'Recolher todos os resultados' }).click();
    assert.equal(await page.getByTestId('contribution-0').isVisible(), false);
    assert.match(await page.getByTestId('tax-rate').textContent(), /^4%$/);
    assert.equal(await page.getByTestId('vat-rate').count(), 0);
    assert.match(await page.getByTestId('buyer-credit-0').textContent(), /0,52/);
    assert.match(await page.getByTestId('fixed-rate').textContent(), /^15%$/);
    assert.match(await page.getByTestId('price-0').textContent(), /83,34/);
    assert.match(await page.getByTestId('contribution-0').textContent(), /20,84/);
    assert.match(await page.getByTestId('profit-0').textContent(), /8,34/);
    assert.match(await page.getByTestId('units-0').textContent(), /144 unidades/);
    assert.match(await page.getByTestId('current-profit-0').textContent(), /Prejuízo/);
    assert.match(await page.getByTestId('price-1').textContent(), /32,79/); // 20 / (1 - 4% - 15% - 20%) = 32,786...
    assert.ok(await page.getByTestId('product-0').textContent().then(text => text.includes('Cartão ou marketplace · 3%') && text.includes('2,50')));
    await page.getByTestId('break-even').waitFor();
    // Análise por IA: só números da simulação, resultado na tela e no PDF.
    await page.getByRole('button', { name: 'Analisar com IA' }).click();
    await page.getByTestId('ai-analysis').waitFor();
    assert.equal(aiCalls.length, 1);
    assert.equal(aiCalls[0].summary.year, 2027); assert.equal(aiCalls[0].summary.products[0].suggestedPrice, 83.34);
    assert.match(await page.getByTestId('ai-analysis').textContent(), /Revise o preço/);
    await page.screenshot({ path: path.join(output, 'desktop.png'), fullPage: true });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Baixar preços em PDF' }).click();
    const downloaded = await download;
        const bytes = fs.readFileSync(await downloaded.path()); fs.writeFileSync(path.join(output, 'precificacao.pdf'), bytes);
    const parsed = await parsePdf(bytes);
    assert.ok(parsed.numpages >= 2);
    for (const expected of [/Camiseta/, /Boné/, /83,34/, /32,79/, /LUCRO POR UNIDADE/, /prejuízo/, /FATURAMENTO MÍNIMO/, /2027/, /Análise do cenário com IA/, /Revise o preço/, /Premissas/, /Fontes oficiais/]) assert.match(parsed.text, expected);
    assert.equal(downloaded.suggestedFilename(), 'precificacao-produtos-2027.pdf');
    // Alterar um dado apaga o resultado antigo.
    await first.getByRole('button', { name: /Camiseta/, expanded: false }).click();
    await first.getByRole('spinbutton', { name: /^Margem/ }).fill('85');
    assert.equal(await page.getByTestId('price-0').count(), 0);
    assert.equal(await page.getByTestId('ai-analysis').count(), 0);
    await page.getByRole('button', { name: 'Calcular preços' }).click();
    await page.getByRole('alert').filter({ hasText: /100%/ }).waitFor();
    await first.getByRole('spinbutton', { name: /^Margem/ }).fill('10');
    // MEI: DAS fixo entra nas despesas, sem imposto por venda.
    await page.getByRole('tab', { name: 'Empresa' }).click();
    await page.getByLabel('Regime de tributação').selectOption('mei');
    assert.equal(await page.getByRole('spinbutton', { name: /^DAS mensal do MEI/ }).inputValue(), '88.05');
    await page.getByRole('spinbutton', { name: /^Faturamento médio/ }).fill('5000');
    await page.getByRole('button', { name: 'Continuar' }).click();
    assert.equal(await page.getByRole('spinbutton', { name: /^Crédito de CBS/ }).count(), 0);
    await page.getByRole('button', { name: 'Calcular preços' }).click();
    assert.match(await page.getByTestId('tax-rate').textContent(), /^0%$/);
    assert.match(await page.getByTestId('fixed-rate').textContent(), /61,76%/); // (3000 + 88,05) / 5000
    // Simples híbrido: CBS/IBS de 10,5% por fora do DAS.
    await page.getByRole('tab', { name: 'Empresa' }).click();
    await page.getByLabel('Regime de tributação').selectOption('hibrido');
    await page.getByRole('spinbutton', { name: /^Receita bruta/ }).fill('120000');
    await page.getByRole('spinbutton', { name: /^Faturamento médio/ }).fill('20000');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Calcular preços' }).click();
    assert.match(await page.getByTestId('price-0').textContent(), /91,96/);
    assert.match(await page.getByTestId('vat-0').textContent(), /8,74/);
    assert.match(await page.getByTestId('vat-rate').textContent(), /10,5%/);
    // Limite da IA aparece em linguagem simples.
    aiStatus = 429;
    await page.getByRole('button', { name: 'Analisar com IA' }).click();
    await page.getByRole('alert').filter({ hasText: /análises por IA de hoje/ }).waitFor();
    // Lucro Presumido com ICMS de 18%.
    await page.getByRole('tab', { name: 'Empresa' }).click();
    await page.getByLabel('Regime de tributação').selectOption('presumido');
    await page.getByRole('spinbutton', { name: /^Alíquota de ICMS/ }).fill('18');
    await page.getByRole('spinbutton', { name: /^Receita bruta/ }).waitFor({ state: 'detached' });
    await page.getByRole('spinbutton', { name: /^Faturamento médio/ }).fill('20000');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('group', { name: 'Produto 2' }).getByRole('button', { name: /Remover/ }).click();
    await first.getByRole('spinbutton', { name: /^Crédito de CBS/ }).fill('5');
    assert.equal(await page.getByRole('group', { name: 'Produto 2' }).count(), 0);
    await page.getByRole('button', { name: 'Calcular preços' }).click();
    assert.match(await page.getByTestId('tax-rate').textContent(), /20,28%/);
    assert.match(await page.getByTestId('vat-rate').textContent(), /8,61%/);
    assert.match(await page.getByTestId('price-0').textContent(), /110,18/);
    assert.match(await page.getByTestId('vat-due-0').textContent(), /3,73/);
    assert.equal(await page.getByTestId('price-1').count(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(output, 'mobile.png'), fullPage: true });
    // Lista grande: um produto recolhido e incompleto abre sozinho ao calcular.
    await page.setViewportSize({ width: 1440, height: 900 });
    const names = ['Boné', 'Calça jeans', 'Tênis de corrida masculino tamanho 42', 'Meia', 'Jaqueta', 'Cinto', 'Mochila'];
    for (const [index, name] of names.entries()) {
      await page.getByRole('button', { name: 'Adicionar produto' }).click();
      const item = page.getByRole('group', { name: `Produto ${index + 2}` });
      await item.getByLabel('Nome do produto').fill(name);
      if (index !== 3) await item.getByRole('spinbutton', { name: /^Custo do produto/ }).fill(String(20 + index * 15));
      await item.getByRole('spinbutton', { name: /^Margem/ }).fill('15');
    }
    const sock = page.getByRole('group', { name: 'Produto 5' });
    assert.match(await sock.textContent(), /Falta informar custo/);
    await page.getByRole('button', { name: 'Calcular preços' }).click();
    assert.equal(await page.getByTestId('price-0').count(), 0);
    assert.equal(await sock.getByRole('spinbutton', { name: /^Custo do produto/ }).evaluate(input => input === document.activeElement), true);
    await sock.getByRole('spinbutton', { name: /^Custo do produto/ }).fill('8');
    await page.getByRole('button', { name: 'Calcular preços' }).click();
    await page.getByTestId('price-7').waitFor();
    await page.getByRole('button', { name: 'Expandir todos os produtos' }).click();
    await page.getByRole('button', { name: 'Recolher todos os produtos' }).click();
    assert.equal(await page.getByTestId('price-7').isVisible(), true, 'abrir e fechar não apaga o resultado');
    await page.getByTestId('product-2').getByRole('button').click();
    await page.screenshot({ path: path.join(output, 'lista-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(output, 'lista-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: 'Limpar dados' }).click();
    assert.equal(await page.getByLabel('Regime de tributação').inputValue(), '');
    assert.equal(apiRequests.length, 0, 'public calculator must never call private APIs, even with an expired token');
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), 'expired');
    await page.evaluate(() => localStorage.clear());
    await page.goto(origin + '/financeiro'); await page.waitForURL('**/login');
    assert.deepEqual(errors, []);
    console.log('PASS: public no-login access, 2027 Simples/híbrido/MEI/Presumido, AI analysis and limit, multiple products, current price, break-even, invalidation, PDF, mobile, private route protection');
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
