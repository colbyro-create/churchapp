-- Group resources: files and links (docs/07 § 41).
-- CreateEnum
CREATE TYPE "GroupResourceKind" AS ENUM ('link', 'file');

-- CreateEnum
CREATE TYPE "GroupResourceVisibility" AS ENUM ('members', 'leaders');

-- CreateTable
CREATE TABLE "group_resources" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "kind" "GroupResourceKind" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "url" TEXT,
    "file_key" TEXT,
    "file_name" TEXT,
    "file_type" TEXT,
    "file_size" INTEGER,
    "visibility" "GroupResourceVisibility" NOT NULL DEFAULT 'members',
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "group_resources_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_resources_group_id_created_at_idx" ON "group_resources"("group_id", "created_at");

-- AddForeignKey
ALTER TABLE "group_resources" ADD CONSTRAINT "group_resources_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_resources" ADD CONSTRAINT "group_resources_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row Level Security on every table (docs/07 § 3.2).
ALTER TABLE "group_resources" ENABLE ROW LEVEL SECURITY;
