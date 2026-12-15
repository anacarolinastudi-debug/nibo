import React from 'react';
import { Navigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { MODULES, canAccess, firstAllowedPath, userModules } from '../lib/modules';

// Esconde do menu lateral (que cada página monta) os itens sem acesso.
// Links simples somem pelo endereço; seções com sub-itens (SideMenuSection) somem inteiras.
function MenuFilter({ user }) {
  const allowed = userModules(user);
  const blocked = MODULES.filter((m) => !allowed.includes(m.key));
  if (!blocked.length) return null;
  const css = blocked.map(({ path }) => `aside nav a[href="${path}"], aside nav div.mb-1:has(> div > a[href="${path}"]) { display: none !important; }`).join('\n');
  return <style>{css}</style>;
}

export default function ProtectedRoute({ children, module }) {
  const { user, checkingSession } = useAuth();

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb] text-sm text-[#52616b]">
        Verificando acesso...
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (module && !canAccess(user, module)) {
    const destino = firstAllowedPath(user);
    if (destino && destino !== window.location.pathname) return <Navigate to={destino} replace />;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f6f8fb] text-sm text-[#52616b]">
        <p className="text-lg font-semibold text-[#3f4548]">Você ainda não tem acesso a nenhuma área do sistema.</p>
        <p>Peça ao administrador da sua empresa para liberar os itens em Configurações › Equipe.</p>
        <Link to="/login" onClick={() => { localStorage.removeItem('token'); localStorage.removeItem('user'); }} className="text-[#16829b] underline">Entrar com outra conta</Link>
      </div>
    );
  }

  return <><MenuFilter user={user} />{children}</>;
}
