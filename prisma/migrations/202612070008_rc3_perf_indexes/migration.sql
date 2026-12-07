-- Stage RC.3: Composite indexes aligned with filtered semester assignment & schedule exception queries
CREATE INDEX IF NOT EXISTS "ix_ta_sem_status_dept" ON "teaching_assignments" ("semester_id", "status", "department_id");
CREATE INDEX IF NOT EXISTS "ix_ta_sem_status_lecturer" ON "teaching_assignments" ("semester_id", "status", "lecturer_id");
CREATE INDEX IF NOT EXISTS "ix_schedule_exceptions_sem_assign" ON "schedule_exceptions" ("semester_id", "assignment_id");
