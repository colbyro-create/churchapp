-- CreateEnum
CREATE TYPE "GreetingKind" AS ENUM ('birthday', 'anniversary');

-- CreateEnum
CREATE TYPE "ListEmailStatus" AS ENUM ('pending', 'sent', 'failed');

-- AlterTable
ALTER TABLE "people" ADD COLUMN     "email_opt_out_at" TIMESTAMP(3),
ADD COLUMN     "email_token" TEXT;

-- CreateTable
CREATE TABLE "greetings" (
    "kind" "GreetingKind" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "greetings_pkey" PRIMARY KEY ("kind")
);

-- CreateTable
CREATE TABLE "greeting_sends" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "kind" "GreetingKind" NOT NULL,
    "year" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "greeting_sends_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "list_emails" (
    "id" TEXT NOT NULL,
    "list_id" TEXT,
    "list_name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sent_by_user_id" TEXT NOT NULL,
    "recipient_count" INTEGER NOT NULL,
    "skipped_children" INTEGER NOT NULL DEFAULT 0,
    "skipped_no_email" INTEGER NOT NULL DEFAULT 0,
    "skipped_opt_out" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "list_emails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "list_email_recipients" (
    "id" TEXT NOT NULL,
    "list_email_id" TEXT NOT NULL,
    "person_id" TEXT,
    "email" TEXT NOT NULL,
    "names" TEXT NOT NULL,
    "status" "ListEmailStatus" NOT NULL DEFAULT 'pending',
    "sent_at" TIMESTAMP(3),

    CONSTRAINT "list_email_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "greeting_sends_created_at_idx" ON "greeting_sends"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "greeting_sends_person_id_kind_year_key" ON "greeting_sends"("person_id", "kind", "year");

-- CreateIndex
CREATE INDEX "list_emails_created_at_idx" ON "list_emails"("created_at");

-- CreateIndex
CREATE INDEX "list_emails_sent_by_user_id_created_at_idx" ON "list_emails"("sent_by_user_id", "created_at");

-- CreateIndex
CREATE INDEX "list_email_recipients_status_idx" ON "list_email_recipients"("status");

-- CreateIndex
CREATE INDEX "list_email_recipients_person_id_idx" ON "list_email_recipients"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "list_email_recipients_list_email_id_email_key" ON "list_email_recipients"("list_email_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "people_email_token_key" ON "people"("email_token");

-- AddForeignKey
ALTER TABLE "greeting_sends" ADD CONSTRAINT "greeting_sends_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "list_emails" ADD CONSTRAINT "list_emails_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "saved_lists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "list_emails" ADD CONSTRAINT "list_emails_sent_by_user_id_fkey" FOREIGN KEY ("sent_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "list_email_recipients" ADD CONSTRAINT "list_email_recipients_list_email_id_fkey" FOREIGN KEY ("list_email_id") REFERENCES "list_emails"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "list_email_recipients" ADD CONSTRAINT "list_email_recipients_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Row Level Security (docs/07 § 8): on for every table; the app connects as the owner.
ALTER TABLE "greetings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "greeting_sends" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "list_emails" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "list_email_recipients" ENABLE ROW LEVEL SECURITY;
