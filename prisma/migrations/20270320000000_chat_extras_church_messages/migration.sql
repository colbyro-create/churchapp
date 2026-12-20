-- Chat extras (reactions, polls, photos, group prayer) and church messages (docs/07 § 115). Additive only.
-- CreateEnum
CREATE TYPE "ChurchMessageAudience" AS ENUM ('everyone', 'list', 'group', 'team', 'registration');

-- CreateEnum
CREATE TYPE "ChurchMessageAttach" AS ENUM ('none', 'page', 'event', 'registration', 'sermon');

-- AlterTable
ALTER TABLE "group_messages" ADD COLUMN     "image_key" TEXT;

-- CreateTable
CREATE TABLE "group_message_reactions" (
    "id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_message_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_polls" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "multiple" BOOLEAN NOT NULL DEFAULT false,
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_polls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_poll_options" (
    "id" TEXT NOT NULL,
    "poll_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "group_poll_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_poll_votes" (
    "id" TEXT NOT NULL,
    "poll_id" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_poll_votes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_prayer_requests" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "author_user_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "answered_at" TIMESTAMP(3),
    "answer_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "deleted_by_user_id" TEXT,

    CONSTRAINT "group_prayer_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "group_prayer_marks" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_prayer_marks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "church_messages" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" "ChurchMessageAudience" NOT NULL,
    "audience_id" TEXT,
    "audience_label" TEXT NOT NULL,
    "attach_kind" "ChurchMessageAttach" NOT NULL DEFAULT 'none',
    "attach_id" TEXT,
    "attach_label" TEXT,
    "by_push" BOOLEAN NOT NULL DEFAULT true,
    "by_email" BOOLEAN NOT NULL DEFAULT false,
    "send_at" TIMESTAMP(3) NOT NULL,
    "sent_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "canceled_at" TIMESTAMP(3),
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "push_count" INTEGER NOT NULL DEFAULT 0,
    "email_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_children" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "church_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "church_message_recipients" (
    "id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "user_id" TEXT,
    "pushed" BOOLEAN NOT NULL DEFAULT false,
    "email" TEXT,
    "emailed" BOOLEAN NOT NULL DEFAULT false,
    "opened_at" TIMESTAMP(3),

    CONSTRAINT "church_message_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "group_message_reactions_message_id_user_id_emoji_key" ON "group_message_reactions"("message_id", "user_id", "emoji");

-- CreateIndex
CREATE UNIQUE INDEX "group_polls_message_id_key" ON "group_polls"("message_id");

-- CreateIndex
CREATE INDEX "group_polls_group_id_idx" ON "group_polls"("group_id");

-- CreateIndex
CREATE INDEX "group_poll_options_poll_id_position_idx" ON "group_poll_options"("poll_id", "position");

-- CreateIndex
CREATE INDEX "group_poll_votes_poll_id_user_id_idx" ON "group_poll_votes"("poll_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "group_poll_votes_option_id_user_id_key" ON "group_poll_votes"("option_id", "user_id");

-- CreateIndex
CREATE INDEX "group_prayer_requests_group_id_created_at_idx" ON "group_prayer_requests"("group_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "group_prayer_marks_request_id_user_id_key" ON "group_prayer_marks"("request_id", "user_id");

-- CreateIndex
CREATE INDEX "church_messages_sent_at_canceled_at_send_at_idx" ON "church_messages"("sent_at", "canceled_at", "send_at");

-- CreateIndex
CREATE INDEX "church_messages_created_by_user_id_created_at_idx" ON "church_messages"("created_by_user_id", "created_at");

-- CreateIndex
CREATE INDEX "church_message_recipients_person_id_idx" ON "church_message_recipients"("person_id");

-- CreateIndex
CREATE INDEX "church_message_recipients_user_id_idx" ON "church_message_recipients"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "church_message_recipients_message_id_person_id_key" ON "church_message_recipients"("message_id", "person_id");

-- AddForeignKey
ALTER TABLE "group_message_reactions" ADD CONSTRAINT "group_message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "group_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_message_reactions" ADD CONSTRAINT "group_message_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_polls" ADD CONSTRAINT "group_polls_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_polls" ADD CONSTRAINT "group_polls_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "group_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_poll_options" ADD CONSTRAINT "group_poll_options_poll_id_fkey" FOREIGN KEY ("poll_id") REFERENCES "group_polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_poll_votes" ADD CONSTRAINT "group_poll_votes_poll_id_fkey" FOREIGN KEY ("poll_id") REFERENCES "group_polls"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_poll_votes" ADD CONSTRAINT "group_poll_votes_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "group_poll_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_poll_votes" ADD CONSTRAINT "group_poll_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_prayer_requests" ADD CONSTRAINT "group_prayer_requests_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_prayer_requests" ADD CONSTRAINT "group_prayer_requests_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_prayer_marks" ADD CONSTRAINT "group_prayer_marks_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "group_prayer_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_prayer_marks" ADD CONSTRAINT "group_prayer_marks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "church_messages" ADD CONSTRAINT "church_messages_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "church_message_recipients" ADD CONSTRAINT "church_message_recipients_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "church_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "church_message_recipients" ADD CONSTRAINT "church_message_recipients_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security on every new table (docs/07 § 8): no policies, so only
-- the server's own database role can read or write them.
ALTER TABLE "group_message_reactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_polls" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_poll_options" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_poll_votes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_prayer_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "group_prayer_marks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "church_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "church_message_recipients" ENABLE ROW LEVEL SECURITY;
