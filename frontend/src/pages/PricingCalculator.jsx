import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, Calculator, Building2, Package, Download, RotateCcw, ShieldCheck, ExternalLink, AlertTriangle, Check, Copy, Plus, Trash2, Sparkles, ChevronDown } from 'lucide-react';
import { ACTIVITIES, ASSUMPTIONS, MEI_DAS_ESTIMATE, MINIMUM_WAGE_FORECAST, REGIMES, TAX_SOURCES, analysisSummary, calculatePricing } from '../utils/pricing';
import './ProLaboreCalculator.css';
import './PricingCalculator.css';

const PATH = '/calculadora-precificacao';
const API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
let nextId = 1;
const newProduct = () => ({ id: nextId++, name: '', cost: '', credit: '', variable: '', card: '', commission: '', margin: '', currentPrice: '', quantity: '' });
const initialCompany = { regime: '', activityId: '', revenue12: '', monthlyRevenue: '', icms: '', meiDas: String(MEI_DAS_ESTIMATE) };
const brl = value => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// Despesas fixas mais comuns; as demais entram pelo botão "Adicionar outra despesa" (key 'other').
const EXPENSES = [['rent', 'Aluguel'], ['staff', 'Funcionários (salários e encargos)'], ['owner', 'Pró-labore'], ['energy', 'Energia'], ['water', 'Água'], ['internet', 'Internet e telefone'], ['accounting', 'Contador'], ['software', 'Sistemas e assinaturas']];
const MAX_EXPENSES = 40;
const newExpense = (name = '', value = '') => ({ id: nextId++, key: 'other', name, value });
function startExpenses(data) {
  const saved = data?.expenses;
  const list = EXPENSES.map(([key, name]) => ({ id: key, key, name, value: saved?.find(item => item.key === key)?.value ?? '' }));
  if (saved) return [...list, ...saved.filter(item => item.key === 'other').map(item => newExpense(item.name, item.value))];
  // Quem salvou só o total, antes da lista existir, não perde o valor.
  return Number(data?.fixedExpenses) ? [...list, newExpense('Total informado antes', data.fixedExpenses)] : list;
}
const sumExpenses = list => Math.round(list.reduce((sum, item) => sum + (Number(item.value) || 0), 0) * 100) / 100;
const PRODUCT_FIELDS = ['name', 'cost', 'credit', 'variable', 'card', 'commission', 'margin', 'currentPrice', 'quantity'];
// No link da empresa, o tributário vem do escritório e o restante do que o cliente já salvou.
const taxFields = config => Object.fromEntries(['regime', 'activityId', 'simplesRate', 'revenue12', 'icms', 'meiDas'].filter(key => config[key] !== undefined).map(key => [key, String(config[key])]));
const percent = value => `${(value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const number = value => value === '' ? undefined : Number(value);
const TAX_LABEL = { simples: 'DAS do Simples', hibrido: 'DAS sem CBS/IBS', mei: 'Impostos', presumido: 'IRPJ, CSLL e ICMS' };

function Field({ label, value, onChange, required = false, hint, kind = 'money', name }) {
  const prefix = kind === 'money' ? 'R$' : null;
  return <label className="pl-field"><span>{label}{required && <b aria-label="obrigatório"> *</b>}</span><div className={`pl-input-wrap ${kind === 'percent' ? 'pr-percent' : ''}`}>{prefix && <span aria-hidden="true">{prefix}</span>}<input name={name} value={value} onChange={event => onChange(event.target.value)} type="number" inputMode={kind === 'integer' ? 'numeric' : 'decimal'} step={kind === 'integer' ? '1' : '.01'} min="0" max={kind === 'percent' ? '99.99' : '100000000'} placeholder={kind === 'integer' ? '0' : '0,00'} required={required} />{kind === 'percent' && <em aria-hidden="true">%</em>}</div>{hint && <small>{hint}</small>}</label>;
}
function SaveStatus({ status, onRetry }) {
  const time = status.savedAt && new Date(status.savedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  if (status.state === 'blocked') return <div className="pl-error" role="alert"><AlertTriangle size={18} /><span>{status.message} <button type="button" className="pl-inline" onClick={() => window.location.reload()}>Recarregar</button></span></div>;
  if (status.state === 'error') return <div className="pl-error" role="alert"><AlertTriangle size={18} /><span>Ainda não foi salvo. {status.message} <button type="button" className="pl-inline" onClick={onRetry}>Salvar agora</button></span></div>;
  return <p className="pr-saved" role="status" data-testid="save-status">{status.state === 'saving' ? 'Salvando…' : time ? <><Check size={14} /> Salvo em {time}</> : 'Seus dados são salvos enquanto você preenche.'}</p>;
}
function Row({ label, value, total = false, id, minus = false }) {
  return <div className={`pl-row ${total ? 'pl-row-total' : ''}`}><span>{label}</span><strong data-testid={id}>{minus ? `− ${brl(value)}` : brl(value)}</strong></div>;
}

function productSummary(item) {
  const missing = [item.cost === '' && 'custo', item.margin === '' && 'margem'].filter(Boolean);
  if (missing.length) return { missing: true, text: `Falta informar ${missing.join(' e ')}` };
  return { text: `Custo ${brl(Number(item.cost))} · margem ${percent(Number(item.margin) / 100)}` };
}
function ExpandAll({ ids, open, onChange, label }) {
  const all = ids.every(id => open.has(id));
  return <button type="button" className="pr-expand-all" onClick={() => onChange(new Set(all ? [] : ids))} aria-label={`${all ? 'Recolher' : 'Expandir'} todos os ${label}`}>{all ? 'Recolher todos' : 'Expandir todos'}</button>;
}
const toggled = (set, id) => { const next = new Set(set); if (!next.delete(id)) next.add(id); return next; };

export default function PricingCalculator({ portal = null }) {
  const [company, setCompany] = useState(() => portal ? { ...initialCompany, ...taxFields(portal.config), monthlyRevenue: portal.data?.monthlyRevenue ?? '' } : initialCompany);
  const [expenses, setExpenses] = useState(() => startExpenses(portal?.data));
  const [products, setProducts] = useState(() => portal?.data?.products?.length ? portal.data.products.map(item => ({ ...newProduct(), ...item })) : [newProduct()]);
  // Com vários produtos, cada um vira uma linha resumida que abre ao clicar (no formulário e no resultado).
  const [openProducts, setOpenProducts] = useState(() => new Set(products.length === 1 ? [products[0].id] : []));
  const [openResults, setOpenResults] = useState(() => new Set());
  const [tab, setTab] = useState('company');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  useEffect(() => { const old = document.title; document.title = 'Calculadora de preço de venda 2027 | Young Contábil'; return () => { document.title = old; }; }, []);
  const invalidate = () => { setResult(null); setError(''); setAnalysis(null); setAnalysisError(''); };
  const config = portal?.config;
  const firstConfig = useRef(config);
  useEffect(() => {
    if (!config || config === firstConfig.current) return;
    firstConfig.current = config;
    setCompany(current => ({ ...current, ...taxFields(config) })); invalidate();
  }, [config]);
  // Salva quando o cliente muda algo (não ao abrir a página).
  const onChange = portal?.onChange;
  const { monthlyRevenue } = company;
  const totalExpenses = sumExpenses(expenses);
  const lastSaved = useRef(null);
  useEffect(() => {
    if (!onChange) return;
    const data = { monthlyRevenue, fixedExpenses: String(sumExpenses(expenses)), expenses: expenses.map(({ key, name, value }) => ({ key, name, value })), products: products.map(item => Object.fromEntries(PRODUCT_FIELDS.map(key => [key, item[key]]))) };
    const text = JSON.stringify(data);
    if (lastSaved.current !== null && lastSaved.current !== text) onChange(data);
    lastSaved.current = text;
  }, [onChange, monthlyRevenue, expenses, products]);
  const changeCompany = name => value => { setCompany(current => ({ ...current, [name]: value })); invalidate(); };
  const changeExpense = (id, name) => value => { setExpenses(list => list.map(item => item.id === id ? { ...item, [name]: value } : item)); invalidate(); };
  const addExpense = () => { setExpenses(list => [...list, newExpense()]); invalidate(); };
  const removeExpense = id => { setExpenses(list => list.filter(item => item.id !== id)); invalidate(); };
  const changeProduct = (id, name) => value => { setProducts(list => list.map(item => item.id === id ? { ...item, [name]: value } : item)); invalidate(); };
  function addProduct() {
    const item = newProduct();
    flushSync(() => { setProducts(list => [...list, item]); setOpenProducts(new Set([item.id])); invalidate(); });
    document.getElementById(`pr-name-${item.id}`)?.focus();
  }
  // Campo com problema em produto recolhido: abre antes de o navegador apontar o erro.
  function revealInvalid(event) {
    const hidden = [...event.currentTarget.form.querySelectorAll('.pr-product-body[hidden]')].filter(body => body.querySelector(':invalid')).map(body => Number(body.dataset.product));
    if (hidden.length) flushSync(() => setOpenProducts(current => new Set([...current, ...hidden])));
  }
  function removeProduct(id) { setProducts(list => list.filter(item => item.id !== id)); invalidate(); }
  function goToProducts() {
    if (!company.regime) { setError('Selecione o regime de tributação da empresa.'); return; }
    setError(''); setTab('products');
  }
  function simulate(event) {
    event.preventDefault();
    try {
      const wrong = expenses.find(item => Number(item.value) < 0);
      if (wrong) throw new Error(`${wrong.name || 'Outra despesa'}: informe um valor positivo.`);
      const calculation = calculatePricing({
        ...company, simplesRate: number(company.simplesRate ?? ''), revenue12: number(company.revenue12), monthlyRevenue: number(company.monthlyRevenue), fixedExpenses: totalExpenses, icms: number(company.icms), meiDas: number(company.meiDas),
        products: products.map((item, index) => ({ name: item.name.trim() || `Produto ${index + 1}`, cost: number(item.cost), credit: number(item.credit), variable: number(item.variable) ?? 0, card: number(item.card), commission: number(item.commission), margin: number(item.margin), currentPrice: number(item.currentPrice), quantity: number(item.quantity) })),
      });
      setResult(calculation); setError(''); setAnalysis(null); setAnalysisError('');
      window.requestAnimationFrame(() => document.getElementById('pr-result-title')?.focus({ preventScroll: true }));
    } catch (failure) { setResult(null); setError(failure.message); }
  }
  async function analyze() {
    if (!result || analyzing) return;
    setAnalyzing(true); setAnalysisError('');
    try {
      const response = await fetch(`${API}/public/pricing-analysis`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ summary: analysisSummary(result) }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'A análise por IA não está disponível agora.');
      setAnalysis(body);
    } catch (failure) { setAnalysisError(failure.message && !/fetch/i.test(failure.message) ? failure.message : 'Não foi possível falar com a IA. Tente novamente.'); }
    finally { setAnalyzing(false); }
  }
  async function download() {
    if (!result || exporting) return;
    setExporting(true); setError('');
    try {
      const { createPricingPdf } = await import('../utils/pricingPdf');
      const blob = await createPricingPdf(result, analysis, portal?.name);
      const url = URL.createObjectURL(blob); const link = document.createElement('a');
      link.href = url; link.download = 'precificacao-produtos-2027.pdf'; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { setError('Não foi possível gerar o PDF. Tente novamente.'); }
    finally { setExporting(false); }
  }
  async function share() {
    try { await navigator.clipboard.writeText(`${window.location.origin}${PATH}`); setCopied(true); window.setTimeout(() => setCopied(false), 2500); }
    catch { setError('Não foi possível copiar o link. O endereço desta página pode ser compartilhado diretamente.'); }
  }
  function reset() { const item = newProduct(); setCompany(initialCompany); setExpenses(startExpenses()); setProducts([item]); setOpenProducts(new Set([item.id])); invalidate(); setTab('company'); }
  const tabs = [['company', Building2, 'Empresa'], ['products', Package, 'Produtos']];
  const regime = company.regime;
  const credits = regime === 'presumido' || regime === 'hibrido';
  const many = products.length > 1;
  const productIds = products.map(item => item.id);
  const vat = result && result.company.vatRate > 0;
  return <div className="pl-page">
    <header className="pl-top"><div className="pl-container pl-top-inner"><a href={portal ? undefined : PATH} aria-label="Young Contábil · calculadora"><span className="pl-brand"><img src="/content/young-logo-official-v2.png" alt="Young Contábil" /></span></a><span className="pl-top-note"><ShieldCheck size={16} /> {portal ? 'Link exclusivo da sua empresa' : 'Acesso livre · sem cadastro'}</span></div></header>
    <main className="pl-container">
      <div className="pl-heading"><div><span className="pl-kicker">REGRAS DE 2027 · CBS E IBS · SIMPLES, MEI E LUCRO PRESUMIDO</span><h1>{portal ? portal.name : 'Calculadora de preço de venda'}</h1><p>{portal ? 'Calculadora de preço de venda. Os impostos já estão configurados: preencha o faturamento, as despesas e os seus produtos.' : 'Do custo do produto ao preço certo em 2027, com impostos, taxas, despesas e o lucro que você quer ter.'}</p></div>{portal ? <SaveStatus status={portal.status} onRetry={portal.onRetry} /> : <button type="button" className="pl-button pl-secondary" onClick={share}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Link copiado' : 'Compartilhar'}</button>}</div>
      <div className="pl-workspace">
        <section className="pl-form-section" aria-label="Dados da simulação">
          <div className="pl-tabs" role="tablist" aria-label="Etapas da simulação">{tabs.map(([key, Icon, label]) => <button key={key} type="button" role="tab" id={`pr-tab-${key}`} aria-selected={tab === key} aria-controls={`pr-panel-${key}`} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)} onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); const next = event.key === 'Home' ? 'company' : event.key === 'End' ? 'products' : tab === 'company' ? 'products' : 'company'; setTab(next); document.getElementById(`pr-tab-${next}`)?.focus(); } }}><Icon size={17} />{label}</button>)}</div>
          <div role="tabpanel" id="pr-panel-company" aria-labelledby="pr-tab-company" hidden={tab !== 'company'}>
            <div className="pl-section-heading"><span>01</span><h2>Dados da empresa</h2></div>
            {portal ? <div className="pl-classification" data-testid="tax-config"><strong>{REGIMES.find(item => item.id === regime)?.label}</strong><p>{ACTIVITIES.find(item => item.id === company.activityId)?.label}{credits || regime === 'simples' ? '' : ` · DAS de ${brl(Number(company.meiDas))} por mês`}{regime === 'presumido' ? ` · ICMS de ${percent(Number(company.icms) / 100)}` : ''}{regime === 'simples' || regime === 'hibrido' ? (company.simplesRate ? ` · alíquota de ${percent(Number(company.simplesRate) / 100)}` : ` · receita de 12 meses: ${brl(Number(company.revenue12))}`) : ''}</p><p>Configurado pela sua contabilidade. Se algo mudou, avise o escritório.</p></div> : <>
            <label className="pl-field"><span>Regime de tributação <b aria-label="obrigatório">*</b></span><select value={regime} onChange={event => changeCompany('regime')(event.target.value)}><option value="">Selecione o regime</option>{REGIMES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            {regime === 'simples' && <div className="pl-classification"><strong>CBS e IBS dentro do DAS</strong><p>Em 2027 a CBS e o IBS ocupam no DAS o lugar do PIS e da COFINS. Quem compra de você aproveita crédito só dessa parte.</p></div>}
            {regime === 'hibrido' && <div className="pl-classification"><strong>CBS e IBS por fora do DAS · 10,5%</strong><p>O DAS fica menor e a CBS/IBS é destacada na nota, com crédito das suas compras. Quem compra de você aproveita o crédito integral.</p></div>}
            <label className="pl-field"><span>Tipo de atividade <b aria-label="obrigatório">*</b></span><select value={company.activityId} onChange={event => changeCompany('activityId')(event.target.value)}><option value="">Selecione</option>{ACTIVITIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            {(regime === 'simples' || regime === 'hibrido') && <Field label="Receita bruta dos últimos 12 meses" value={company.revenue12} onChange={changeCompany('revenue12')} required hint="Define a faixa e a alíquota do Simples. Empresa nova: informe 0." />}
            {regime === 'mei' && <Field label="DAS mensal do MEI" value={company.meiDas} onChange={changeCompany('meiDas')} required hint={`Estimativa de 2027: ${brl(MEI_DAS_ESTIMATE)} (5% do salário mínimo previsto de ${brl(MINIMUM_WAGE_FORECAST)} + R$ 1,00 de ICMS). Ajuste quando sair a guia de 2027. Entra nas despesas fixas.`} />}
            {regime === 'presumido' && <Field label="Alíquota de ICMS da venda" kind="percent" value={company.icms} onChange={changeCompany('icms')} required hint="Alíquota que incide na sua venda. IRPJ e CSLL (2,28%) entram sozinhos; CBS/IBS de 10,5% são somados por fora, sem o ICMS na base." />}
            </>}
            <Field label="Faturamento médio por mês" value={company.monthlyRevenue} onChange={changeCompany('monthlyRevenue')} required hint={credits ? 'Sem CBS/IBS. Usado para dividir as despesas fixas entre as vendas.' : 'Usado para dividir as despesas fixas entre as vendas.'} />
            <fieldset className="pr-expenses">
              <legend>Despesas fixas por mês</legend>
              <small>Preencha só o que a empresa tem. Não inclua o custo dos produtos{regime === 'mei' ? ' nem o DAS, que já é somado' : ' nem os impostos sobre as vendas'}.</small>
              {expenses.map(item => <div key={item.id} className="pr-expense">
                {item.key === 'other' ? <input className="pr-expense-name" value={item.name} onChange={event => changeExpense(item.id, 'name')(event.target.value)} placeholder="Nome da despesa" aria-label="Nome da despesa" maxLength={80} /> : <label htmlFor={`pr-expense-${item.id}`}>{item.name}</label>}
                <div className="pl-input-wrap"><span aria-hidden="true">R$</span><input id={`pr-expense-${item.id}`} aria-label={item.key === 'other' ? `Valor de ${item.name || 'outra despesa'}` : undefined} value={item.value} onChange={event => changeExpense(item.id, 'value')(event.target.value)} type="number" inputMode="decimal" step=".01" min="0" max="100000000" placeholder="0,00" /></div>
                {item.key === 'other' && <button type="button" onClick={() => removeExpense(item.id)} aria-label={`Remover ${item.name || 'despesa'}`}><Trash2 size={15} /></button>}
              </div>)}
              {expenses.length < MAX_EXPENSES && <button type="button" className="pl-button pl-secondary pl-full" onClick={addExpense}><Plus size={16} /> Adicionar outra despesa</button>}
              <p className="pr-expense-total"><span>Total das despesas fixas</span><strong data-testid="expenses-total">{brl(totalExpenses)}</strong></p>
            </fieldset>
            <button type="button" className="pl-button pl-primary pl-full" onClick={goToProducts}>Continuar <ArrowRight size={17} /></button>
          </div>
          <div role="tabpanel" id="pr-panel-products" aria-labelledby="pr-tab-products" hidden={tab !== 'products'}>
            <form onSubmit={simulate}>
              <div className="pl-section-heading"><span>02</span><h2>Produtos{many ? ` (${products.length})` : ''}</h2>{many && <ExpandAll ids={productIds} open={openProducts} onChange={setOpenProducts} label="produtos" />}</div>
              {products.map((item, index) => { const open = openProducts.has(item.id), summary = productSummary(item); return <fieldset key={item.id} className="pr-product" aria-label={`Produto ${index + 1}`}>
                <div className="pr-product-head"><button type="button" className="pr-toggle" aria-expanded={open} aria-controls={`pr-product-${item.id}`} onClick={() => setOpenProducts(current => toggled(current, item.id))}><ChevronDown size={18} /><span><b>{item.name.trim() || `Produto ${index + 1}`}</b><small className={summary.missing ? 'pr-missing' : ''}>{summary.text}</small></span></button>{many && <button type="button" className="pr-remove" onClick={() => removeProduct(item.id)} aria-label={`Remover ${item.name || `produto ${index + 1}`}`}><Trash2 size={16} /></button>}</div>
                <div className="pr-product-body" id={`pr-product-${item.id}`} data-product={item.id} hidden={!open}>
                <label className="pl-field"><span>Nome do produto</span><input id={`pr-name-${item.id}`} value={item.name} onChange={event => changeProduct(item.id, 'name')(event.target.value)} placeholder={`Produto ${index + 1}`} maxLength={80} /></label>
                <div className="pr-grid">
                  <Field label="Custo do produto" value={item.cost} onChange={changeProduct(item.id, 'cost')} required hint="Valor pago na compra ou produção, por unidade." />
                  {credits && <Field label="Crédito de CBS/IBS da compra" value={item.credit} onChange={changeProduct(item.id, 'credit')} hint="Por unidade, destacado na nota do fornecedor." />}
                  <Field label="Frete e outros custos" value={item.variable} onChange={changeProduct(item.id, 'variable')} hint="Por unidade: frete, embalagem, tarifa fixa." />
                  <Field label="Taxa de cartão ou marketplace" kind="percent" value={item.card} onChange={changeProduct(item.id, 'card')} />
                  <Field label="Comissão de venda" kind="percent" value={item.commission} onChange={changeProduct(item.id, 'commission')} />
                  <Field label="Margem de lucro desejada" kind="percent" value={item.margin} onChange={changeProduct(item.id, 'margin')} required hint="Lucro sobre a venda, depois de tudo pago." />
                  <Field label="Preço que você cobra hoje" value={item.currentPrice} onChange={changeProduct(item.id, 'currentPrice')} hint="Opcional. Valor final pago pelo cliente." />
                  <Field label="Unidades vendidas por mês" kind="integer" value={item.quantity} onChange={changeProduct(item.id, 'quantity')} hint="Opcional. Melhora o ponto de equilíbrio." />
                </div>
                </div>
              </fieldset>; })}
              {products.length < 50 && <button type="button" className="pl-button pl-secondary pl-full pr-add" onClick={addProduct}><Plus size={17} /> Adicionar produto</button>}
              <button type="submit" className="pl-button pl-primary pl-full" onClick={revealInvalid} disabled={exporting}><Calculator size={18} /> Calcular preços</button>
              {!portal && <button type="button" className="pl-reset" onClick={reset}><RotateCcw size={15} /> Limpar dados</button>}
            </form>
          </div>
          {error && <div className="pl-error" role="alert"><AlertTriangle size={18} /><span>{error}</span></div>}
          <p className="pl-privacy"><ShieldCheck size={14} /> {portal ? 'O que você preenche fica salvo e pode ser visto pela sua contabilidade. Não repasse este link: quem o tiver consegue ver e alterar os dados.' : 'Os valores ficam só no seu navegador.'} Se você pedir a análise por IA, os números da simulação são enviados para a análise e não ficam gravados.</p>
        </section>
        <section className="pl-results" aria-label="Resultado da simulação" aria-live="polite">
          {!result ? <div className="pl-empty"><Calculator size={32} /><h2>Seus preços de venda</h2><p>Informe os dados da empresa e o custo de cada produto para ver o preço sugerido em 2027, o lucro e quanto precisa vender por mês.</p><div className="pl-empty-lines"><span>Preço sugerido<strong>—</strong></span><span>Lucro por unidade<strong>—</strong></span><span>Faturamento para pagar as despesas<strong>—</strong></span></div></div> : <>
            <div className="pl-result-head"><h2 id="pr-result-title" tabIndex={-1}>Seus preços de venda</h2><span>{result.company.regime.label.replace(/ \(.*\)$/, '')} · regras de {result.year}</span></div>
            <div className={`pr-summary ${vat ? 'pr-summary-3' : ''}`}><div><span>Impostos no preço</span><strong data-testid="tax-rate">{percent(result.company.insideRate)}</strong></div>{vat && <div><span>CBS/IBS por fora</span><strong data-testid="vat-rate">{percent(result.company.vatRate * result.company.vatBase)}</strong></div>}<div><span>Despesas fixas no preço</span><strong data-testid="fixed-rate">{percent(result.company.fixedRate)}</strong></div></div>
            {many && <div className="pr-list-head"><span>{result.products.length} produtos · clique para ver os detalhes</span><ExpandAll ids={productIds} open={openResults} onChange={setOpenResults} label="resultados" /></div>}
            {many && <div className="pr-columns" aria-hidden="true"><span>Produto</span><span>{vat ? 'Preço final' : 'Preço sugerido'}</span><span>Lucro por un.</span></div>}
            {result.products.map((item, index) => { const id = products[index].id, open = !many || openResults.has(id); return <article key={id} className={many ? 'pr-result pr-result-compact' : 'pr-result'} data-testid={`product-${index}`}>
              {many ? <h3><button type="button" className="pr-result-toggle" aria-expanded={open} aria-controls={`pr-result-${id}`} onClick={() => setOpenResults(current => toggled(current, id))}><span className="pr-result-name"><ChevronDown size={17} /><span>{item.name}{item.current?.profit < 0 && <em>Prejuízo no preço atual</em>}</span></span><strong data-testid={`price-${index}`} aria-label={`Preço sugerido ${brl(item.price)}`}>{brl(item.price)}</strong><span className="pr-result-profit" aria-label={`Lucro por unidade ${brl(item.profit)}`}>{brl(item.profit)}</span></button></h3> : <h3>{item.name}</h3>}
              <div className="pr-result-body" id={`pr-result-${id}`} hidden={!open}>
              <div className="pl-main-result">{!many && <><span>Preço de venda sugerido{vat ? ' · valor final ao cliente' : ''}</span><strong data-testid={`price-${index}`}>{brl(item.price)}</strong></>}<p>{vat ? <>{brl(item.net)} do produto + <span data-testid={`vat-${index}`}>{brl(item.vat)}</span> de CBS/IBS destacados na nota · </> : null}markup de {item.markup.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}× sobre o custo</p></div>
              <div className="pl-breakdown">
                <Row label="Custo do produto" value={item.cost} />
                {item.credit > 0 && <Row label="Crédito de CBS/IBS da compra" value={item.credit} minus />}
                {item.variable > 0 && <Row label="Frete e outros custos" value={item.variable} />}
                {result.company.insideRate > 0 && <Row label={`${TAX_LABEL[result.company.regime.id]} · ${percent(result.company.insideRate)}`} value={item.insideTaxes} />}
                {item.cardRate > 0 && <Row label={`Cartão ou marketplace · ${percent(item.cardRate)}`} value={item.card} />}
                {item.commissionRate > 0 && <Row label={`Comissão · ${percent(item.commissionRate)}`} value={item.commission} />}
                <Row label="Margem de contribuição" value={item.contribution} total id={`contribution-${index}`} />
                <Row label={`Despesas fixas · ${percent(result.company.fixedRate)}`} value={item.fixedShare} />
                <Row label={`Lucro por unidade · ${percent(item.profitRate)}`} value={item.profit} total id={`profit-${index}`} />
                {vat && <Row label="CBS/IBS a pagar depois do crédito" value={item.vatDue} id={`vat-due-${index}`} />}
              </div>
              {result.company.buyerCreditRate > 0 && <p className="pr-credit">Crédito de CBS/IBS para empresa que compra de você: <b data-testid={`buyer-credit-${index}`}>{brl(item.buyerCredit)}</b> por unidade{result.company.regime.id === 'simples' ? ' (só a parte paga no DAS)' : ''}.</p>}
              {result.company.totalFixed > 0 && <p className="pl-factor">Para pagar as despesas fixas vendendo só este produto: <b data-testid={`units-${index}`}>{item.breakEvenUnits.toLocaleString('pt-BR')} unidades por mês</b> ({brl(item.breakEvenRevenue)}{vat ? ' sem CBS/IBS' : ''}).</p>}
              {item.current && <div className={`pr-current ${item.current.profit < 0 ? 'pl-warning' : ''}`}><span>No preço atual de {brl(item.current.price)}</span><strong data-testid={`current-profit-${index}`}>{item.current.profit < 0 ? 'Prejuízo' : 'Lucro'} de {brl(Math.abs(item.current.profit))} por unidade · {percent(item.current.profitRate)}</strong></div>}
              </div>
            </article>; })}
            {result.company.totalFixed > 0 && <div className="pl-tax-total pr-breakeven"><div><span>Faturamento mínimo para pagar as despesas</span><strong data-testid="break-even">{brl(result.breakEvenRevenue)}</strong></div><p>Despesas fixas de {brl(result.company.totalFixed)}{result.company.extraFixed ? ' (com o DAS do MEI)' : ''} ÷ margem de contribuição de {percent(result.contributionRate)}{result.products.length > 1 ? (result.mix === 'quantity' ? ', pelas unidades vendidas de cada produto' : ', pela média dos produtos') : ''}{vat ? '. Valor sem CBS/IBS' : ''}. Abaixo disso a empresa tem prejuízo.</p></div>}
            {result.warnings.map(warning => <div key={warning} className="pl-warning pl-warning-block"><AlertTriangle size={17} /><p>{warning}</p></div>)}
            <section className="pr-ai" aria-label="Análise com inteligência artificial">
              <div className="pr-ai-head"><Sparkles size={18} /><h3>Análise do cenário com IA</h3></div>
              {!analysis ? <>
                <p>A IA lê os números desta simulação e aponta o que merece atenção: margens, taxas, despesas e o efeito dos tributos de 2027.</p>
                <button type="button" className="pl-button pl-primary pl-full" onClick={analyze} disabled={analyzing}><Sparkles size={17} />{analyzing ? 'Analisando…' : 'Analisar com IA'}</button>
              </> : <div data-testid="ai-analysis">
                <p className="pr-ai-summary">{analysis.summary}</p>
                <ul>{analysis.points.map(point => <li key={point.title}><b>{point.title}</b> {point.text}</li>)}</ul>
                {analysis.cautions.length > 0 && <p className="pr-ai-caution">{analysis.cautions.join(' ')}</p>}
              </div>}
              {analysisError && <div className="pl-error" role="alert"><AlertTriangle size={18} /><span>{analysisError}</span></div>}
              <small>Texto gerado por inteligência artificial, apenas como orientação. Pode conter erros: confira com sua contabilidade.</small>
            </section>
            <details className="pl-details"><summary>Como o preço é calculado</summary><p>Preço sem CBS/IBS = (custo do produto − crédito da compra + frete e outros custos) ÷ (1 − impostos no preço − despesas fixas − margem − cartão e comissão). Cartão e comissão incidem sobre o valor final, com CBS/IBS. O resultado é arredondado para cima no centavo.</p>{vat && <p>Valor final = preço sem CBS/IBS + CBS/IBS de {percent(result.company.vatRate)} sobre {result.company.vatBase < 1 ? 'o preço sem o ICMS' : 'o preço'}. A CBS/IBS é repassada ao cliente e paga descontando o crédito das compras; por isso não reduz o lucro.</p>}<p>Margem de contribuição = preço sem CBS/IBS − custos do produto − impostos no preço − cartão − comissão. É o que sobra de cada venda para pagar as despesas fixas e gerar lucro.</p>{portal && result.company.detail.band === null && <p>Simples: alíquota de {percent(result.company.detail.effective)} informada pela contabilidade{result.company.regime.id === 'hibrido' ? `, sem a parte de CBS/IBS (${percent(result.company.detail.share)} do DAS)` : ''}.</p>}{result.company.detail.band && <p>Simples: faixa {result.company.detail.band}, alíquota nominal {percent(result.company.detail.nominal)}, parcela a deduzir {brl(result.company.detail.deduction)}, alíquota efetiva {percent(result.company.detail.effective)}{result.company.regime.id === 'hibrido' ? `, sem a parte de CBS/IBS (${percent(result.company.detail.share)} do DAS)` : ''}.</p>}</details>
            <button type="button" onClick={download} disabled={exporting} className="pl-button pl-secondary pl-full"><Download size={17} />{exporting ? 'Gerando PDF…' : 'Baixar preços em PDF'}</button>
          </>}
        </section>
      </div>
      <section className="pl-footnotes"><h2>Premissas da simulação</h2><ul>{ASSUMPTIONS.map(note => <li key={note}>{note}</li>)}</ul><details><summary>Fontes oficiais e regras de 2027</summary><p>Última conferência: 14/12/2026. A CBS de 2027 foi fixada pelo Senado em 09/12/2026; o salário mínimo de 2027 ainda não foi publicado.</p><div className="pl-sources">{TAX_SOURCES.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.label}<ExternalLink size={14} /></a>)}</div></details></section>
    </main>
    <footer className="pl-bottom"><div className="pl-container"><span>Young Contábil</span><span>Clareza para cuidar da sua empresa.</span></div></footer>
  </div>;
}
