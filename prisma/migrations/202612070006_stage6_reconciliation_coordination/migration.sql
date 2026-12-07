-- Stage 6B & 6C: Identity Reconciliation & Resource Coordination + TeachingAssignment version

ALTER TABLE "teaching_assignments" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "identity_reconciliation_actions" (
  "id" UUID NOT NULL,
  "semester_id" UUID NOT NULL,
  "action" VARCHAR(32) NOT NULL,
  "raw_lecturer_code" VARCHAR(64),
  "raw_lecturer_name" VARCHAR(200),
  "normalized_name" VARCHAR(200) NOT NULL,
  "target_lecturer_id" UUID,
  "previous_lecturer_id" UUID,
  "affected_assignment_ids_json" JSONB NOT NULL DEFAULT '[]',
  "affected_count" INTEGER NOT NULL DEFAULT 0,
  "status" VARCHAR(32) NOT NULL DEFAULT 'APPLIED',
  "reason" TEXT NOT NULL,
  "actor_id" UUID,
  "undone_by_id" UUID,
  "undone_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "identity_reconciliation_actions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "identity_reconciliation_actions_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "identity_reconciliation_actions_target_lecturer_id_fkey" FOREIGN KEY ("target_lecturer_id") REFERENCES "lecturers"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "identity_reconciliation_actions_previous_lecturer_id_fkey" FOREIGN KEY ("previous_lecturer_id") REFERENCES "lecturers"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "identity_reconciliation_actions_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "identity_reconciliation_actions_undone_by_id_fkey" FOREIGN KEY ("undone_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ix_id_reconcile_sem_name" ON "identity_reconciliation_actions"("semester_id", "normalized_name");
CREATE INDEX "ix_id_reconcile_sem_status" ON "identity_reconciliation_actions"("semester_id", "status");

CREATE TABLE "schedule_coordination_requests" (
  "id" UUID NOT NULL,
  "semester_id" UUID NOT NULL,
  "assignment_id" UUID,
  "action_type" VARCHAR(48) NOT NULL,
  "status" VARCHAR(32) NOT NULL DEFAULT 'APPLIED_INTERNAL',
  "sync_status" VARCHAR(48) NOT NULL DEFAULT 'INTERNAL_ONLY_UNSYNCED',
  "before_json" JSONB,
  "after_json" JSONB NOT NULL DEFAULT '{}',
  "conflict_summary_json" JSONB NOT NULL DEFAULT '{}',
  "workload_delta_json" JSONB NOT NULL DEFAULT '{}',
  "reason" TEXT NOT NULL,
  "source_ref" VARCHAR(255),
  "expected_version" INTEGER,
  "actor_id" UUID,
  "approved_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "schedule_coordination_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "schedule_coordination_requests_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "schedule_coordination_requests_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "teaching_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "schedule_coordination_requests_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "schedule_coordination_requests_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ix_coord_req_sem_time" ON "schedule_coordination_requests"("semester_id", "created_at");
CREATE INDEX "ix_coord_req_assignment" ON "schedule_coordination_requests"("assignment_id");
