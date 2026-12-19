-- Short invite links (docs/07 § 111).
CREATE TABLE "invite_links" (
    "code" VARCHAR(12) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "target_id" TEXT NOT NULL,
    "opens" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invite_links_pkey" PRIMARY KEY ("code")
);
CREATE UNIQUE INDEX "invite_links_kind_target_id_key" ON "invite_links"("kind", "target_id");
ALTER TABLE "invite_links" ENABLE ROW LEVEL SECURITY;
