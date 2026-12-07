import fs from "fs/promises";
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import {
  expandCandidateSessionDates,
  normalizeKeyPart,
  normalizeNameKey,
  parseTkbWorkbook,
  ParsedImportRow,
} from "../src/services/import/excel-parser";
import {
  approveAndApplyImport,
  createImportPreview,
  rollbackImportBatch,
} from "../src/services/import/import-service";
import { seedSyntheticData } from "../prisma/seed";

const DEFAULT_WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

async function computeBusinessStateChecksum(prisma: PrismaClient, semesterId: string): Promise<{
  checksum: string;
  counts: Record<string, number>;
}> {
  const [courses, classes, sections, rooms, assignments] = await Promise.all([
    prisma.course.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true, credits: true } }),
    prisma.academicClass.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true, cohort: true } }),
    prisma.courseSection.findMany({
      where: { semesterId },
      orderBy: { code: "asc" },
      select: { code: true, name: true, studentCount: true },
    }),
    prisma.room.findMany({ orderBy: { code: "asc" }, select: { code: true, campus: true } }),
    prisma.teachingAssignment.findMany({
      where: { semesterId },
      orderBy: { businessKey: "asc" },
      select: {
        businessKey: true,
        lecturerId: true,
        lecturerCodeRaw: true,
        lecturerNameRaw: true,
        departmentCodeRaw: true,
        dayOfWeek: true,
        sessionOfDay: true,
        periodCount: true,
        plannedPeriods: true,
        startDate: true,
        endDate: true,
        phaseType: true,
        status: true,
      },
    }),
  ]);

  const payload = JSON.stringify({
    courses: courses.map((c) => ({ ...c, credits: c.credits?.toString() ?? null })),
    classes,
    sections,
    rooms,
    assignments: assignments.map((a) => ({
      ...a,
      plannedPeriods: a.plannedPeriods?.toString() ?? null,
      startDate: a.startDate?.toISOString().slice(0, 10) ?? null,
      endDate: a.endDate?.toISOString().slice(0, 10) ?? null,
    })),
  });

  return {
    checksum: crypto.createHash("sha256").update(payload).digest("hex"),
    counts: {
      courses: courses.length,
      academic_classes: classes.length,
      course_sections: sections.length,
      rooms: rooms.length,
      teaching_assignments: assignments.length,
    },
  };
}

async function main() {
  const filePath = process.env.REAL_TKB_PATH || DEFAULT_WORKBOOK_PATH;
  const buffer = await fs.readFile(filePath);
  const parsed = await parseTkbWorkbook(buffer);

  // 1. Analyze businessKey collisions (3878 vs 3637)
  const firstByKey = new Map<string, ParsedImportRow>();
  const collisions: Array<{ firstRow: ParsedImportRow; dupRow: ParsedImportRow }> = [];

  for (const r of parsed.tkbRows) {
    const existing = firstByKey.get(r.businessKey);
    if (!existing) {
      firstByKey.set(r.businessKey, r);
    } else {
      collisions.push({ firstRow: existing, dupRow: r });
    }
  }

  let exactCanonicalSame = 0;
  let differInGroup = 0;
  let differInWeeks = 0;
  let differInPlannedPeriods = 0;
  const sampleCollisions: Array<Record<string, unknown>> = [];

  for (const { firstRow, dupRow } of collisions) {
    const sameGroup = (firstRow.groupRaw ?? "") === (dupRow.groupRaw ?? "");
    const sameWeeks =
      firstRow.theory.weekFrom === dupRow.theory.weekFrom &&
      firstRow.theory.weekTo === dupRow.theory.weekTo &&
      firstRow.practice.weekFrom === dupRow.practice.weekFrom &&
      firstRow.practice.weekTo === dupRow.practice.weekTo;
    const samePeriods = firstRow.plannedPeriods === dupRow.plannedPeriods;

    if (!sameGroup) differInGroup++;
    if (!sameWeeks) differInWeeks++;
    if (!samePeriods) differInPlannedPeriods++;
    if (sameGroup && sameWeeks && samePeriods) exactCanonicalSame++;

    if (sampleCollisions.length < 10) {
      sampleCollisions.push({
        firstRow: firstRow.sourceRow,
        dupRow: dupRow.sourceRow,
        courseCode: dupRow.courseCode,
        section: dupRow.sectionNameRaw,
        day: dupRow.dayOfWeek,
        session: dupRow.sessionOfDay,
        groupFirst: firstRow.groupRaw,
        groupDup: dupRow.groupRaw,
        weeksFirst: [firstRow.theory.weekFrom, firstRow.theory.weekTo, firstRow.practice.weekFrom, firstRow.practice.weekTo],
        weeksDup: [dupRow.theory.weekFrom, dupRow.theory.weekTo, dupRow.practice.weekFrom, dupRow.practice.weekTo],
        periodsFirst: firstRow.plannedPeriods,
        periodsDup: dupRow.plannedPeriods,
      });
    }
  }

  console.log("=== STAGE 2.1 DUPLICATE COLLISION ANALYSIS (ZERO PII) ===");
  console.log({
    total_tkb_rows: parsed.tkbRows.length,
    unique_business_keys: firstByKey.size,
    collisions_count: collisions.length,
    exactCanonicalSame,
    differInGroup,
    differInWeeks,
    differInPlannedPeriods,
    sampleCollisions,
  });

  // 2. DB Ledger + Re-import Idempotency Checksum
  const prisma = new PrismaClient();
  try {
    await seedSyntheticData(prisma);
    const year = await prisma.academicYear.findFirstOrThrow();
    const sem = await prisma.semester.upsert({
      where: { academicYearId_code: { academicYearId: year.id, code: "REAL_RECONCILE_S21" } },
      update: {},
      create: {
        academicYearId: year.id,
        code: "REAL_RECONCILE_S21",
        name: "Stage 2.1 Reconciliation Verification",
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

    // Import #1
    const p1 = await createImportPreview({
      buffer,
      fileName: "reconcile-1.xlsx",
      semesterId: sem.id,
      actorId: admin.id,
      authorizedDepartmentIds: null,
      requestId: reqId,
    });
    const a1 = await approveAndApplyImport({
      batchId: p1.batch.id,
      previewVersion: p1.batch.previewVersion,
      actorId: admin.id,
      authorizedDepartmentIds: null,
      requestId: reqId,
    });

    const stateAfter1 = await computeBusinessStateChecksum(prisma, sem.id);

    // Import #2 (exact same workbook)
    const p2 = await createImportPreview({
      buffer,
      fileName: "reconcile-2.xlsx",
      semesterId: sem.id,
      actorId: admin.id,
      authorizedDepartmentIds: null,
      requestId: reqId,
    });

    // Breakdown of batch 1 & batch 2 classifications
    const [b1Counts, b2Counts, b2ConflictBreakdown] = await Promise.all([
      prisma.importRow.groupBy({
        by: ["classification"],
        where: { batchId: p1.batch.id },
        _count: true,
      }),
      prisma.importRow.groupBy({
        by: ["classification"],
        where: { batchId: p2.batch.id },
        _count: true,
      }),
      prisma.importRow.findMany({
        where: { batchId: p2.batch.id, classification: "CONFLICT" },
        select: { sourceRow: true, diffJson: true, issuesJson: true },
      }),
    ]);

    const conflictWithZeroDiff = b2ConflictBreakdown.filter((r) => r.diffJson === null).length;
    const conflictIssueCodes: Record<string, number> = {};
    for (const r of b2ConflictBreakdown) {
      const issues = Array.isArray(r.issuesJson) ? (r.issuesJson as Array<{ code: string }>) : [];
      for (const i of issues) {
        conflictIssueCodes[i.code] = (conflictIssueCodes[i.code] ?? 0) + 1;
      }
    }

    const a2 = await approveAndApplyImport({
      batchId: p2.batch.id,
      previewVersion: p2.batch.previewVersion,
      actorId: admin.id,
      authorizedDepartmentIds: null,
      requestId: reqId,
    });
    const stateAfter2 = await computeBusinessStateChecksum(prisma, sem.id);

    console.log("\n=== STAGE 2.1 LEDGER & IDEMPOTENCY CHECKSUM ===");
    console.log("Batch 1 classifications:", b1Counts);
    console.log("Apply 1 result:", a1);
    console.log("Batch 2 classifications:", b2Counts);
    console.log("Batch 2 CONFLICT rows with zero DB diff (diffJson === null):", conflictWithZeroDiff);
    console.log("Batch 2 CONFLICT issue codes:", conflictIssueCodes);
    console.log("Apply 2 result:", a2);
    console.log("State #1:", stateAfter1);
    console.log("State #2:", stateAfter2);
    console.log("Checksum match (must be true):", stateAfter1.checksum === stateAfter2.checksum);

    // Golden check: Lê Công Hiếu in DB
    const lchDbRows = await prisma.teachingAssignment.findMany({
      where: {
        semesterId: sem.id,
        lecturerNameRaw: { contains: "Lê Công Hiếu" },
      },
      include: { courseSection: { include: { course: true } }, room: true },
      orderBy: { sourceRow: "asc" },
    });
    console.log("\n=== LÊ CÔNG HIẾU IN DB ===");
    console.log("DB rows:", lchDbRows.length);
    console.log(
      "Total DB plannedPeriods:",
      lchDbRows.reduce((s, r) => s + Number(r.plannedPeriods ?? 0), 0)
    );
    let wk19Sessions = 0;
    let wk19Periods = 0;
    for (const r of lchDbRows) {
      const sd = r.startDate?.toISOString().slice(0, 10) ?? null;
      const ed = r.endDate?.toISOString().slice(0, 10) ?? null;
      const dates = expandCandidateSessionDates(sd, ed, r.dayOfWeek);
      for (const d of dates) {
        if (d >= "2026-12-07" && d <= "2026-12-13") {
          wk19Sessions++;
          wk19Periods += r.periodCount ?? 0;
        }
      }
    }
    console.log("DB week 19 candidate sessions / periods:", { wk19Sessions, wk19Periods });

    // Clean up rollback
    await rollbackImportBatch({
      batchId: p1.batch.id,
      actorId: admin.id,
      authorizedDepartmentIds: null,
      requestId: reqId,
    });
    await prisma.teachingAssignment.deleteMany({ where: { semesterId: sem.id } });
    await prisma.importBatch.deleteMany({ where: { semesterId: sem.id } });
    await prisma.courseSection.deleteMany({ where: { semesterId: sem.id } });
    await prisma.semester.delete({ where: { id: sem.id } });
  } finally {
    await prisma.$disconnect();
  }
}

void normalizeKeyPart;
void normalizeNameKey;

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
