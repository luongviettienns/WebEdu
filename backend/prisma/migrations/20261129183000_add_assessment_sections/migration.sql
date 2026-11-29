-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "section_id" TEXT;

-- CreateTable
CREATE TABLE "assessment_sections" (
    "id" TEXT NOT NULL,
    "assessment_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "instructions" VARCHAR(2000),
    "media_asset_id" TEXT,
    "max_listens" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assessment_sections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assessment_sections_assessment_id_idx" ON "assessment_sections"("assessment_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_sections_assessment_id_position_key" ON "assessment_sections"("assessment_id", "position");

-- CreateIndex
CREATE INDEX "questions_section_id_idx" ON "questions"("section_id");

-- AddForeignKey
ALTER TABLE "assessment_sections" ADD CONSTRAINT "assessment_sections_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_sections" ADD CONSTRAINT "assessment_sections_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "assessment_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
