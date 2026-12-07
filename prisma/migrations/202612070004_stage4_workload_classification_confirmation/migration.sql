-- AlterTable
ALTER TABLE "lecturer_semester_profiles" ADD COLUMN     "approved_at" TIMESTAMPTZ(6),
ADD COLUMN     "approved_by" UUID,
ADD COLUMN     "evidence_ref" VARCHAR(255),
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "verification_status" VARCHAR(32) NOT NULL DEFAULT 'UNVERIFIED';

-- AlterTable
ALTER TABLE "policy_versions" ADD COLUMN     "academic_year_id" UUID,
ADD COLUMN     "approved_at" TIMESTAMPTZ(6),
ADD COLUMN     "archived_at" TIMESTAMPTZ(6),
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "employment_category" VARCHAR(48) NOT NULL DEFAULT 'ALL',
ADD COLUMN     "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "source_document" VARCHAR(255),
ADD COLUMN     "superseded_by_id" UUID,
ADD COLUMN     "updated_at" TIMESTAMPTZ(6) NOT NULL;

-- CreateTable
CREATE TABLE "teaching_confirmations" (
    "id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "assignment_id" UUID,
    "event_key" VARCHAR(512) NOT NULL,
    "session_date" DATE NOT NULL,
    "session_of_day" VARCHAR(32) NOT NULL,
    "lecturer_id" UUID,
    "planned_periods" DECIMAL(6,2) NOT NULL,
    "actual_periods" DECIMAL(6,2) NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'PLANNED',
    "linked_original_event_key" VARCHAR(512),
    "confirmed_by_id" UUID,
    "confirmed_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "evidence_ref" VARCHAR(255),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "revision_history_json" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "teaching_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_tc_sem_lecturer" ON "teaching_confirmations"("semester_id", "lecturer_id");

-- CreateIndex
CREATE INDEX "ix_tc_sem_date" ON "teaching_confirmations"("semester_id", "session_date");

-- CreateIndex
CREATE UNIQUE INDEX "uq_teaching_confirmations_sem_event" ON "teaching_confirmations"("semester_id", "event_key");

-- CreateIndex
CREATE INDEX "ix_policy_versions_lookup" ON "policy_versions"("status", "scope_type", "semester_id");

-- AddForeignKey
ALTER TABLE "lecturer_semester_profiles" ADD CONSTRAINT "lecturer_semester_profiles_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_versions" ADD CONSTRAINT "policy_versions_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_versions" ADD CONSTRAINT "policy_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_confirmations" ADD CONSTRAINT "teaching_confirmations_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_confirmations" ADD CONSTRAINT "teaching_confirmations_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "teaching_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_confirmations" ADD CONSTRAINT "teaching_confirmations_lecturer_id_fkey" FOREIGN KEY ("lecturer_id") REFERENCES "lecturers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teaching_confirmations" ADD CONSTRAINT "teaching_confirmations_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

