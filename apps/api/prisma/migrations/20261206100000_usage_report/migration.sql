-- Tokens read from and written to the prompt cache, per assistant reply. Null on replies recorded before they were kept.
ALTER TABLE "AgentRun" ADD COLUMN "cacheReadTokens" INTEGER;
ALTER TABLE "AgentRun" ADD COLUMN "cacheWriteTokens" INTEGER;

-- The monthly usage report reads one tenant's messages and replies by date.
CREATE INDEX "Message_tenantId_createdAt_idx" ON "Message"("tenantId", "createdAt");
CREATE INDEX "AgentRun_tenantId_createdAt_idx" ON "AgentRun"("tenantId", "createdAt");
