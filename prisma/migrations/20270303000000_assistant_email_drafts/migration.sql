-- Claude connector (docs/07 § 105): emails Claude drafted for a saved list,
-- so one is only sent after it was shown. Additive.
CREATE TABLE "assistant_email_drafts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "list_id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "recipient_count" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),
    "list_email_id" TEXT,

    CONSTRAINT "assistant_email_drafts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assistant_email_drafts_user_id_created_at_idx" ON "assistant_email_drafts"("user_id", "created_at");

ALTER TABLE "assistant_email_drafts" ENABLE ROW LEVEL SECURITY;
