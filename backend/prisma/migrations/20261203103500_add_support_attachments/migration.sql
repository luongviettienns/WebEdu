CREATE TABLE "support_attachments" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "mime" VARCHAR(64) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_attachments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_support_attachments_mime_safe" CHECK ("mime" IN ('image/png', 'image/jpeg')),
    CONSTRAINT "chk_support_attachments_size_bounds" CHECK ("size_bytes" > 0 AND "size_bytes" <= 5242880)
);

CREATE INDEX "support_attachments_message_id_idx" ON "support_attachments"("message_id");
CREATE INDEX "support_attachments_ticket_id_idx" ON "support_attachments"("ticket_id");

ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "support_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
