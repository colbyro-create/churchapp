-- CreateEnum
CREATE TYPE "AuthAttemptKind" AS ENUM ('password', 'email_code', 'email_send', 'password_reset');

-- CreateTable
CREATE TABLE "auth_attempts" (
    "id" TEXT NOT NULL,
    "kind" "AuthAttemptKind" NOT NULL,
    "email" TEXT NOT NULL,
    "ip" TEXT,
    "succeeded" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_attempts_email_kind_created_at_idx" ON "auth_attempts"("email", "kind", "created_at");

-- CreateIndex
CREATE INDEX "auth_attempts_ip_kind_created_at_idx" ON "auth_attempts"("ip", "kind", "created_at");


-- Every table has RLS on with no policies (docs/07 § 3.3).
ALTER TABLE "auth_attempts" ENABLE ROW LEVEL SECURITY;
