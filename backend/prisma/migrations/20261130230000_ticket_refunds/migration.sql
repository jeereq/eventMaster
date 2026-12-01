-- Remboursements de billets (séances annulées, remboursements à la demande).
CREATE TABLE "TicketRefund" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "amountFc" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "phone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "flexPayReference" TEXT NOT NULL,
    "flexPayOrderNumber" TEXT,
    "flexPayProviderReference" TEXT,
    "lastMessage" TEXT,
    "initiatedByUserId" TEXT NOT NULL,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TicketRefund_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TicketRefund_flexPayReference_key" ON "TicketRefund"("flexPayReference");
CREATE UNIQUE INDEX "TicketRefund_flexPayOrderNumber_key" ON "TicketRefund"("flexPayOrderNumber");
CREATE INDEX "TicketRefund_orderId_idx" ON "TicketRefund"("orderId");
CREATE INDEX "TicketRefund_eventId_idx" ON "TicketRefund"("eventId");
CREATE INDEX "TicketRefund_tenantId_idx" ON "TicketRefund"("tenantId");
CREATE INDEX "TicketRefund_status_idx" ON "TicketRefund"("status");

ALTER TABLE "TicketRefund" ADD CONSTRAINT "TicketRefund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TicketOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
