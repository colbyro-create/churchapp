-- CreateTable
CREATE TABLE "saved_lists" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "owner_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "saved_lists_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_lists_deleted_at_idx" ON "saved_lists"("deleted_at");

-- AddForeignKey
ALTER TABLE "saved_lists" ADD CONSTRAINT "saved_lists_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "saved_lists" ENABLE ROW LEVEL SECURITY;
