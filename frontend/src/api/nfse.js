import api from './client';

export function listNfseClients() {
  return api.get('/nfse/clients').then((res) => res.data);
}

export function uploadClientCertificate(clientId, file, passphrase) {
  const form = new FormData();
  form.append('file', file);
  form.append('passphrase', passphrase);
  return api.post(`/nfse/clients/${clientId}/certificate`, form).then((res) => res.data);
}

export function removeClientCertificate(clientId) {
  return api.delete(`/nfse/clients/${clientId}/certificate`);
}

export function syncNfse(clientId, { refazer = false } = {}) {
  return api.post(`/nfse/clients/${clientId}/sync`, null, { params: refazer ? { refazer: 1 } : undefined }).then((res) => res.data);
}

export function listNfseDocuments(clientId, params) {
  return api.get(`/nfse/clients/${clientId}/documents`, { params }).then((res) => res.data);
}

function saveBlob(response, fallbackName) {
  const header = response.headers['content-disposition'] || '';
  const name = (header.match(/filename="([^"]+)"/) || [])[1] || fallbackName;
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadNfseXml(documentId, fallbackName) {
  const response = await api.get(`/nfse/documents/${documentId}/xml`, { responseType: 'blob' });
  saveBlob(response, fallbackName);
}

export async function downloadNfseZip(clientId, params, clientName = '') {
  const response = await api.get(`/nfse/clients/${clientId}/zip`, { params, responseType: 'blob' });
  const [year, month] = String(params.mes).split('-');
  const safeName = clientName.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
  saveBlob(response, `NFSe_${safeName ? `${safeName}_` : ''}${month}${year}.zip`);
}

export function getNotasSummary(mes) {
  return api.get('/nfse/summary', { params: { mes } }).then((res) => res.data);
}

export async function downloadClientAllZip(clientId, mes, clientName = '') {
  const response = await api.get(`/nfse/clients/${clientId}/all-zip`, { params: { mes }, responseType: 'blob' });
  const [year, month] = String(mes).split('-');
  const safeName = clientName.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
  saveBlob(response, `Notas_${safeName ? `${safeName}_` : ''}${month}${year}.zip`);
  return Number(response.headers['x-arquivos-faltando'] || 0);
}

export async function downloadAllClientsZip(mes) {
  const response = await api.get('/nfse/all-zip', { params: { mes }, responseType: 'blob', timeout: 300000 });
  const [year, month] = String(mes).split('-');
  saveBlob(response, `Notas_todos_os_clientes_${month}${year}.zip`);
  return Number(response.headers['x-arquivos-faltando'] || 0);
}

// Envia um lote de XMLs (File/Blob com nome) para importação.
export function importXmlBatch(files) {
  const form = new FormData();
  files.forEach(({ name, blob }) => form.append('files', blob, name));
  return api.post('/nfse/import', form).then((res) => res.data);
}

export function syncNfce(clientId) {
  return api.post(`/nfse/clients/${clientId}/nfce/sync`).then((res) => res.data);
}

export function listNfceDocuments(clientId, params) {
  return api.get(`/nfse/clients/${clientId}/nfce/documents`, { params }).then((res) => res.data);
}

export async function downloadNfceXml(documentId, fallbackName) {
  const response = await api.get(`/nfse/nfce/documents/${documentId}/xml`, { responseType: 'blob' });
  saveBlob(response, fallbackName);
}

export async function downloadNfceZip(clientId, params, clientName = '') {
  const response = await api.get(`/nfse/clients/${clientId}/nfce/zip`, { params, responseType: 'blob' });
  const [year, month] = String(params.mes).split('-');
  const safeName = clientName.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
  saveBlob(response, `NFCe_${safeName ? `${safeName}_` : ''}${month}${year}.zip`);
}

export function getOfficeNfe() {
  return api.get('/nfse/office/nfe').then((res) => res.data);
}

export function syncOfficeNfe() {
  return api.post('/nfse/office/nfe/sync').then((res) => res.data);
}

export function syncNfe(clientId) {
  return api.post(`/nfse/clients/${clientId}/nfe/sync`).then((res) => res.data);
}

export function listNfeDocuments(clientId, params) {
  return api.get(`/nfse/clients/${clientId}/nfe/documents`, { params }).then((res) => res.data);
}

export async function downloadNfeXml(documentId, fallbackName) {
  const response = await api.get(`/nfse/nfe/documents/${documentId}/xml`, { responseType: 'blob' });
  saveBlob(response, fallbackName);
}

export async function downloadNfeZip(clientId, params, clientName = '') {
  const response = await api.get(`/nfse/clients/${clientId}/nfe/zip`, { params, responseType: 'blob' });
  const [year, month] = String(params.mes).split('-');
  const safeName = clientName.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
  saveBlob(response, `NFe_${safeName ? `${safeName}_` : ''}${month}${year}.zip`);
}
