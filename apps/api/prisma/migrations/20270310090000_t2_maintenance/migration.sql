-- Teknik borç T2-1 (ADR-0086): saklama süresi dolan işlenmiş kargo bildirimleri silinir.
CREATE INDEX "ShippingWebhookEvent_processedAt_idx" ON "ShippingWebhookEvent"("processedAt");
