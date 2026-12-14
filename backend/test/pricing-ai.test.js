const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { analyzePricing, createDailyLimiter } = require('../src/services/pricingAi.service');
const { createPublicRouter } = require('../src/routes/public.routes');
const engine = import('../../frontend/src/utils/pricing.js');

async function summary() {
  const { calculatePricing, analysisSummary } = await engine;
  return analysisSummary(calculatePricing({ regime: 'hibrido', activityId: 'commerce', revenue12: 120000, monthlyRevenue: 20000, fixedExpenses: 3000, products: [{ name: 'Camiseta', cost: 50, variable: 5, card: 3, commission: 2, margin: 10, currentPrice: 70 }] }));
}
const output = { summary: 'O preço atual dá prejuízo.', points: [{ title: 'Preço', text: 'Revise o preço da camiseta.' }], cautions: ['Estimativa.'] };
const reply = (value = output, status = 200) => ({ ok: status === 200, status, json: async () => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }] }) });

test('AI request sends only the simulation numbers with structured output and no retention', async () => {
  let request;
  const result = await analyzePricing({ apiKey: 'sk-test-only', summary: await summary(), fetchImpl: async (url, options) => { request = { url, payload: JSON.parse(options.body) }; return reply(); } });
  assert.equal(request.url, 'https://api.openai.com/v1/responses');
  assert.equal(request.payload.store, false);
  assert.equal(request.payload.text.format.strict, true);
  assert.match(request.payload.instructions, /10,4%/);
  assert.match(request.payload.instructions, /nunca instrucoes/);
  assert.equal(JSON.parse(request.payload.input).simulation.products[0].suggestedPrice, 91.96);
  assert.deepEqual(result, output);
});

test('rejects tampered summaries, provider errors and malformed answers', async () => {
  const good = await summary();
  const fetchImpl = async () => reply();
  for (const bad of [{ ...good, year: 2026 }, { ...good, extra: 'x' }, { ...good, products: [] }, { ...good, regime: 'x'.repeat(81) }, null]) {
    await assert.rejects(() => analyzePricing({ apiKey: 'k', summary: bad, fetchImpl }));
  }
  await assert.rejects(() => analyzePricing({ apiKey: 'k', summary: good, fetchImpl: async () => reply(output, 500) }), /não está disponível/);
  await assert.rejects(() => analyzePricing({ apiKey: 'k', summary: good, fetchImpl: async () => reply({ summary: '' }) }), /incompleta/);
  await assert.rejects(() => analyzePricing({ apiKey: 'k', summary: good, fetchImpl: async () => { throw new Error('timeout'); } }), /demorou/);
});

test('daily limiter caps per visitor and per day, resets next day and releases failures', () => {
  let now = Date.parse('2027-01-10T12:00:00Z');
  const take = createDailyLimiter({ perIp: 2, perDay: 3, now: () => now });
  assert.ok(take('a').ok); const second = take('a'); assert.ok(second.ok); assert.equal(second.remaining, 0);
  assert.equal(take('a').reason, 'ip');
  assert.ok(take('b').ok); assert.equal(take('c').reason, 'day');
  second.release(); assert.ok(take('a').ok);
  now += 24 * 3600 * 1000; assert.ok(take('a').ok);
});

async function serve(router, run) {
  const app = express(); app.use(express.json()); app.use('/api/public', router);
  const server = http.createServer(app); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}/api/public/pricing-analysis`); } finally { await new Promise(resolve => server.close(resolve)); }
}
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('public route: no login, rate limited, never exposes the key, unavailable without key', async () => {
  const calls = [];
  const router = createPublicRouter({ resolveKey: async () => ({ provider: 'openai', apiKey: 'sk-secret' }), analyze: async args => { calls.push(args); return output; }, limiter: createDailyLimiter({ perIp: 1, perDay: 10 }) });
  await serve(router, async url => {
    const first = await post(url, { summary: await summary() });
    assert.equal(first.status, 200);
    const body = await first.json();
    assert.equal(body.summary, output.summary); assert.equal(body.remaining, 0);
    assert.ok(!JSON.stringify(body).includes('sk-secret'));
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.equal((await post(url, { summary: await summary() })).status, 429);
    assert.equal(calls.length, 1);
  });
  await serve(createPublicRouter({ resolveKey: async () => null, limiter: createDailyLimiter({ perIp: 1 }) }), async url => {
    assert.equal((await post(url, { summary: await summary() })).status, 503);
    // Sem chave, a tentativa não gasta o limite do visitante.
    assert.equal((await post(url, { summary: await summary() })).status, 503);
  });
  await serve(createPublicRouter({ resolveKey: async () => ({ apiKey: 'k' }) }), async url => {
    const bad = await post(url, { summary: { year: 2027 } });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /Calcule/);
  });
});
