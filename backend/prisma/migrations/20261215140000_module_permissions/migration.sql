-- Permissões por item do menu: por empresa e por pessoa.
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "modules" JSONB;
ALTER TABLE "accounting_firms" ADD COLUMN IF NOT EXISTS "canManageFirms" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "modules" JSONB;

-- A Young Contábil (dona do sistema) cadastra as outras empresas.
UPDATE "accounting_firms" SET "canManageFirms" = true WHERE "id" = 'b1fcab83-23fd-4b1d-bbcd-404bd5653ac3';
