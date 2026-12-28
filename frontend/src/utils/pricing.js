// Calculadora de precificação de produtos · regras de 2027 (primeiro ano da CBS).
// Preço por markup divisor. Nos regimes em que IBS/CBS são cobrados "por fora" (Lucro Presumido e Simples híbrido),
// o divisor calcula o preço sem IBS/CBS e o imposto é somado depois, como na nota fiscal.
export const RULE_YEAR = 2027;
export const CBS_REFERENCE = .105; // Resolução do Senado Federal nº 61/2026
export const CBS_RATE = .104; // referência menos 0,1 ponto em 2027 e 2028 (LC 214/2025)
export const IBS_RATE = .001; // teste em 2027 e 2028: 0,05% estadual + 0,05% municipal
export const VAT_RATE = CBS_RATE + IBS_RATE;
export const MINIMUM_WAGE_FORECAST = 1741; // previsão do governo; o decreto ainda não saiu
export const MEI_DAS_ESTIMATE = Math.round((MINIMUM_WAGE_FORECAST * .05 + 1) * 100) / 100;
export const MEI_ANNUAL_LIMIT = 81000;
export const SIMPLES_SUBLIMIT = 3600000;

// LC 123/2006, com redação da LC 155/2016: [limite da faixa, alíquota nominal, parcela a deduzir]. Seguem iguais em 2027.
export const SIMPLES_TABLES = {
  I: [[180000, .04, 0], [360000, .073, 5940], [720000, .095, 13860], [1800000, .107, 22500], [3600000, .143, 87300]],
  II: [[180000, .045, 0], [360000, .078, 5940], [720000, .10, 13860], [1800000, .112, 22500], [3600000, .147, 85500]],
};
// Parte do DAS que, em 2027, corresponde a CBS + IBS (antes PIS + COFINS) nas faixas 1 a 5.
export const SIMPLES_VAT_SHARE = { I: .155, II: .14 };
export const ACTIVITIES = [
  { id: 'commerce', label: 'Comércio (revenda de mercadorias)', annex: 'I' },
  { id: 'industry', label: 'Indústria (fabricação própria)', annex: 'II' },
];
export const REGIMES = [
  { id: 'simples', label: 'Simples Nacional' },
  { id: 'hibrido', label: 'Simples Nacional híbrido (IBS/CBS por fora do DAS)' },
  { id: 'mei', label: 'MEI' },
  { id: 'presumido', label: 'Lucro Presumido' },
];
// Lucro Presumido na venda de mercadorias: IRPJ 15% e CSLL 9% sobre presunção de 8% e 12% da receita (sem IBS/CBS).
export const PRESUMIDO_INCOME = { irpj: .08 * .15, csll: .12 * .09 };

export const ASSUMPTIONS = [
  'Estimativa de preço para venda de mercadorias no mercado interno, com as regras tributárias de 2027. Não é enquadramento fiscal definitivo.',
  'Em 2027 o PIS e a COFINS acabam e entra a CBS de 10,4% (referência de 10,5% aprovada pelo Senado, menos 0,1 ponto), mais o IBS de teste de 0,1%. O IPI fica zerado, exceto para produtos da Zona Franca de Manaus.',
  'Simples Nacional: alíquota efetiva informada pela contabilidade ou calculada pela receita dos últimos 12 meses no Anexo I (comércio) ou II (indústria), até R$ 3.600.000,00. A CBS e o IBS ficam dentro do DAS, no lugar do PIS e da COFINS. Quem compra de você aproveita crédito só da parte paga no DAS.',
  'Simples híbrido: a parte de CBS/IBS sai do DAS (15,5% do DAS no comércio e 14% na indústria) e a CBS/IBS é cobrada por fora, com crédito das compras. Quem compra de você aproveita o crédito integral.',
  'Lucro Presumido: IRPJ 1,2% e CSLL 1,08% sobre a venda sem IBS/CBS, mais o ICMS informado. CBS/IBS por fora, calculados sem o ICMS na base, com crédito das compras. Não inclui IPI, adicional de IRPJ, DIFAL nem substituição tributária.',
  `MEI: imposto mensal fixo, somado às despesas fixas. O valor de 2027 depende do novo salário mínimo (previsão de R$ ${MINIMUM_WAGE_FORECAST.toLocaleString('pt-BR')}); confira o valor da guia.`,
  'O crédito de IBS/CBS das compras só vale quando o imposto foi destacado na nota do fornecedor e efetivamente pago. Não se aplica ao Simples normal nem ao MEI.',
  'Despesas fixas (aluguel, salários, pró-labore, contador, sistemas) são divididas pelo faturamento médio mensal sem IBS/CBS e entram no preço como percentual.',
  'O preço é arredondado para cima no centavo. Confira os valores com sua contabilidade antes de usar na sua tabela de preços.',
];
export const TAX_SOURCES = [
  { label: 'CBS de 2027 · Senado aprova 10,5%', url: 'https://www12.senado.leg.br/noticias/materias/2026/12/09/senado-fixa-em-10-5-a-aliquota-de-referencia-da-cbs-novo-tributo-para-2027' },
  { label: 'IBS, CBS e transição · LC 214/2025', url: 'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm' },
  { label: 'Anexos I e II do Simples Nacional · LC 155/2016', url: 'https://www2.camara.leg.br/legin/fed/leicom/2016/leicomplementar-155-27-outubro-2016-783850-anexo-pl.pdf' },
  { label: 'Cálculo do Simples Nacional · Resolução CGSN 140/2018', url: 'https://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=92278' },
  { label: 'MEI · valores do DAS', url: 'https://www.gov.br/empresas-e-negocios/pt-br/empreendedor/servicos-para-mei/pagamento-de-contribuicao-mensal' },
  { label: 'Lucro Presumido · Lei 9.249/1995, arts. 15 e 20', url: 'https://www.planalto.gov.br/ccivil_03/leis/l9249.htm' },
  { label: 'Calculadora oficial de IBS e CBS', url: 'https://consumo.tributos.gov.br/servico/calcular-tributos-consumo/calculadora/regime-geral' },
];

const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
const brl = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
function money(value, label, minimum = 0, maximum = 100000000) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum || Math.abs(value * 100 - Math.round(value * 100)) > .00001) throw new Error(`${label}: informe um valor válido com até duas casas decimais.`);
  return value;
}
function percent(value, label) {
  const number = value ?? 0;
  if (typeof number !== 'number' || !Number.isFinite(number) || number < 0 || number >= 100) throw new Error(`${label}: informe um percentual de 0 a 99,99.`);
  return number / 100;
}
const blank = value => value === undefined || value === null || value === '';

export function simplesRate(revenue12, annex) {
  const table = SIMPLES_TABLES[annex];
  if (!table) throw new Error('Selecione se a empresa é de comércio ou indústria.');
  if (revenue12 > SIMPLES_SUBLIMIT) throw new Error('A receita dos últimos 12 meses passa de R$ 3.600.000,00. Nesse caso o ICMS é pago fora do Simples e o cálculo precisa de análise com a contabilidade.');
  const index = table.findIndex(([limit]) => revenue12 <= limit);
  const [, nominal, deduction] = table[index];
  // Empresa sem receita no período usa a alíquota da primeira faixa.
  const effective = revenue12 > 0 ? (revenue12 * nominal - deduction) / revenue12 : nominal;
  return { band: index + 1, nominal, deduction, effective };
}

export function companyTaxes(input) {
  const regime = REGIMES.find(item => item.id === input.regime);
  if (!regime) throw new Error('Selecione o regime de tributação da empresa.');
  const activity = ACTIVITIES.find(item => item.id === input.activityId);
  if (!activity) throw new Error('Selecione se a empresa é de comércio ou indústria.');
  const monthlyRevenue = money(input.monthlyRevenue, 'Faturamento médio por mês', .01);
  const fixedExpenses = money(input.fixedExpenses ?? 0, 'Despesas fixas por mês');
  const warnings = [];
  // insideRate: imposto que sai do preço sem IBS/CBS. vatRate × vatBase: IBS/CBS somados por fora.
  let insideRate = 0, vatRate = 0, vatBase = 1, buyerCreditRate = 0, credits = false, extraFixed = 0, detail;
  if (regime.id === 'simples' || regime.id === 'hibrido') {
    // No cadastro da empresa o contador informa a alíquota efetiva; na calculadora aberta ela vem da receita de 12 meses.
    const informed = !blank(input.simplesRate);
    if (informed && !(input.simplesRate > 0)) throw new Error('Alíquota do Simples: informe um percentual maior que zero.');
    const revenue12 = informed ? null : money(input.revenue12, 'Receita dos últimos 12 meses');
    const rate = informed ? { band: null, nominal: null, deduction: null, effective: percent(input.simplesRate, 'Alíquota do Simples') } : simplesRate(revenue12, activity.annex);
    const share = SIMPLES_VAT_SHARE[activity.annex];
    detail = { revenue12, annex: activity.annex, share, ...rate };
    if (regime.id === 'simples') {
      insideRate = rate.effective;
      buyerCreditRate = rate.effective * share;
    } else {
      insideRate = rate.effective * (1 - share);
      vatRate = VAT_RATE; credits = true; buyerCreditRate = VAT_RATE;
    }
    if (monthlyRevenue * 12 > SIMPLES_SUBLIMIT) warnings.push('Mantido por 12 meses, o faturamento informado passa de R$ 3.600.000,00, e a alíquota do Simples vai mudar.');
  } else if (regime.id === 'mei') {
    extraFixed = money(input.meiDas ?? MEI_DAS_ESTIMATE, 'DAS mensal do MEI', .01, 10000);
    detail = { das: extraFixed };
    if (monthlyRevenue * 12 > MEI_ANNUAL_LIMIT) warnings.push('Mantido por 12 meses, o faturamento informado passa do limite do MEI (R$ 81.000,00 por ano). Converse com sua contabilidade sobre a mudança para o Simples Nacional.');
  } else {
    const icms = percent(input.icms, 'ICMS');
    insideRate = PRESUMIDO_INCOME.irpj + PRESUMIDO_INCOME.csll + icms;
    vatRate = VAT_RATE; vatBase = 1 - icms; credits = true; buyerCreditRate = VAT_RATE * vatBase;
    detail = { ...PRESUMIDO_INCOME, icms };
    if (monthlyRevenue * .08 > 20000) warnings.push('O lucro presumido do mês passa de R$ 20.000,00: há adicional de 10% de IRPJ sobre o excedente, que não está incluído no preço.');
  }
  const totalFixed = round(fixedExpenses + extraFixed);
  return {
    year: RULE_YEAR, regime, activity, monthlyRevenue, fixedExpenses, extraFixed, totalFixed, fixedRate: totalFixed / monthlyRevenue,
    insideRate, vatRate, vatBase, vatFactor: 1 + vatRate * vatBase, buyerCreditRate, credits, detail, warnings,
  };
}

// Valores de uma venda. net = preço sem IBS/CBS; final = preço cobrado do cliente.
function breakdown(net, final, unitCost, credit, company, rates) {
  const vat = round(final - net);
  const insideTaxes = round(net * company.insideRate);
  const card = round(final * rates.cardRate);
  const commission = round(final * rates.commissionRate);
  const fixedShare = round(net * company.fixedRate);
  const contribution = round(net - unitCost + credit - insideTaxes - card - commission);
  const profit = round(contribution - fixedShare);
  return {
    net, price: final, vat, vatDue: round(vat - credit), insideTaxes, card, commission, fixedShare, contribution,
    contributionRate: net ? contribution / net : 0, profit, profitRate: net ? profit / net : 0, buyerCredit: round(net * company.buyerCreditRate),
  };
}

export function priceProduct(product, company) {
  const name = String(product.name ?? '').trim() || 'Produto';
  const cost = money(product.cost, `${name} · custo do produto`, .01);
  const variable = money(product.variable ?? 0, `${name} · frete e outros custos`);
  const credit = company.credits ? money(blank(product.credit) ? 0 : product.credit, `${name} · crédito de IBS/CBS da compra`) : 0;
  if (credit >= cost) throw new Error(`${name}: o crédito de IBS/CBS da compra precisa ser menor que o custo do produto.`);
  const rates = { cardRate: percent(product.card, `${name} · taxa de cartão ou marketplace`), commissionRate: percent(product.commission, `${name} · comissão`), marginRate: percent(product.margin, `${name} · margem de lucro`) };
  const unitCost = round(cost + variable);
  const k = company.vatFactor;
  // Cartão e comissão incidem sobre o valor cobrado do cliente (com IBS/CBS): pesam k vezes no preço sem IBS/CBS.
  const totalRate = company.insideRate + company.fixedRate + rates.marginRate + k * (rates.cardRate + rates.commissionRate);
  if (totalRate >= .9999) throw new Error(`${name}: impostos, despesas fixas, taxas, comissão e margem somam ${(totalRate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% do preço. A soma precisa ficar abaixo de 100%. Reduza a margem ou as despesas.`);
  const divisor = 1 - totalRate;
  const net = Math.ceil((unitCost - credit) / divisor * 100 - .000001) / 100;
  const final = round(net + round(net * company.vatRate * company.vatBase));
  const result = { name, cost, variable, credit, unitCost, ...rates, totalRate, divisor, ...breakdown(net, final, unitCost, credit, company, rates) };
  result.markup = result.price / cost;
  // Quantas unidades por mês pagam as despesas fixas se só este produto fosse vendido.
  result.breakEvenUnits = company.totalFixed > 0 ? Math.ceil(company.totalFixed / result.contribution - 1e-9) : 0;
  result.breakEvenRevenue = company.totalFixed > 0 ? round(company.totalFixed / result.contributionRate) : 0;
  if (!blank(product.currentPrice)) {
    const current = money(product.currentPrice, `${name} · preço atual`, .01);
    result.current = breakdown(round(current / k), current, unitCost, credit, company, rates);
  }
  if (!blank(product.quantity)) {
    if (!Number.isInteger(product.quantity) || product.quantity < 0 || product.quantity > 10000000) throw new Error(`${name} · quantidade por mês: informe um número inteiro.`);
    result.quantity = product.quantity;
  }
  return result;
}

export function calculatePricing(input) {
  const company = companyTaxes(input);
  const list = (input.products ?? []).filter(Boolean);
  if (!list.length) throw new Error('Inclua pelo menos um produto.');
  if (list.length > 50) throw new Error('Simule até 50 produtos por vez.');
  const products = list.map(product => priceProduct(product, company));
  // Mix de vendas: pelas quantidades informadas em todos os produtos; senão, média simples das margens.
  const weighted = products.every(item => item.quantity !== undefined) && products.some(item => item.quantity > 0);
  let contributionRate;
  if (weighted) {
    const revenue = products.reduce((sum, item) => sum + item.net * item.quantity, 0);
    contributionRate = products.reduce((sum, item) => sum + item.contribution * item.quantity, 0) / revenue;
  } else contributionRate = products.reduce((sum, item) => sum + item.contributionRate, 0) / products.length;
  const breakEvenRevenue = company.totalFixed > 0 ? round(company.totalFixed / contributionRate) : 0;
  const warnings = [...company.warnings];
  for (const item of products) if (item.current && item.current.profit < 0) warnings.push(`${item.name}: no preço atual de ${brl(item.current.price)} a venda dá prejuízo.`);
  return { year: RULE_YEAR, company, products, mix: weighted ? 'quantity' : 'average', contributionRate, breakEvenRevenue, warnings };
}

// Resumo enviado à análise por IA: só números da simulação, sem nada que identifique a empresa.
export function analysisSummary(result) {
  const pct = value => Math.round(value * 10000) / 100;
  const { company } = result;
  return {
    year: result.year, regime: company.regime.label, activity: company.activity.label,
    monthlyRevenue: company.monthlyRevenue, fixedExpenses: company.totalFixed, fixedRatePercent: pct(company.fixedRate),
    taxInPricePercent: pct(company.insideRate), vatOutsidePercent: pct(company.vatRate * company.vatBase), buyerCreditPercent: pct(company.buyerCreditRate),
    simplesBand: company.detail.band ?? null, icmsPercent: company.detail.icms !== undefined ? pct(company.detail.icms) : null,
    breakEvenRevenue: result.breakEvenRevenue, contributionMarginPercent: pct(result.contributionRate),
    products: result.products.map(item => ({
      name: item.name.slice(0, 80), cost: item.cost, otherCosts: item.variable, purchaseCredit: item.credit,
      cardPercent: pct(item.cardRate), commissionPercent: pct(item.commissionRate), targetMarginPercent: pct(item.marginRate),
      suggestedPrice: item.price, priceWithoutVat: item.net, profitPerUnit: item.profit, profitPercent: pct(item.profitRate),
      contributionPercent: pct(item.contributionRate), breakEvenUnits: item.breakEvenUnits, unitsPerMonth: item.quantity ?? null,
      currentPrice: item.current?.price ?? null, currentProfitPerUnit: item.current?.profit ?? null, currentProfitPercent: item.current ? pct(item.current.profitRate) : null,
    })),
    warnings: result.warnings.map(text => text.slice(0, 300)),
  };
}
