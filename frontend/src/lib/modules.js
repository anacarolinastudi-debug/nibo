// Itens do menu lateral que viram permissões. A mesma lista existe no servidor
// (backend/src/lib/modules.js): ao criar um item novo no menu, inclua nos dois.
export const MODULES = [
  { key: 'obrigacoes', label: 'Obrigações', path: '/' },
  { key: 'tarefas', label: 'Tarefas & Processos', path: '/demandas' },
  { key: 'relacionamento', label: 'Relacionamento', path: '/relacionamento' },
  { key: 'radar_ecac', label: 'Radar e-CAC', path: '/radar-ecac' },
  { key: 'financeiro', label: 'Financeiro', path: '/financeiro' },
  { key: 'conteudos', label: 'Conteúdos', path: '/conteudos' },
  { key: 'atualizacoes', label: 'Atualizações', path: '/atualizacoes' },
  { key: 'estudos', label: 'Estudos', path: '/estudos' },
  { key: 'xml_notas', label: 'XML de notas', path: '/xml-nfse' },
  { key: 'precificacao', label: 'Precificação', path: '/precificacao' },
  { key: 'clientes', label: 'Clientes', path: '/clientes' },
  { key: 'formularios', label: 'Formulários', path: '/formularios' },
  { key: 'configuracoes', label: 'Configurações', path: '/configuracoes' },
];

// Usuário antigo salvo sem a lista (antes desta versão) ou do portal: tudo liberado.
export function userModules(user) {
  if (!user || user.role === 'CLIENT' || !Array.isArray(user.modules)) return MODULES.map((m) => m.key);
  return user.modules;
}

export const canAccess = (user, key) => userModules(user).includes(key);

export function firstAllowedPath(user) {
  const allowed = userModules(user);
  return MODULES.find((m) => allowed.includes(m.key))?.path || null;
}
