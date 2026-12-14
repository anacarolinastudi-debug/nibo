-- NFC-e emitidas (SEFAZ-SP: NFCeListagemChaves + NFCeDownloadXML), com o certificado do cliente
ALTER TABLE "client_nfse_configs" ADD COLUMN IF NOT EXISTS "nfceLastSyncAt" TIMESTAMP(3);
ALTER TABLE "client_nfse_configs" ADD COLUMN IF NOT EXISTS "nfceLastSyncStatus" TEXT;
ALTER TABLE "client_nfse_configs" ADD COLUMN IF NOT EXISTS "nfceLastSyncError" TEXT;
ALTER TABLE "client_nfse_configs" ADD COLUMN IF NOT EXISTS "nfceLastSyncCount" INTEGER;
ALTER TABLE "client_nfse_configs" ADD COLUMN IF NOT EXISTS "nfceNextAllowedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "nfce_documents" (
    "id" TEXT NOT NULL,
    "accountingFirmId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "chaveAcesso" TEXT NOT NULL,
    "numero" TEXT,
    "serie" TEXT,
    "dataEmissao" TIMESTAMP(3),
    "valorTotal" DECIMAL(14,2),
    "destinatarioDoc" TEXT,
    "protocolo" TEXT,
    "cancelada" BOOLEAN NOT NULL DEFAULT false,
    "origem" TEXT NOT NULL DEFAULT 'SEFAZ_SP',
    "xmlRef" TEXT NOT NULL,
    "eventosRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "nfce_documents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "nfce_documents_clientId_chaveAcesso_key" ON "nfce_documents"("clientId", "chaveAcesso");
CREATE INDEX IF NOT EXISTS "nfce_documents_accountingFirmId_idx" ON "nfce_documents"("accountingFirmId");
CREATE INDEX IF NOT EXISTS "nfce_documents_clientId_dataEmissao_idx" ON "nfce_documents"("clientId", "dataEmissao");
DO $$ BEGIN
  ALTER TABLE "nfce_documents" ADD CONSTRAINT "nfce_documents_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
