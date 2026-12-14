-- NF-e emitidas pelos clientes, baixadas com o certificado do escritório (autXML)
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "officeNfeLastNsu" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "officeNfeLastSyncAt" TIMESTAMP(3);
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "officeNfeLastSyncStatus" TEXT;
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "officeNfeLastSyncError" TEXT;
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "officeNfeLastSyncCount" INTEGER;
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "officeNfeNextAllowedAt" TIMESTAMP(3);

-- Cada CNPJ consultado tem a própria numeração (NSU): separa a origem do documento.
ALTER TABLE "nfe_documents" ADD COLUMN IF NOT EXISTS "origem" TEXT NOT NULL DEFAULT 'EMPRESA';
DROP INDEX IF EXISTS "nfe_documents_clientId_nsu_key";
CREATE UNIQUE INDEX IF NOT EXISTS "nfe_documents_clientId_origem_nsu_key" ON "nfe_documents"("clientId", "origem", "nsu");
