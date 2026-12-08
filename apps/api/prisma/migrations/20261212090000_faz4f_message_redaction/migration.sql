-- Faz 4f (ADR-0029): silinen hesabın iletileri içeriksiz kalır.
ALTER TABLE "Message" ADD COLUMN "redactedAt" TIMESTAMP(3);
