// Ferramentas que IAs e automações enxergam pelo servidor MCP do sistema.
// Cada ferramenta recebe o contexto da chave ({ firmId, userId, canWrite }) e
// só enxerga dados do próprio escritório. Nada aqui devolve senhas ou certificados.
const prisma = require('../lib/prisma');
const { resumoDoMes } = require('../services/notasResumo.service');

const onlyDigits = (value) => String(value || '').replace(/\D/g, '');
const STATUS_OBRIGACAO = ['EM_ABERTO', 'EM_ANDAMENTO', 'CONCLUIDA', 'SEM_MOVIMENTO', 'COM_MOVIMENTO'];
const FEITAS = new Set(['CONCLUIDA', 'SEM_MOVIMENTO', 'COM_MOVIMENTO']);
const STATUS_TAREFA = ['PENDING', 'IN_PROGRESS', 'WAITING_CLIENT', 'DONE', 'CANCELED'];
const CATEGORIAS = ['FISCAL', 'CONTABIL', 'FOLHA_PAGAMENTO', 'SOCIETARIO', 'FINANCEIRO', 'DOCUMENTACAO', 'OUTROS'];
const PRIORIDADES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

class ToolError extends Error {}
const fail = (message) => { throw new ToolError(message); };

function parseMes(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) fail('Informe o mês no formato AAAA-MM (ex.: 2026-11).');
  return { year: Number(match[1]), month: Number(match[2]) };
}

function parseDia(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) fail('Informe a data no formato AAAA-MM-DD.');
  const date = new Date(`${value}T12:00:00-03:00`);
  if (Number.isNaN(date.getTime())) fail('Data inválida.');
  return date;
}

const dia = (date) => (date ? new Date(date).toISOString().slice(0, 10) : null);

// Acha um cliente por id, código, CNPJ/CPF ou parte do nome. Ambiguidade vira erro com as opções.
async function resolverCliente(ctx, termo, { incluirArquivados = false } = {}) {
  const texto = String(termo || '').trim();
  if (!texto) fail('Informe o cliente (id, código, CNPJ/CPF ou nome).');
  const base = { accountingFirmId: ctx.firmId, ...(incluirArquivados ? {} : { active: true }) };
  const clientes = await prisma.client.findMany({ where: base, select: { id: true, name: true, code: true, cnpj: true, active: true } });
  const digits = onlyDigits(texto);
  const achados = clientes.filter((c) => c.id === texto)
    .concat(clientes.filter((c) => c.code && String(c.code) === texto))
    .concat(digits.length >= 11 ? clientes.filter((c) => onlyDigits(c.cnpj) === digits) : []);
  if (achados.length) return achados[0];
  const porNome = clientes.filter((c) => c.name.toLowerCase().includes(texto.toLowerCase()));
  if (porNome.length === 1) return porNome[0];
  if (porNome.length > 1) fail(`Mais de um cliente com "${texto}": ${porNome.slice(0, 8).map((c) => `${c.code ? `${c.code} - ` : ''}${c.name}`).join('; ')}. Use o código ou o CNPJ.`);
  return fail(`Nenhum cliente encontrado para "${texto}".`);
}

// Vencimento da obrigação no mês (mesma regra do calendário do sistema).
function vencimentoNoMes(obrigacao, year, month) {
  if (obrigacao.dueControl === false || !obrigacao.dueDay || obrigacao.frequency === 'NONE') return null;
  const m = month - 1;
  if (obrigacao.frequency === 'YEARLY' && Number(obrigacao.ruleMonth || 1) - 1 !== m) return null;
  if (obrigacao.frequency === 'QUARTERLY') {
    const base = obrigacao.ruleMonth ? Number(obrigacao.ruleMonth) - 1 : 0;
    if (((m - base) % 3 + 3) % 3 !== 0) return null;
  }
  const ultimo = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
  const data = new Date(Date.UTC(year, m, Math.min(Math.max(Number(obrigacao.dueDay), 1), ultimo), 12));
  const passo = obrigacao.dueDateRule === 'POSTERGA' ? 1 : -1;
  const sabadoUtil = Boolean(obrigacao.saturdayBusinessDay);
  while (data.getUTCDay() === 0 || (!sabadoUtil && data.getUTCDay() === 6)) data.setUTCDate(data.getUTCDate() + passo);
  return data;
}

async function registrar(ctx, action, entity, entityId) {
  await prisma.auditLog.create({ data: { accountingFirmId: ctx.firmId, userId: ctx.userId, action: `MCP: ${action}`, entity, entityId: entityId || null } }).catch(() => {});
}

const tools = [
  {
    name: 'buscar_clientes',
    title: 'Buscar clientes',
    description: 'Lista os clientes do escritório (código, nome, CNPJ/CPF, regime tributário, estado). Use antes das outras ferramentas para achar o cliente certo.',
    inputSchema: {
      type: 'object',
      properties: {
        busca: { type: 'string', description: 'Parte do nome, código ou CNPJ/CPF. Vazio lista todos.' },
        incluir_arquivados: { type: 'boolean', description: 'Também mostrar clientes arquivados (que saíram do escritório).' },
      },
    },
    async run(ctx, args) {
      const termo = String(args.busca || '').trim().toLowerCase();
      const digits = onlyDigits(termo);
      const rows = await prisma.client.findMany({
        where: { accountingFirmId: ctx.firmId, ...(args.incluir_arquivados ? {} : { active: true }) },
        select: { id: true, code: true, name: true, cnpj: true, personType: true, taxRegime: true, state: true, city: true, email: true, active: true, exitDate: true },
        orderBy: { name: 'asc' },
      });
      const filtrados = rows.filter((c) => !termo || c.name.toLowerCase().includes(termo) || String(c.code || '') === termo || (digits.length >= 4 && onlyDigits(c.cnpj).includes(digits)));
      return {
        total: filtrados.length,
        clientes: filtrados.map((c) => ({
          id: c.id,
          codigo: c.code,
          nome: c.name,
          documento: String(c.cnpj || '').startsWith('PF-') ? null : c.cnpj,
          tipo: c.personType === 'FISICA' ? 'Pessoa física' : 'Pessoa jurídica',
          regime: c.taxRegime,
          cidade: c.city,
          estado: c.state,
          email: c.email,
          arquivado: !c.active,
          data_saida: dia(c.exitDate),
        })),
      };
    },
  },
  {
    name: 'detalhes_cliente',
    title: 'Detalhes do cliente',
    description: 'Cadastro de um cliente, contatos e obrigações vinculadas (com data de início).',
    inputSchema: {
      type: 'object',
      properties: { cliente: { type: 'string', description: 'Id, código, CNPJ/CPF ou nome do cliente.' } },
      required: ['cliente'],
    },
    async run(ctx, args) {
      const found = await resolverCliente(ctx, args.cliente, { incluirArquivados: true });
      const c = await prisma.client.findFirst({
        where: { id: found.id, accountingFirmId: ctx.firmId },
        include: {
          contacts: { select: { name: true, email: true, whatsapp: true, departments: true } },
          obligationLinks: { where: { active: true }, include: { obligation: { select: { name: true, nickname: true, department: true, frequency: true, dueDay: true } } } },
        },
      });
      return {
        id: c.id,
        codigo: c.code,
        nome: c.name,
        documento: String(c.cnpj || '').startsWith('PF-') ? null : c.cnpj,
        regime: c.taxRegime,
        inscricao_estadual: c.stateRegistration,
        inscricao_municipal: c.municipalRegistration,
        endereco: [c.street, c.number, c.complement, c.neighborhood, c.city, c.state, c.cep].filter(Boolean).join(', '),
        atividade: c.activity,
        cnae: c.cnae,
        email: c.email,
        telefone: c.phone,
        arquivado: !c.active,
        data_saida: dia(c.exitDate),
        contatos: c.contacts,
        obrigacoes: c.obligationLinks.map((l) => ({ nome: l.obligation.name, apelido: l.obligation.nickname, departamento: l.obligation.department, frequencia: l.obligation.frequency, dia_vencimento: l.obligation.dueDay, inicio: dia(l.startsAt) })),
      };
    },
  },
  {
    name: 'obrigacoes_do_mes',
    title: 'Obrigações do mês',
    description: 'Obrigações que vencem num mês, com vencimento e situação (em aberto, em andamento, concluída, sem/com movimento) e se estão atrasadas. Pode filtrar por cliente, departamento e situação.',
    inputSchema: {
      type: 'object',
      properties: {
        mes: { type: 'string', description: 'Mês do vencimento, AAAA-MM.' },
        cliente: { type: 'string', description: 'Opcional: id, código, CNPJ/CPF ou nome.' },
        departamento: { type: 'string', description: 'Opcional: parte do nome do departamento (ex.: Fiscal, Pessoal).' },
        situacao: { type: 'string', enum: ['pendentes', 'feitas', 'todas'], description: 'Padrão: todas.' },
      },
      required: ['mes'],
    },
    async run(ctx, args) {
      const { year, month } = parseMes(args.mes);
      const cliente = args.cliente ? await resolverCliente(ctx, args.cliente) : null;
      const links = await prisma.clientObligation.findMany({
        where: { active: true, client: { accountingFirmId: ctx.firmId, active: true }, ...(cliente ? { clientId: cliente.id } : {}) },
        include: { client: { select: { id: true, name: true, code: true } }, obligation: true, statusRecords: { where: { year, month } }, responsible: { select: { name: true } } },
      });
      const hoje = new Date();
      const depto = String(args.departamento || '').toLowerCase();
      const itens = [];
      for (const link of links) {
        if (link.obligation.status !== 'ATIVO') continue;
        if (depto && !String(link.obligation.department || '').toLowerCase().includes(depto)) continue;
        const vencimento = vencimentoNoMes(link.obligation, year, month);
        if (!vencimento) continue;
        if (link.startsAt && vencimento < new Date(link.startsAt).setUTCHours(0, 0, 0, 0)) continue;
        if (link.endsAt && vencimento > new Date(link.endsAt)) continue;
        const status = link.statusRecords[0]?.taskStatus || 'EM_ABERTO';
        const feita = FEITAS.has(status);
        if (args.situacao === 'pendentes' && feita) continue;
        if (args.situacao === 'feitas' && !feita) continue;
        itens.push({
          cliente: `${link.client.code ? `${link.client.code} - ` : ''}${link.client.name}`,
          cliente_id: link.client.id,
          obrigacao: link.obligation.name,
          apelido: link.obligation.nickname,
          departamento: link.obligation.department,
          vencimento: dia(vencimento),
          situacao: status,
          atrasada: !feita && vencimento < hoje,
          responsavel: link.responsible?.name || null,
        });
      }
      itens.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.cliente.localeCompare(b.cliente));
      return { mes: args.mes, total: itens.length, pendentes: itens.filter((i) => !FEITAS.has(i.situacao)).length, atrasadas: itens.filter((i) => i.atrasada).length, obrigacoes: itens };
    },
  },
  {
    name: 'listar_tarefas',
    title: 'Listar tarefas',
    description: 'Tarefas avulsas (Tarefas & Processos): título, cliente, situação, prazo, responsável. Por padrão traz as não concluídas.',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: { type: 'string', description: 'Opcional: id, código, CNPJ/CPF ou nome.' },
        status: { type: 'string', enum: [...STATUS_TAREFA, 'ABERTAS', 'TODAS'], description: 'Padrão ABERTAS (tudo que não está DONE nem CANCELED).' },
        vencendo_ate: { type: 'string', description: 'Opcional: só tarefas com prazo até esta data, AAAA-MM-DD.' },
      },
    },
    async run(ctx, args) {
      const cliente = args.cliente ? await resolverCliente(ctx, args.cliente) : null;
      const ate = parseDia(args.vencendo_ate);
      const status = args.status || 'ABERTAS';
      const where = {
        client: { accountingFirmId: ctx.firmId, active: true },
        ...(cliente ? { clientId: cliente.id } : {}),
        ...(status === 'ABERTAS' ? { status: { notIn: ['DONE', 'CANCELED'] } } : status === 'TODAS' ? {} : { status }),
        ...(ate ? { dueDate: { lte: ate } } : {}),
      };
      const rows = await prisma.demand.findMany({ where, orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }], take: 300, include: { client: { select: { name: true, code: true } }, assignedTo: { select: { name: true } } } });
      return {
        total: rows.length,
        tarefas: rows.map((d) => ({ id: d.id, titulo: d.title, descricao: d.description, cliente: `${d.client.code ? `${d.client.code} - ` : ''}${d.client.name}`, status: d.status, prioridade: d.priority, categoria: d.category, prazo: dia(d.dueDate), responsavel: d.assignedTo?.name || null, recorrencia: d.recurrence })),
      };
    },
  },
  {
    name: 'resumo_notas_do_mes',
    title: 'Resumo das notas fiscais do mês',
    description: 'Quantidade e valor das NFS-e, NF-e e NFC-e emitidas e recebidas por cliente num mês (o mesmo da aba "Resumo do mês" de XML de notas).',
    inputSchema: {
      type: 'object',
      properties: {
        mes: { type: 'string', description: 'AAAA-MM.' },
        so_com_notas: { type: 'boolean', description: 'Omitir clientes sem nenhuma nota no mês. Padrão: true.' },
      },
      required: ['mes'],
    },
    async run(ctx, args) {
      parseMes(args.mes);
      const { clientes } = await resumoDoMes(ctx.firmId, args.mes);
      const lista = args.so_com_notas === false ? clientes : clientes.filter((c) => c.total > 0);
      return { mes: args.mes, clientes: lista.map(({ clientId, ...resto }) => ({ cliente_id: clientId, ...resto })) };
    },
  },
  {
    name: 'criar_tarefa',
    title: 'Criar tarefa',
    write: true,
    description: 'Cria uma tarefa avulsa para um cliente em Tarefas & Processos. Fica registrada em nome de quem gerou a chave de acesso.',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: { type: 'string', description: 'Id, código, CNPJ/CPF ou nome do cliente.' },
        titulo: { type: 'string', description: 'Título curto da tarefa.' },
        descricao: { type: 'string' },
        categoria: { type: 'string', enum: CATEGORIAS, description: 'Padrão OUTROS.' },
        prioridade: { type: 'string', enum: PRIORIDADES, description: 'Padrão MEDIUM.' },
        prazo: { type: 'string', description: 'AAAA-MM-DD (opcional).' },
        responsavel_email: { type: 'string', description: 'E-mail de alguém da equipe para ser o responsável (opcional).' },
      },
      required: ['cliente', 'titulo'],
    },
    async run(ctx, args) {
      const cliente = await resolverCliente(ctx, args.cliente);
      const titulo = String(args.titulo || '').trim();
      if (titulo.length < 2) fail('O título precisa ter pelo menos 2 caracteres.');
      if (args.categoria && !CATEGORIAS.includes(args.categoria)) fail(`Categoria inválida. Use: ${CATEGORIAS.join(', ')}.`);
      if (args.prioridade && !PRIORIDADES.includes(args.prioridade)) fail(`Prioridade inválida. Use: ${PRIORIDADES.join(', ')}.`);
      let assignedToId = null;
      if (args.responsavel_email) {
        const user = await prisma.user.findFirst({ where: { accountingFirmId: ctx.firmId, active: true, email: String(args.responsavel_email).trim().toLowerCase(), role: { in: ['ADMIN', 'ACCOUNTANT'] } }, select: { id: true } });
        if (!user) fail('Responsável não encontrado na equipe do escritório.');
        assignedToId = user.id;
      }
      const tarefa = await prisma.demand.create({
        data: {
          title: titulo.slice(0, 200),
          description: args.descricao ? String(args.descricao).slice(0, 5000) : null,
          category: args.categoria || 'OUTROS',
          priority: args.prioridade || 'MEDIUM',
          dueDate: parseDia(args.prazo),
          clientId: cliente.id,
          assignedToId,
          createdById: ctx.userId,
        },
      });
      await registrar(ctx, 'criou tarefa', 'Demand', tarefa.id);
      return { criada: true, id: tarefa.id, titulo: tarefa.title, cliente: cliente.name, prazo: dia(tarefa.dueDate) };
    },
  },
  {
    name: 'atualizar_status_tarefa',
    title: 'Atualizar situação da tarefa',
    write: true,
    description: 'Muda a situação de uma tarefa avulsa (use o id que vem de listar_tarefas).',
    inputSchema: {
      type: 'object',
      properties: {
        tarefa_id: { type: 'string' },
        status: { type: 'string', enum: STATUS_TAREFA },
      },
      required: ['tarefa_id', 'status'],
    },
    async run(ctx, args) {
      if (!STATUS_TAREFA.includes(args.status)) fail(`Situação inválida. Use: ${STATUS_TAREFA.join(', ')}.`);
      const tarefa = await prisma.demand.findFirst({ where: { id: String(args.tarefa_id || ''), client: { accountingFirmId: ctx.firmId } } });
      if (!tarefa) fail('Tarefa não encontrada.');
      await prisma.demand.update({ where: { id: tarefa.id }, data: { status: args.status, completedAt: args.status === 'DONE' ? new Date() : null } });
      await registrar(ctx, `mudou tarefa para ${args.status}`, 'Demand', tarefa.id);
      return { atualizada: true, id: tarefa.id, titulo: tarefa.title, status: args.status };
    },
  },
  {
    name: 'dar_baixa_obrigacao',
    title: 'Dar baixa em obrigação',
    write: true,
    description: 'Marca a situação de uma obrigação de um cliente no mês do vencimento (o mesmo que dar baixa no Calendário). Use o nome ou apelido da obrigação.',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: { type: 'string', description: 'Id, código, CNPJ/CPF ou nome.' },
        obrigacao: { type: 'string', description: 'Nome ou apelido da obrigação (ex.: DAS, FGTS, DCTFWeb mensal).' },
        mes: { type: 'string', description: 'Mês do vencimento, AAAA-MM.' },
        status: { type: 'string', enum: STATUS_OBRIGACAO, description: 'CONCLUIDA, SEM_MOVIMENTO, COM_MOVIMENTO, EM_ANDAMENTO ou EM_ABERTO (desfaz a baixa).' },
      },
      required: ['cliente', 'obrigacao', 'mes', 'status'],
    },
    async run(ctx, args) {
      const { year, month } = parseMes(args.mes);
      if (!STATUS_OBRIGACAO.includes(args.status)) fail(`Situação inválida. Use: ${STATUS_OBRIGACAO.join(', ')}.`);
      const cliente = await resolverCliente(ctx, args.cliente);
      const termo = String(args.obrigacao || '').trim().toLowerCase();
      if (!termo) fail('Informe a obrigação.');
      const links = await prisma.clientObligation.findMany({ where: { clientId: cliente.id, active: true }, include: { obligation: { select: { id: true, name: true, nickname: true } } } });
      const exatos = links.filter((l) => String(l.obligation.nickname || '').toLowerCase() === termo || l.obligation.name.toLowerCase() === termo);
      const parecidos = exatos.length ? exatos : links.filter((l) => l.obligation.name.toLowerCase().includes(termo) || String(l.obligation.nickname || '').toLowerCase().includes(termo));
      if (!parecidos.length) fail(`O cliente ${cliente.name} não tem obrigação vinculada parecida com "${args.obrigacao}".`);
      if (parecidos.length > 1) fail(`Mais de uma obrigação parecida: ${parecidos.map((l) => l.obligation.name).join('; ')}. Seja mais específico.`);
      const link = parecidos[0];
      await prisma.clientObligationStatus.upsert({
        where: { linkId_year_month: { linkId: link.id, year, month } },
        update: { taskStatus: args.status },
        create: { linkId: link.id, year, month, taskStatus: args.status },
      });
      await registrar(ctx, `baixa ${args.status} ${args.mes}`, 'ClientObligation', link.id);
      return { atualizada: true, cliente: cliente.name, obrigacao: link.obligation.name, mes: args.mes, status: args.status };
    },
  },
];

module.exports = { tools, ToolError, _private: { vencimentoNoMes, resolverCliente, parseMes } };
