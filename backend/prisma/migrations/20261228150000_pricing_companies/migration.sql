-- Empresas da calculadora de precificação: o escritório configura os tributos e
-- o cliente preenche e salva os próprios dados por um link secreto.
CREATE TABLE IF NOT EXISTS "pricing_companies" (
    "id" TEXT NOT NULL,
    "accountingFirmId" TEXT NOT NULL,
    "clientId" TEXT,
    "name" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "config" JSONB NOT NULL,
    "configUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data" JSONB,
    "version" INTEGER NOT NULL DEFAULT 0,
    "clientSavedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pricing_companies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "pricing_companies_token_key" ON "pricing_companies"("token");
CREATE INDEX IF NOT EXISTS "pricing_companies_accountingFirmId_idx" ON "pricing_companies"("accountingFirmId");
DO $$ BEGIN
  ALTER TABLE "pricing_companies" ADD CONSTRAINT "pricing_companies_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Guarda os links secretos: só o servidor (dono da tabela) lê, nunca a API pública do Supabase.
ALTER TABLE "pricing_companies" ENABLE ROW LEVEL SECURITY;
