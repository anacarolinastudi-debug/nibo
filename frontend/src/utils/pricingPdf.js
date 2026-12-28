import { ASSUMPTIONS, TAX_SOURCES } from './pricing';

const NAVY = [5 / 255, 29 / 255, 64 / 255];
const BLUE = [9 / 255, 101 / 255, 186 / 255];
const TEXT = [32 / 255, 35 / 255, 39 / 255];

async function loadLogo(pdf) {
  try {
    const response = await fetch('/content/young-logo-official-v2.png');
    if (!response.ok) return null;
    return await pdf.embedPng(await response.arrayBuffer());
  } catch { return null; }
}

const TAX_LABEL = { simples: 'DAS do Simples', hibrido: 'DAS sem CBS/IBS', mei: 'Impostos', presumido: 'IRPJ, CSLL e ICMS' };

export async function createPricingPdf(result, analysis = null, companyName = '') {
  const { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await loadLogo(pdf);
  const navy = rgb(...NAVY), blue = rgb(...BLUE), text = rgb(...TEXT), muted = rgb(.42, .47, .52);
  const money = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ');
  const pct = value => `${(value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  let page, y;
  const nextPage = () => {
    page = pdf.addPage([595.28, 841.89]);
    page.drawRectangle({ x: 0, y: 835.89, width: 595.28, height: 6, color: navy });
    y = 790;
  };
  const wrap = (value, font, size, width) => {
    const rows = []; let row = '';
    // As fontes padrão do PDF só imprimem caracteres latinos; emojis e símbolos raros são descartados.
    for (const word of String(value).replace(/[^\x20-\x7e\xa0-\xff]/g, '').split(/\s+/)) {
      if (row && font.widthOfTextAtSize(`${row} ${word}`, size) > width) { rows.push(row); row = ''; }
      for (const char of (row ? ' ' : '') + word) {
        if (font.widthOfTextAtSize(row + char, size) > width) { rows.push(row); row = ''; }
        row += char;
      }
    }
    rows.push(row); return rows;
  };
  const line = (value, size = 11, strong = false, color = text) => {
    const font = strong ? bold : regular;
    for (const row of wrap(value, font, size, 495)) {
      if (y < 55) nextPage();
      page.drawText(row, { x: 50, y, size, font, color }); y -= size * 1.5;
    }
    y -= 4;
  };
  const pair = (label, value, strong = false) => {
    if (y < 55) nextPage();
    const font = strong ? bold : regular;
    page.drawText(label, { x: 62, y, size: 10, font, color: strong ? navy : text });
    page.drawText(value, { x: 545 - font.widthOfTextAtSize(value, 10), y, size: 10, font, color: strong ? navy : text });
    y -= 16;
  };
  nextPage();
  if (logo) {
    // O PNG tem margem branca larga: recorta só a área do veleiro e do nome (como no topo da página).
    const box = { left: 119 / 1254, top: 516 / 1254, right: 1153 / 1254, bottom: 713 / 1254 };
    const width = 170, scale = width / ((box.right - box.left) * logo.width), height = (box.bottom - box.top) * logo.height * scale;
    const bottom = y + 18 - height;
    page.pushOperators(pushGraphicsState(), rectangle(50, bottom, width, height), clip(), endPath());
    page.drawImage(logo, { x: 50 - box.left * logo.width * scale, y: bottom - (1 - box.bottom) * logo.height * scale, width: logo.width * scale, height: logo.height * scale });
    page.pushOperators(popGraphicsState());
    y -= height + 8;
  } else line('Young Contábil', 20, true, navy);
  line(`Preço de venda dos produtos | regras de ${result.year}`, 16, true, navy);
  if (companyName) line(companyName, 13, true);
  line(`Emitida em ${new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Cuiaba' })}. Valores estimados por unidade, com as regras de 2027.`, 10, false, muted);
  const { company } = result;
  line(`${company.regime.label} | ${company.activity.label}`, 12, true);
  const vat = company.vatRate > 0;
  if (company.regime.id === 'simples') line(`Receita dos últimos 12 meses ${money(company.detail.revenue12)} | Anexo ${company.detail.annex}, faixa ${company.detail.band} | alíquota efetiva ${pct(company.insideRate)}, com CBS/IBS dentro do DAS`, 10);
  if (company.regime.id === 'hibrido') line(`Receita dos últimos 12 meses ${money(company.detail.revenue12)} | Anexo ${company.detail.annex}, faixa ${company.detail.band} | DAS sem CBS/IBS ${pct(company.insideRate)} + CBS/IBS por fora ${pct(company.vatRate)}`, 10);
  if (company.regime.id === 'mei') line(`DAS do MEI de ${money(company.detail.das)} por mês, somado às despesas fixas.`, 10);
  if (company.regime.id === 'presumido') line(`IRPJ 1,2% + CSLL 1,08% + ICMS ${pct(company.detail.icms)} = ${pct(company.insideRate)} no preço | CBS 10,4% + IBS 0,1% por fora, sem o ICMS na base (${pct(company.vatRate * company.vatBase)} do preço)`, 10);
  line(`Faturamento médio ${money(company.monthlyRevenue)} por mês | despesas fixas ${money(company.totalFixed)} (${pct(company.fixedRate)} do faturamento)`, 10);
  y -= 6;
  for (const item of result.products) {
    if (y < 260) nextPage();
    page.drawRectangle({ x: 50, y: y - 6, width: 495, height: 22, color: rgb(.93, .96, .99) });
    page.drawText(wrap(item.name, bold, 12, 300)[0], { x: 58, y, size: 12, font: bold, color: navy });
    const priceText = money(item.price);
    page.drawText(priceText, { x: 537 - bold.widthOfTextAtSize(priceText, 13), y, size: 13, font: bold, color: blue });
    y -= 26;
    pair('Custo do produto', money(item.cost));
    if (item.credit > 0) pair('Crédito de CBS/IBS da compra', `- ${money(item.credit)}`);
    if (item.variable > 0) pair('Frete e outros custos', money(item.variable));
    if (company.insideRate > 0) pair(`${TAX_LABEL[company.regime.id]} (${pct(company.insideRate)})`, money(item.insideTaxes));
    if (item.cardRate > 0) pair(`Cartão ou marketplace (${pct(item.cardRate)})`, money(item.card));
    if (item.commissionRate > 0) pair(`Comissão (${pct(item.commissionRate)})`, money(item.commission));
    pair(`Margem de contribuição (${pct(item.contributionRate)})`, money(item.contribution), true);
    pair(`Despesas fixas (${pct(company.fixedRate)})`, money(item.fixedShare));
    pair(`LUCRO POR UNIDADE (${pct(item.profitRate)})`, money(item.profit), true);
    if (vat) {
      pair('Preço sem CBS/IBS', money(item.net));
      pair('CBS/IBS destacados na nota', money(item.vat));
      pair('CBS/IBS a pagar depois do crédito', money(item.vatDue));
    }
    pair(vat ? 'PREÇO DE VENDA SUGERIDO (VALOR FINAL AO CLIENTE)' : 'PREÇO DE VENDA SUGERIDO', money(item.price), true);
    if (company.buyerCreditRate > 0) line(`Crédito de CBS/IBS para empresa que compra de você: ${money(item.buyerCredit)} por unidade${company.regime.id === 'simples' ? ' (só a parte paga no DAS)' : ''}.`, 9, false, muted);
    line(`Markup de ${item.markup.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x sobre o custo.${company.totalFixed > 0 ? ` Vendendo só este produto, ${item.breakEvenUnits.toLocaleString('pt-BR')} unidades por mês pagam as despesas fixas.` : ''}`, 9, false, muted);
    if (item.current) line(`No preço atual de ${money(item.current.price)}: ${item.current.profit < 0 ? 'prejuízo' : 'lucro'} de ${money(Math.abs(item.current.profit))} por unidade (${pct(item.current.profitRate)}).`, 10, true, item.current.profit < 0 ? rgb(.68, .3, .21) : text);
    y -= 8;
  }
  if (company.totalFixed > 0) line(`FATURAMENTO MÍNIMO PARA PAGAR AS DESPESAS: ${money(result.breakEvenRevenue)} por mês (margem de contribuição de ${pct(result.contributionRate)}).`, 11, true, navy);
  for (const warning of result.warnings) line(`ATENÇÃO: ${warning}`, 10, true);
  line('Preço sem CBS/IBS = (custo - crédito da compra + frete e outros custos) ÷ (1 - impostos no preço - despesas fixas - margem - cartão e comissão), arredondado para cima no centavo. Cartão e comissão incidem sobre o valor final.', 9, false, muted);
  if (analysis) {
    y -= 6;
    line('Análise do cenário com IA', 13, true, navy);
    line(analysis.summary, 10);
    for (const point of analysis.points) { line(point.title, 10, true); line(point.text, 10); }
    for (const caution of analysis.cautions) line(caution, 9, false, muted);
    line('Texto gerado por inteligência artificial, apenas como orientação. Pode conter erros.', 8, false, muted);
  }
  nextPage();
  line('Premissas e limites da estimativa', 16, true, navy);
  for (const note of ASSUMPTIONS) line(`- ${note}`, 10);
  line('Fontes oficiais', 13, true, navy);
  for (const source of TAX_SOURCES) { line(source.label, 10, true); line(source.url, 8, false, muted); }
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}
