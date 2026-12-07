-- CreateTable
CREATE TABLE "evaluation_criteria_versions" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "version_no" INTEGER NOT NULL DEFAULT 1,
    "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    "is_official" BOOLEAN NOT NULL DEFAULT false,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "config_json" JSONB NOT NULL DEFAULT '{}',
    "source_document" VARCHAR(255),
    "effective_from" DATE,
    "effective_to" DATE,
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "evaluation_criteria_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_cycles" (
    "id" UUID NOT NULL,
    "academic_year_id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "department_id" UUID,
    "unit_id" UUID,
    "criteria_version_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "target_category" VARCHAR(48) NOT NULL DEFAULT 'ALL',
    "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "reviewer_roles_json" JSONB NOT NULL DEFAULT '["DEPT_HEAD","FACULTY_LEAD"]',
    "approver_roles_json" JSONB NOT NULL DEFAULT '["FACULTY_LEAD"]',
    "retention_days" INTEGER NOT NULL DEFAULT 1825,
    "created_by_id" UUID,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "evaluation_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lecturer_self_assessments" (
    "id" UUID NOT NULL,
    "cycle_id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "lecturer_id" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    "teaching_summary" TEXT NOT NULL DEFAULT '',
    "research_activities" TEXT NOT NULL DEFAULT '',
    "student_supervision" TEXT NOT NULL DEFAULT '',
    "curriculum_development" TEXT NOT NULL DEFAULT '',
    "assigned_tasks" TEXT NOT NULL DEFAULT '',
    "achievements" TEXT NOT NULL DEFAULT '',
    "limitations" TEXT NOT NULL DEFAULT '',
    "improvement_proposals" TEXT NOT NULL DEFAULT '',
    "rating_status" VARCHAR(48) NOT NULL DEFAULT 'POLICY_NOT_CONFIGURED',
    "computed_rating_label" VARCHAR(120),
    "submitted_at" TIMESTAMPTZ(6),
    "finalized_at" TIMESTAMPTZ(6),
    "finalized_by_id" UUID,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lecturer_self_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_reviews" (
    "id" UUID NOT NULL,
    "self_assessment_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "reviewer_role" VARCHAR(48) NOT NULL,
    "content" TEXT NOT NULL,
    "recommendation" VARCHAR(32) NOT NULL DEFAULT 'COMMENT',
    "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    "evidence_ref" VARCHAR(255),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "evaluation_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_approval_events" (
    "id" UUID NOT NULL,
    "self_assessment_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "actor_role" VARCHAR(48) NOT NULL,
    "action" VARCHAR(32) NOT NULL,
    "from_status" VARCHAR(32) NOT NULL,
    "to_status" VARCHAR(32) NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluation_approval_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluation_evidences" (
    "id" UUID NOT NULL,
    "self_assessment_id" UUID NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "category" VARCHAR(48) NOT NULL DEFAULT 'TEACHING',
    "reference_url" VARCHAR(512),
    "file_name" VARCHAR(255),
    "mime_type" VARCHAR(120),
    "file_size_bytes" INTEGER,
    "sha256" VARCHAR(64),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluation_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "improvement_plans" (
    "id" UUID NOT NULL,
    "self_assessment_id" UUID NOT NULL,
    "target_semester_id" UUID,
    "goals" TEXT NOT NULL,
    "actions" TEXT NOT NULL,
    "support_needed" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "improvement_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_form_versions" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "version_no" INTEGER NOT NULL DEFAULT 1,
    "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    "is_official" BOOLEAN NOT NULL DEFAULT false,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "source_document" VARCHAR(255),
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "survey_form_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_questions" (
    "id" UUID NOT NULL,
    "form_version_id" UUID NOT NULL,
    "code" VARCHAR(48) NOT NULL,
    "group_code" VARCHAR(48) NOT NULL,
    "prompt" TEXT NOT NULL,
    "question_type" VARCHAR(32) NOT NULL,
    "options_json" JSONB NOT NULL DEFAULT '[]',
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "survey_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_campaigns" (
    "id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "course_section_id" UUID NOT NULL,
    "lecturer_id" UUID NOT NULL,
    "department_id" UUID,
    "form_version_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    "min_responses_to_publish" INTEGER NOT NULL DEFAULT 5,
    "retention_days" INTEGER NOT NULL DEFAULT 1825,
    "open_at" TIMESTAMPTZ(6) NOT NULL,
    "close_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by_id" UUID,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "survey_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_participation_eligibilities" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "student_code_hash" VARCHAR(64) NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'ELIGIBLE',
    "submitted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "survey_participation_eligibilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_responses" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "course_section_id" UUID NOT NULL,
    "lecturer_id" UUID NOT NULL,
    "submitted_date" DATE NOT NULL,
    "is_valid" BOOLEAN NOT NULL DEFAULT true,
    "is_synthetic" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "survey_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_answers" (
    "id" UUID NOT NULL,
    "response_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "likert_value" INTEGER,
    "choice_values_json" JSONB,
    "text_value" TEXT,
    "moderation_status" VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    "redacted_text" TEXT,

    CONSTRAINT "survey_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_aggregates" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "semester_id" UUID NOT NULL,
    "lecturer_id" UUID NOT NULL,
    "valid_response_count" INTEGER NOT NULL DEFAULT 0,
    "eligible_count" INTEGER NOT NULL DEFAULT 0,
    "publish_state" VARCHAR(48) NOT NULL DEFAULT 'WITHHELD_SMALL_SAMPLE',
    "summary_json" JSONB NOT NULL DEFAULT '{}',
    "computed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "survey_aggregates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_eval_cycles_sem_status" ON "evaluation_cycles"("semester_id", "status");

-- CreateIndex
CREATE INDEX "ix_lsa_sem_lec" ON "lecturer_self_assessments"("semester_id", "lecturer_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_self_assessments_cycle_lec" ON "lecturer_self_assessments"("cycle_id", "lecturer_id");

-- CreateIndex
CREATE INDEX "ix_eval_reviews_assessment" ON "evaluation_reviews"("self_assessment_id");

-- CreateIndex
CREATE INDEX "ix_eval_approval_events" ON "evaluation_approval_events"("self_assessment_id", "created_at");

-- CreateIndex
CREATE INDEX "ix_eval_evidence_assessment" ON "evaluation_evidences"("self_assessment_id");

-- CreateIndex
CREATE INDEX "ix_improvement_plans_assessment" ON "improvement_plans"("self_assessment_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_survey_questions_form_code" ON "survey_questions"("form_version_id", "code");

-- CreateIndex
CREATE INDEX "ix_survey_campaigns_sem_lec" ON "survey_campaigns"("semester_id", "lecturer_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_survey_campaigns_target" ON "survey_campaigns"("semester_id", "course_section_id", "lecturer_id", "form_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "survey_participation_eligibilities_token_hash_key" ON "survey_participation_eligibilities"("token_hash");

-- CreateIndex
CREATE INDEX "ix_survey_eligibility_status" ON "survey_participation_eligibilities"("campaign_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_survey_eligibility_campaign_student" ON "survey_participation_eligibilities"("campaign_id", "student_code_hash");

-- CreateIndex
CREATE INDEX "ix_survey_responses_campaign" ON "survey_responses"("campaign_id", "is_valid");

-- CreateIndex
CREATE UNIQUE INDEX "uq_survey_answers_resp_q" ON "survey_answers"("response_id", "question_id");

-- CreateIndex
CREATE UNIQUE INDEX "survey_aggregates_campaign_id_key" ON "survey_aggregates"("campaign_id");

-- CreateIndex
CREATE INDEX "ix_survey_aggregates_sem_lec" ON "survey_aggregates"("semester_id", "lecturer_id");

-- AddForeignKey
ALTER TABLE "evaluation_criteria_versions" ADD CONSTRAINT "evaluation_criteria_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_criteria_versions" ADD CONSTRAINT "evaluation_criteria_versions_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_cycles" ADD CONSTRAINT "evaluation_cycles_academic_year_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_cycles" ADD CONSTRAINT "evaluation_cycles_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_cycles" ADD CONSTRAINT "evaluation_cycles_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_cycles" ADD CONSTRAINT "evaluation_cycles_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "academic_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_cycles" ADD CONSTRAINT "evaluation_cycles_criteria_version_id_fkey" FOREIGN KEY ("criteria_version_id") REFERENCES "evaluation_criteria_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_cycles" ADD CONSTRAINT "evaluation_cycles_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturer_self_assessments" ADD CONSTRAINT "lecturer_self_assessments_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "evaluation_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturer_self_assessments" ADD CONSTRAINT "lecturer_self_assessments_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturer_self_assessments" ADD CONSTRAINT "lecturer_self_assessments_lecturer_id_fkey" FOREIGN KEY ("lecturer_id") REFERENCES "lecturers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturer_self_assessments" ADD CONSTRAINT "lecturer_self_assessments_finalized_by_id_fkey" FOREIGN KEY ("finalized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_reviews" ADD CONSTRAINT "evaluation_reviews_self_assessment_id_fkey" FOREIGN KEY ("self_assessment_id") REFERENCES "lecturer_self_assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_reviews" ADD CONSTRAINT "evaluation_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_approval_events" ADD CONSTRAINT "evaluation_approval_events_self_assessment_id_fkey" FOREIGN KEY ("self_assessment_id") REFERENCES "lecturer_self_assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_approval_events" ADD CONSTRAINT "evaluation_approval_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_evidences" ADD CONSTRAINT "evaluation_evidences_self_assessment_id_fkey" FOREIGN KEY ("self_assessment_id") REFERENCES "lecturer_self_assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation_evidences" ADD CONSTRAINT "evaluation_evidences_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_plans" ADD CONSTRAINT "improvement_plans_self_assessment_id_fkey" FOREIGN KEY ("self_assessment_id") REFERENCES "lecturer_self_assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_plans" ADD CONSTRAINT "improvement_plans_target_semester_id_fkey" FOREIGN KEY ("target_semester_id") REFERENCES "semesters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_plans" ADD CONSTRAINT "improvement_plans_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_form_versions" ADD CONSTRAINT "survey_form_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_form_versions" ADD CONSTRAINT "survey_form_versions_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_form_version_id_fkey" FOREIGN KEY ("form_version_id") REFERENCES "survey_form_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_campaigns" ADD CONSTRAINT "survey_campaigns_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_campaigns" ADD CONSTRAINT "survey_campaigns_course_section_id_fkey" FOREIGN KEY ("course_section_id") REFERENCES "course_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_campaigns" ADD CONSTRAINT "survey_campaigns_lecturer_id_fkey" FOREIGN KEY ("lecturer_id") REFERENCES "lecturers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_campaigns" ADD CONSTRAINT "survey_campaigns_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_campaigns" ADD CONSTRAINT "survey_campaigns_form_version_id_fkey" FOREIGN KEY ("form_version_id") REFERENCES "survey_form_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_campaigns" ADD CONSTRAINT "survey_campaigns_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_participation_eligibilities" ADD CONSTRAINT "survey_participation_eligibilities_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "survey_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "survey_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_course_section_id_fkey" FOREIGN KEY ("course_section_id") REFERENCES "course_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_lecturer_id_fkey" FOREIGN KEY ("lecturer_id") REFERENCES "lecturers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_response_id_fkey" FOREIGN KEY ("response_id") REFERENCES "survey_responses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "survey_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_aggregates" ADD CONSTRAINT "survey_aggregates_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "survey_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_aggregates" ADD CONSTRAINT "survey_aggregates_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_aggregates" ADD CONSTRAINT "survey_aggregates_lecturer_id_fkey" FOREIGN KEY ("lecturer_id") REFERENCES "lecturers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

