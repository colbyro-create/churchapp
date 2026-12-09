-- CreateEnum
CREATE TYPE "NoteVisibility" AS ENUM ('staff', 'leaders');

-- CreateTable
CREATE TABLE "person_notes" (
    "id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "author_user_id" TEXT NOT NULL,
    "visibility" "NoteVisibility" NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),
    "deleted_by_user_id" TEXT,

    CONSTRAINT "person_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "person_notes_person_id_created_at_idx" ON "person_notes"("person_id", "created_at");

-- AddForeignKey
ALTER TABLE "person_notes" ADD CONSTRAINT "person_notes_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_notes" ADD CONSTRAINT "person_notes_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "person_notes" ADD CONSTRAINT "person_notes_deleted_by_user_id_fkey" FOREIGN KEY ("deleted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Every table has RLS on with no policies (docs/07 § 3.3).
ALTER TABLE "person_notes" ENABLE ROW LEVEL SECURITY;
