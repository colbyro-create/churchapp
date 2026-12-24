-- CreateEnum
CREATE TYPE "PresentMessageStatus" AS ENUM ('waiting', 'shown', 'done');

-- AlterEnum
ALTER TYPE "PresentFolderKind" ADD VALUE 'props';

-- AlterTable
ALTER TABLE "present_items" ADD COLUMN     "sermon" JSONB;

-- AlterTable
ALTER TABLE "present_settings" ADD COLUMN     "ccli_license" TEXT,
ADD COLUMN     "themes" JSONB;

-- CreateTable
CREATE TABLE "present_messages" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "code" TEXT,
    "room" TEXT,
    "checkin_id" TEXT,
    "status" "PresentMessageStatus" NOT NULL DEFAULT 'waiting',
    "requested_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shown_at" TIMESTAMP(3),
    "done_at" TIMESTAMP(3),

    CONSTRAINT "present_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "present_live" (
    "plan_id" TEXT NOT NULL,
    "state" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "remote_seen_at" TIMESTAMP(3),

    CONSTRAINT "present_live_pkey" PRIMARY KEY ("plan_id")
);

-- CreateTable
CREATE TABLE "present_commands" (
    "id" SERIAL NOT NULL,
    "plan_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "present_commands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "present_annotations" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "plan_item_id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "present_annotations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "present_messages_status_created_at_idx" ON "present_messages"("status", "created_at");

-- CreateIndex
CREATE INDEX "present_commands_plan_id_id_idx" ON "present_commands"("plan_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "present_annotations_user_id_plan_item_id_key" ON "present_annotations"("user_id", "plan_item_id");

-- AddForeignKey
ALTER TABLE "present_live" ADD CONSTRAINT "present_live_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "service_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_commands" ADD CONSTRAINT "present_commands_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "service_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_annotations" ADD CONSTRAINT "present_annotations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "present_annotations" ADD CONSTRAINT "present_annotations_plan_item_id_fkey" FOREIGN KEY ("plan_item_id") REFERENCES "service_plan_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 8).
ALTER TABLE "present_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "present_live" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "present_commands" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "present_annotations" ENABLE ROW LEVEL SECURITY;
