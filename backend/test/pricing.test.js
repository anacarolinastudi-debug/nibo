const test = require('node:test');
const assert = require('node:assert/strict');
const engine = import('../../frontend/src/utils/pricing.js');
const product = { name: 'Camiseta', cost: 50, variable: 5, card: 3, commission: 2, margin: 10 };
const base = { regime: 'simples', activityId: 'commerce', revenue12: 120000, monthlyRevenue: 20000, fixedExpenses: 3000, products: [product] };
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-9, message ?? `${a} != ${b}`);

test('2027 rates: CBS 10.4% (reference 10.5% minus 0.1) plus IBS 0.1%', async () => {
  const { RULE_YEAR, CBS_REFERENCE, CBS_RATE, IBS_RATE, VAT_RATE, MEI_DAS_ESTIMATE } = await engine;
  assert.equal(RULE_YEAR, 2027);
  close(CBS_REFERENCE - .001, CBS_RATE); assert.equal(IBS_RATE, .001); close(VAT_RATE, .105);
  assert.equal(MEI_DAS_ESTIMATE, 88.05);
});

test('Simples inside the DAS: markup divisor, rounding up, buyer credit limited to the DAS share', async () => {
  const { calculatePricing } = await engine;
  const r = calculatePricing(base);
  const p = r.products[0];
  assert.equal(r.company.insideRate, .04); assert.equal(r.company.fixedRate, .15); assert.equal(r.company.vatRate, 0); assert.equal(r.company.credits, false);
  assert.equal(p.cardRate, .03); assert.equal(p.commissionRate, .02); assert.equal(p.marginRate, .1);
  close(p.divisor, .66);
  assert.equal(p.price, 83.34); assert.equal(p.net, 83.34); assert.equal(p.vat, 0);
  assert.equal(p.insideTaxes, 3.33); assert.equal(p.card, 2.5); assert.equal(p.commission, 1.67); assert.equal(p.fixedShare, 12.5);
  assert.equal(p.contribution, 20.84); assert.equal(p.profit, 8.34);
  assert.equal(p.breakEvenUnits, 144);
  assert.equal(p.buyerCredit, .52); // 83,34 × 4% × 15,5%
  // Crédito da compra é ignorado no Simples normal.
  assert.equal(calculatePricing({ ...base, products: [{ ...product, credit: 5 }] }).products[0].price, 83.34);
});

test('Simples híbrido removes the CBS/IBS share from the DAS and charges 10.5% outside', async () => {
  const { calculatePricing } = await engine;
  const r = calculatePricing({ ...base, regime: 'hibrido' });
  const p = r.products[0];
  close(r.company.insideRate, .04 * .845); assert.equal(r.company.vatFactor, 1.105);
  // 55 / (1 - 3,38% - 15% - 10% - 1,105 × 5%) = 83,213...
  assert.equal(p.net, 83.22); assert.equal(p.vat, 8.74); assert.equal(p.price, 91.96);
  assert.equal(p.card, 2.76); // cartão sobre o valor cobrado do cliente
  assert.ok(p.profitRate > .099 && p.profitRate < .101);
  const withCredit = calculatePricing({ ...base, regime: 'hibrido', products: [{ ...product, credit: 4.75 }] }).products[0];
  assert.ok(withCredit.net < p.net);
  assert.equal(withCredit.vatDue, Math.round((withCredit.vat - 4.75) * 100) / 100);
  assert.equal(calculatePricing({ ...base, regime: 'hibrido', activityId: 'industry' }).company.insideRate, .045 * .86);
});

test('Lucro Presumido: IRPJ, CSLL and ICMS inside; CBS/IBS outside without ICMS in the base; purchase credit', async () => {
  const { calculatePricing } = await engine;
  const r = calculatePricing({ ...base, regime: 'presumido', icms: 18, products: [{ ...product, credit: 5 }] });
  const p = r.products[0];
  close(r.company.insideRate, .012 + .0108 + .18); close(r.company.vatFactor, 1 + .105 * .82);
  // (55 - 5) / (1 - 20,28% - 15% - 10% - 1,0861 × 5%) = 101,4415...
  assert.equal(p.net, 101.45); assert.equal(p.vat, 8.73); assert.equal(p.price, 110.18); assert.equal(p.vatDue, 3.73);
  assert.equal(p.buyerCredit, 8.73);
  assert.ok(Math.abs(p.profit - p.net * .1) < .05);
  assert.ok(calculatePricing({ ...base, regime: 'presumido', icms: 18, monthlyRevenue: 300000 }).warnings.some(w => /adicional/.test(w)));
  assert.throws(() => calculatePricing({ ...base, regime: 'presumido', icms: 100 }), /ICMS/);
  assert.throws(() => calculatePricing({ ...base, regime: 'presumido', icms: 18, products: [{ ...product, credit: 50 }] }), /crédito/);
});

test('MEI adds the informed DAS to fixed expenses and has no tax per sale', async () => {
  const { calculatePricing } = await engine;
  const r = calculatePricing({ ...base, regime: 'mei', revenue12: undefined, monthlyRevenue: 5000, fixedExpenses: 411.95, meiDas: 88.05 });
  assert.equal(r.company.insideRate, 0); assert.equal(r.company.totalFixed, 500); assert.equal(r.company.fixedRate, .1);
  assert.equal(r.products[0].insideTaxes, 0); assert.equal(r.products[0].vat, 0);
  assert.equal(r.products[0].price, 73.34); // 55 / (1 - 10% - 3% - 2% - 10%)
  assert.equal(calculatePricing({ ...base, regime: 'mei', monthlyRevenue: 5000 }).company.extraFixed, 88.05);
  assert.ok(calculatePricing({ ...base, regime: 'mei', monthlyRevenue: 7000 }).warnings.some(w => /81\.000/.test(w)));
  assert.throws(() => calculatePricing({ ...base, regime: 'mei', meiDas: 0 }), /DAS/);
});

test('Simples effective rate by band and annex, sublimit rejected', async () => {
  const { simplesRate } = await engine;
  assert.equal(simplesRate(0, 'I').effective, .04);
  assert.equal(simplesRate(180000, 'I').band, 1);
  assert.equal(simplesRate(180000.01, 'I').band, 2);
  close(simplesRate(500000, 'I').effective, .06728);
  close(simplesRate(1000000, 'II').effective, (1000000 * .112 - 22500) / 1000000);
  assert.equal(simplesRate(3600000, 'II').band, 5);
  assert.throws(() => simplesRate(3600000.01, 'I'), /3\.600\.000/);
});

test('current final price, losses and break-even with sales mix', async () => {
  const { calculatePricing } = await engine;
  const r = calculatePricing({ ...base, products: [{ ...product, currentPrice: 70, quantity: 100 }, { name: 'Boné', cost: 20, margin: 20, quantity: 300 }] });
  assert.equal(r.mix, 'quantity');
  assert.ok(r.products[0].current.profit < 0);
  assert.ok(r.warnings.some(w => /Camiseta.*prejuízo/.test(w)));
  const [a, b] = r.products;
  const expected = (a.contribution * 100 + b.contribution * 300) / (a.net * 100 + b.net * 300);
  close(r.contributionRate, expected);
  assert.equal(r.breakEvenRevenue, Math.round(3000 / expected * 100) / 100);
  assert.equal(calculatePricing({ ...base, products: [product, { name: 'Boné', cost: 20, margin: 20 }] }).mix, 'average');
  // Preço atual informado com IBS/CBS: separa o imposto antes de medir o lucro.
  const hybrid = calculatePricing({ ...base, regime: 'hibrido', products: [{ ...product, currentPrice: 110.5 }] }).products[0];
  assert.equal(hybrid.current.net, 100); assert.equal(hybrid.current.vat, 10.5);
});

test('price covers all costs at every cent in every regime', async () => {
  const { calculatePricing } = await engine;
  for (const regime of ['simples', 'hibrido', 'mei', 'presumido']) {
    for (const cost of [.01, 9.99, 123.45, 1999.99]) {
      for (const margin of [0, 7.5, 25]) {
        const r = calculatePricing({ ...base, regime, icms: 12, fixedExpenses: 0, products: [{ cost, variable: 1.11, card: 4.99, commission: 1, margin }] });
        const p = r.products[0];
        assert.ok(p.net * p.divisor >= p.unitCost - 1e-9);
        assert.ok((p.net - .01) * p.divisor < p.unitCost);
        assert.equal(Math.round((p.price - p.net) * 100) / 100, p.vat);
        if (regime !== 'mei') { assert.equal(p.breakEvenUnits, 0); assert.equal(r.breakEvenRevenue, 0); }
      }
    }
  }
});

test('rejects invalid inputs and percentages that reach 100 percent', async () => {
  const { calculatePricing } = await engine;
  for (const patch of [{ regime: '' }, { activityId: '' }, { monthlyRevenue: 0 }, { monthlyRevenue: NaN }, { revenue12: -1 }, { revenue12: '' }, { fixedExpenses: 1.001 }, { products: [] }, { products: [{ ...product, cost: 0 }] }, { products: [{ ...product, margin: -1 }] }, { products: [{ ...product, quantity: 1.5 }] }, { products: [{ ...product, currentPrice: 0 }] }]) {
    assert.throws(() => calculatePricing({ ...base, ...patch }));
  }
  assert.throws(() => calculatePricing({ ...base, products: [{ ...product, margin: 81 }] }), /100%/);
  assert.throws(() => calculatePricing({ ...base, products: Array.from({ length: 51 }, () => product) }), /50/);
});

test('analysis summary carries only simulation numbers', async () => {
  const { calculatePricing, analysisSummary } = await engine;
  const summary = analysisSummary(calculatePricing({ ...base, regime: 'hibrido', products: [{ ...product, currentPrice: 70 }] }));
  assert.equal(summary.year, 2027); assert.equal(summary.vatOutsidePercent, 10.5); assert.equal(summary.products[0].suggestedPrice, 91.96);
  assert.equal(summary.products[0].currentPrice, 70);
  assert.deepEqual(Object.keys(summary).sort(), ['activity', 'breakEvenRevenue', 'buyerCreditPercent', 'contributionMarginPercent', 'fixedExpenses', 'fixedRatePercent', 'icmsPercent', 'monthlyRevenue', 'products', 'regime', 'simplesBand', 'taxInPricePercent', 'vatOutsidePercent', 'warnings', 'year']);
});

test('Simples rate informed by the accountant replaces the 12-month revenue', async () => {
  const { calculatePricing } = await engine;
  const input = { ...base, activityId: 'industry', revenue12: undefined, simplesRate: 6.728 };
  const r = calculatePricing(input);
  close(r.company.insideRate, .06728); assert.equal(r.company.detail.band, null);
  assert.equal(r.products[0].price, 86.93); // 55 / (1 - 6,728% - 15% - 15%) = 86,926...
  close(calculatePricing({ ...input, regime: 'hibrido' }).company.insideRate, .06728 * .86);
  close(calculatePricing({ ...input, revenue12: 120000 }).company.insideRate, .06728);
  for (const simplesRate of [0, -1, 100, NaN]) assert.throws(() => calculatePricing({ ...input, simplesRate }), /Alíquota do Simples/);
});
