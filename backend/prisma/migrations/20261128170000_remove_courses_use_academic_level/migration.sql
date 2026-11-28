-- 1. Rename CourseLevel enum to AcademicLevel
ALTER TYPE "CourseLevel" RENAME TO "AcademicLevel";

-- 2. Move level and grading formula onto classes and backfill from courses
ALTER TABLE "classes"
  ADD COLUMN "level" "AcademicLevel",
  ADD COLUMN "mini_test_weight" INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN "midterm_weight" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN "final_weight" INTEGER NOT NULL DEFAULT 50,
  ADD COLUMN "passing_score" DOUBLE PRECISION NOT NULL DEFAULT 5;

UPDATE "classes" c
SET
  "level" = co."level",
  "mini_test_weight" = co."mini_test_weight",
  "midterm_weight" = co."midterm_weight",
  "final_weight" = co."final_weight",
  "passing_score" = co."passing_score"
FROM "courses" co
WHERE c."course_id" = co."id";

UPDATE "classes" SET "level" = 'HSK1'::"AcademicLevel" WHERE "level" IS NULL;
ALTER TABLE "classes" ALTER COLUMN "level" SET NOT NULL;

ALTER TABLE "classes"
  ADD CONSTRAINT "classes_grading_weights_check" CHECK (
    "mini_test_weight" >= 0 AND "midterm_weight" >= 0 AND "final_weight" >= 0
    AND "mini_test_weight" + "midterm_weight" + "final_weight" = 100
    AND "passing_score" >= 0 AND "passing_score" <= 10
  );

-- 3. Move level onto assessments and backfill from courses
ALTER TABLE "assessments" ADD COLUMN "level" "AcademicLevel";

UPDATE "assessments" a
SET "level" = co."level"
FROM "courses" co
WHERE a."course_id" = co."id";

UPDATE "assessments" SET "level" = 'HSK1'::"AcademicLevel" WHERE "level" IS NULL;
ALTER TABLE "assessments" ALTER COLUMN "level" SET NOT NULL;

-- 4. Drop foreign keys, old indexes, course_id columns, and create new indexes
ALTER TABLE "classes" DROP CONSTRAINT IF EXISTS "classes_course_id_fkey";
ALTER TABLE "assessments" DROP CONSTRAINT IF EXISTS "assessments_course_id_fkey";

DROP INDEX IF EXISTS "classes_course_id_idx";
DROP INDEX IF EXISTS "assessments_course_id_status_idx";

ALTER TABLE "classes" DROP COLUMN "course_id";
ALTER TABLE "assessments" DROP COLUMN "course_id";

CREATE INDEX "classes_status_level_idx" ON "classes"("status", "level");
CREATE INDEX "assessments_level_status_idx" ON "assessments"("level", "status");

-- 5. Remove legacy Course audit logs and drop courses table
DELETE FROM "system_audit_logs" WHERE "target_type" = 'Course' OR "action" IN ('COURSE_CREATED', 'COURSE_UPDATED');
DROP TABLE "courses";
