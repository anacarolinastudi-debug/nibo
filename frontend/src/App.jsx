import React from 'react';
import { Routes, Route } from 'react-router-dom';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Demands from './pages/Demands';
import Clients from './pages/Clients';
import Financial from './pages/Financial';
import Invoices from './pages/Invoices';
import Payroll from './pages/Payroll';
import Documents from './pages/Documents';
import Obligations from './pages/Obligations';
import Forms from './pages/Forms';
import FormEditor from './pages/FormEditor';
import Relationship from './pages/Relationship';
import RadarEcac from './pages/RadarEcac';
import Settings from './pages/Settings';
import ContentStudio from './pages/ContentStudio';
import Updates from './pages/Updates';
import ProLaboreCalculator from './pages/ProLaboreCalculator';
import PricingCalculator from './pages/PricingCalculator';
import PricingPortal from './pages/PricingPortal';
import PricingCompanies from './pages/PricingCompanies';
import Studies from './pages/Studies';
import NfseXml from './pages/NfseXml';
import ProtectedRoute from './components/ProtectedRoute';

export default function App() {
  return (
    <Routes>
      <Route path="/calculadora-pro-labore" element={<ProLaboreCalculator />} />
      <Route path="/calculadora-precificacao" element={<PricingCalculator />} />
      <Route path="/minha-precificacao/:token" element={<PricingPortal />} />
      <Route path="/login" element={<Login />} />
      <Route path="/registrar" element={<Register />} />
      <Route path="/" element={<ProtectedRoute module="obrigacoes"><Obligations /></ProtectedRoute>} />
      <Route path="/painel-antigo" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/demandas" element={<ProtectedRoute module="tarefas"><Demands /></ProtectedRoute>} />
      <Route path="/clientes" element={<ProtectedRoute module="clientes"><Clients /></ProtectedRoute>} />
      <Route path="/financeiro" element={<ProtectedRoute module="financeiro"><Financial /></ProtectedRoute>} />
      <Route path="/conteudos" element={<ProtectedRoute module="conteudos"><ContentStudio /></ProtectedRoute>} />
      <Route path="/atualizacoes" element={<ProtectedRoute module="atualizacoes"><Updates /></ProtectedRoute>} />
      <Route path="/estudos" element={<ProtectedRoute module="estudos"><Studies /></ProtectedRoute>} />
      <Route path="/xml-nfse" element={<ProtectedRoute module="xml_notas"><NfseXml /></ProtectedRoute>} />
      <Route path="/precificacao" element={<ProtectedRoute module="precificacao"><PricingCompanies /></ProtectedRoute>} />
      <Route path="/notas-fiscais" element={<ProtectedRoute><Invoices /></ProtectedRoute>} />
      <Route path="/folha-pagamento" element={<ProtectedRoute><Payroll /></ProtectedRoute>} />
      <Route path="/documentos" element={<ProtectedRoute><Documents /></ProtectedRoute>} />
      <Route path="/formularios" element={<ProtectedRoute module="formularios"><Forms /></ProtectedRoute>} />
      <Route path="/formularios/:id" element={<ProtectedRoute module="formularios"><FormEditor /></ProtectedRoute>} />
      <Route path="/relacionamento" element={<ProtectedRoute module="relacionamento"><Relationship /></ProtectedRoute>} />
      <Route path="/radar-ecac" element={<ProtectedRoute module="radar_ecac"><RadarEcac /></ProtectedRoute>} />
      <Route path="/configuracoes" element={<ProtectedRoute module="configuracoes"><Settings /></ProtectedRoute>} />
    </Routes>
  );
}
