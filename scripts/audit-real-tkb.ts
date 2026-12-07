import fs from "fs/promises";
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import {
  expandCandidateSessionDates,
  normalizeKeyPart,
  normalizeNameKey,
  parseTkbWorkbook,
} from "../src/services/import/excel-parser";
import {
  approveAndApplyImport,
  createImportPreview,
  rollbackImportBatch,
} from "../src/services/import/import-service";
import { seedSyntheticData } from "../prisma/seed";

const DEFAULT_WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

async function main() {
  const filePath = process.env.REAL_TKB_PATH || DEFAULT_WORKBOOK_PATH;
  const buffer = await fs.readFile(filePath);
  const parsed = await parseTkbWorkbook(buffer);

  console.log("=== REAL WORKBOOK PARSE AUDIT (NO PII PRINTED) ===");
  console.log("SHA-256:", parsed.fileHash);
  console.log("File bytes:", parsed.fileSizeBytes);
  console.log("TKB summary:", parsed.tkbSummary);
  console.log("K20 summary:", parsed.k20Summary);

  const cnttRows = parsed.tkbRows.filter(
    (r) => normalizeNameKey(r.departmentNameRaw) === "CONG NGHE THONG TIN"
  );
  const blankLecturerCodeCount = parsed.tkbRows.filter((r) => !r.lecturerCodeRaw).length;
  const distinctLecturerNames = new Set(
    parsed.tkbRows.map((r) => r.lecturerNameRaw).filter((x): x is string => Boolean(x))
  );

  console.log("CNTT (dept column P) rows:", cnttRows.length);
  console.log("Blank lecturer code rows:", blankLecturerCodeCount);
  console.log("Distinct non-empty lecturer names:", distinctLecturerNames.size);

  // Golden cross-check: Lê Công Hiếu vs Lê Trung Hiếu
  const lchRows = parsed.tkbRows.filter(
    (r) => normalizeNameKey(r.lecturerNameRaw) === "LE CONG HIEU"
  );
  const lthRows = parsed.tkbRows.filter(
    (r) => normalizeNameKey(r.lecturerNameRaw) === "LE TRUNG HIEU"
  );

  let totalPlannedPeriods = 0;
  let totalCandidateSessions = 0;
  let week19Sessions = 0;
  let week19Periods = 0;
  const courseCodes = new Set<string>();
  const sections = new Set<string>();

  for (const r of lchRows) {
    totalPlannedPeriods += r.plannedPeriods ?? 0;
    if (r.courseCode) courseCodes.add(r.courseCode);
    if (r.sectionNameRaw) sections.add(r.sectionNameRaw);

    // Compute candidate dates across populated start/end blocks
    const dates = expandCandidateSessionDates(r.startDate, r.endDate, r.dayOfWeek);
    totalCandidateSessions += dates.length;

    const pPerSession = r.periodCount ?? 0;
    for (const d of dates) {
      if (d >= "2026-12-07" && d <= "2026-12-13") {
        week19Sessions += 1;
        week19Periods += pPerSession;
      }
    }
  }

  console.log("\n=== GOLDEN REFERENCE CROSS-CHECK (NO PII) ===");
  console.log("Lê Công Hiếu row numbers:", lchRows.map((r) => r.sourceRow));
  console.log("Lê Công Hiếu rows:", lchRows.length, "(expected 14)");
  console.log("Lê Công Hiếu planned periods sum:", totalPlannedPeriods, "(expected 135)");
  console.log("Lê Công Hiếu candidate sessions:", totalCandidateSessions, "(expected 27)");
  console.log("Lê Công Hiếu distinct course codes:", courseCodes.size, "(expected 3)");
  console.log("Lê Công Hiếu distinct sections:", sections.size, "(expected 6)");
  console.log("Lê Công Hiếu week 19 (2026-12-07..13) sessions:", week19Sessions, "periods:", week19Periods, "(expected 4 / 20)");
  console.log("Lê Trung Hiếu rows (distinct person):", lthRows.length);

  // Full End-to-End DB Preview -> Apply -> Re-import Idempotency -> Rollback on isolated audit semester
  if (process.env.SKIP_DB_AUDIT !== "1") {
    const prisma = new PrismaClient();
    try {
      await seedSyntheticData(prisma);
      const year = await prisma.academicYear.findFirstOrThrow();
      const sem = await prisma.semester.upsert({
        where: { academicYearId_code: { academicYearId: year.id, code: "REAL_AUDIT_TEMP" } },
        update: {},
        create: {
          academicYearId: year.id,
          code: "REAL_AUDIT_TEMP",
          name: "Real Workbook Audit Semester (Ephemeral)",
          startDate: new Date("2026-11-30T00:00:00Z"),
          endDate: new Date("2027-06-30T00:00:00Z"),
          status: "PROVISIONAL",
          isActive: false,
        },
      });
      await prisma.teachingAssignment.deleteMany({ where: { semesterId: sem.id } });
      await prisma.importBatch.deleteMany({ where: { semesterId: sem.id } });
      await prisma.courseSection.deleteMany({ where: { semesterId: sem.id } });

      const admin = await prisma.user.findUniqueOrThrow({ where: { username: "admin.demo" } });
      const reqId = crypto.randomUUID();

      const t0 = Date.now();
      const prev1 = await createImportPreview({
        buffer,
        fileName: "real-tkb-audit.xlsx",
        semesterId: sem.id,
        actorId: admin.id,
        authorizedDepartmentIds: null,
        requestId: reqId,
      });
      console.log(`\nDB Preview #1 (${Date.now() - t0} ms):`, {
        batchId: prev1.batch.id,
        total_tkb_rows: prev1.summary.total_tkb_rows,
        hidden_tkb_rows: prev1.summary.hidden_tkb_rows,
        total_k20_rows: prev1.summary.total_k20_rows,
        k20_issue_count: prev1.summary.k20_issue_count,
        new_count: prev1.summary.new_count,
        duplicate_count: prev1.summary.duplicate_count,
        conflict_count: prev1.summary.conflict_count,
        missing_required_count: prev1.summary.missing_required_count,
        unresolved_identity_count: prev1.summary.unresolved_identity_count,
      });

      const t1 = Date.now();
      const ap1 = await approveAndApplyImport({
        batchId: prev1.batch.id,
        previewVersion: prev1.batch.previewVersion,
        actorId: admin.id,
        authorizedDepartmentIds: null,
        requestId: reqId,
      });
      console.log(`DB Apply #1 (${Date.now() - t1} ms):`, ap1);

      const prev2 = await createImportPreview({
        buffer,
        fileName: "real-tkb-audit-reimport.xlsx",
        semesterId: sem.id,
        actorId: admin.id,
        authorizedDepartmentIds: null,
        requestId: reqId,
      });
      console.log("DB Re-import Preview #2 idempotency:", {
        new_count: prev2.summary.new_count,
        updated_count: prev2.summary.updated_count,
        unchanged_count: prev2.summary.unchanged_count,
      });

      const rb1 = await rollbackImportBatch({
        batchId: prev1.batch.id,
        actorId: admin.id,
        authorizedDepartmentIds: null,
        requestId: reqId,
      });
      console.log("DB Rollback #1:", rb1);

      // Verify zero PII leaked into DB rows
      const piiCount = await prisma.importRow.count({
        where: {
          batchId: prev1.batch.id,
          normalizedJson: { path: ["cccd"], string_contains: "0" },
        },
      });
      console.log("PII CCCD field check in DB (must be 0):", piiCount);

      // Clean up temporary audit semester rows
      await prisma.teachingAssignment.deleteMany({ where: { semesterId: sem.id } });
      await prisma.importBatch.deleteMany({ where: { semesterId: sem.id } });
      await prisma.courseSection.deleteMany({ where: { semesterId: sem.id } });
      await prisma.semester.delete({ where: { id: sem.id } });
    } finally {
      await prisma.$disconnect();
    }
  }

  // Silence unused import lint if normalizeKeyPart not called
  void normalizeKeyPart;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
