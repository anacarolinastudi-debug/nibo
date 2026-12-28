import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import PricingCalculator from './PricingCalculator';
import './ProLaboreCalculator.css';

// Calculadora de uma empresa cadastrada pelo escritório: o cliente abre pelo link
// secreto, preenche os próprios dados e tudo é salvo no sistema enquanto digita.
const API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
const SAVE_DELAY = 900;

async function request(token, options) {
  let response;
  try { response = await fetch(`${API}/public/pricing/${encodeURIComponent(token)}`, options); }
  catch { throw new Error('Sem conexão com o sistema. Verifique sua internet.'); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Não foi possível falar com o sistema. Tente novamente.'), { status: response.status });
  return body;
}

export default function PricingPortal() {
  const { token } = useParams();
  return <Portal key={token} token={token} />;
}

function Portal({ token }) {
  const [company, setCompany] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState({ state: 'idle' });
  const pending = useRef(null);
  const busy = useRef(false);
  const blocked = useRef(false);
  const version = useRef(0);
  const timer = useRef(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const body = await request(token);
      version.current = body.version;
      setCompany(body);
      setStatus({ state: 'idle', savedAt: body.savedAt });
    } catch (error) { setLoadError(error.message); }
  }, [token]);
  useEffect(() => {
    const robots = document.createElement('meta'); robots.name = 'robots'; robots.content = 'noindex'; document.head.appendChild(robots);
    load();
    return () => { robots.remove(); window.clearTimeout(timer.current); };
  }, [load]);

  // Uma gravação por vez; se algo mudou durante o envio, grava de novo em seguida.
  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (busy.current || blocked.current) return;
    busy.current = true;
    while (pending.current) {
      const data = pending.current; pending.current = null;
      setStatus(current => ({ ...current, state: 'saving' }));
      try {
        const body = await request(token, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: version.current, data }) });
        version.current = body.version;
        setCompany(current => JSON.stringify(current.config) === JSON.stringify(body.config) ? current : { ...current, config: body.config });
        setStatus({ state: 'saved', savedAt: body.savedAt });
      } catch (error) {
        pending.current ??= data;
        blocked.current = error.status === 409 || error.status === 404;
        setStatus(current => ({ ...current, state: blocked.current ? 'blocked' : 'error', message: error.message }));
        break;
      }
    }
    busy.current = false;
  }, [token]);
  const change = useCallback(data => {
    pending.current = data;
    if (blocked.current) return;
    setStatus(current => ({ ...current, state: 'saving' }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY);
  }, [flush]);
  useEffect(() => {
    const warn = event => { if (!blocked.current && (pending.current || busy.current)) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  if (!company) return <div className="pl-page"><main className="pl-container" style={{ padding: '80px 0', textAlign: 'center' }}>
    {loadError ? <><h1 style={{ fontSize: 20, fontWeight: 650 }}>Não foi possível abrir</h1><p role="alert" style={{ margin: '10px 0 20px' }}>{loadError}</p><button type="button" className="pl-button pl-secondary" onClick={load}>Tentar novamente</button></> : <p role="status">Carregando seus dados… Na primeira vez do dia pode levar até um minuto.</p>}
  </main></div>;
  return <PricingCalculator portal={{ ...company, status, onChange: change, onRetry: flush }} />;
}
