-- "Son teslimatlar" bandı (giydirme e2, ADR-0107): teslim anına göre son dijital siparişler.
CREATE INDEX "Order_fulfillment_deliveredAt_idx" ON "Order"("fulfillment", "deliveredAt");
