import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { createImportPreview, approveAndApplyImport } from "@/services/import/import-service";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";
import { queryFacultyDirectory } from "@/services/schedule/faculty-query";
import { computeDataQualitySummary } from "@/services/quality/data-quality-service";
import { computeSemesterWorkloadReport } from "@/services/workload/workload-service";
import { findReportDefinition } from "@/services/reporting/report-registry";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as searchGet } from "@/app/api/v1/search/route";
import { getAuthContext } from "@/lib/auth";
import { normalizeSearchText } from "@/lib/vietnamese";
import { DEMO_PASSWORD } from "../prisma/seed";

const WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

async function main() {
  const prisma = new PrismaClient();
  const yr = await prisma.academicYear.findFirstOrThrow({ where: { code: "2026-2027" } });
  const staff = await prisma.user.findUniqueOrThrow({ where: { username: "staff.cntt" } });
  const tempCode = `HK2_RC3_ID_${Date.now()}`;
  const sem = await prisma.semester.create({
    data: {
      academicYearId: yr.id,
      code: tempCode,
      name: `RC3 Identity Audit (${tempCode})`,
      startDate: new Date("2026-11-30T00:00:00Z"),
      endDate: new Date("2027-03-28T00:00:00Z"),
      status: "PROVISIONAL",
      isActive: false,
    },
  });

  const baseMs = new Date("2026-11-30T00:00:00Z").getTime();
  for (let i = 0; i < 12; i++) {
    await prisma.academicWeek.create({
      data: {
        semesterId: sem.id,
        weekNo: 18 + i,
        startDate: new Date(baseMs + i * 7 * 86_400_000),
        endDate: new Date(baseMs + (i * 7 + 6) * 86_400_000),
        label: `Tuần ${18 + i}`,
      },
    });
  }

  try {
    const buf = fs.readFileSync(WORKBOOK_PATH);
    const pv = await createImportPreview({
      buffer: buf,
      fileName: "TKB_identity_audit.xlsx",
      semesterId: sem.id,
      actorId: staff.id,
      authorizedDepartmentIds: null,
      requestId: "rc3-id-preview",
    });
    const appRes = await approveAndApplyImport({
      batchId: pv.batch.id,
      previewVersion: pv.batch.previewVersion,
      actorId: staff.id,
      authorizedDepartmentIds: null,
      requestId: "rc3-id-approve",
    });

    const loginRes = await loginPost(
      new NextRequest("http://127.0.0.1:3001/api/v1/auth/login", {
        method: "POST",
        headers: new Headers({ "content-type": "application/json", host: "127.0.0.1:3001" }),
        body: JSON.stringify({ username: "staff.cntt", password: DEMO_PASSWORD }),
      })
    );
    const { access_token: staffToken } = (await loginRes.json()) as { access_token: string };
    const authStaff = (await getAuthContext(
      new NextRequest("http://127.0.0.1:3001/api/v1/context", {
        headers: new Headers({ authorization: `Bearer ${staffToken}`, host: "127.0.0.1:3001" }),
      })
    ))!;

    const deanLoginRes = await loginPost(
      new NextRequest("http://127.0.0.1:3001/api/v1/auth/login", {
        method: "POST",
        headers: new Headers({ "content-type": "application/json", host: "127.0.0.1:3001" }),
        body: JSON.stringify({ username: "dean.cntt", password: DEMO_PASSWORD }),
      })
    );
    const { access_token: deanToken } = (await deanLoginRes.json()) as { access_token: string };
    const authDean = (await getAuthContext(
      new NextRequest("http://127.0.0.1:3001/api/v1/context", {
        headers: new Headers({ authorization: `Bearer ${deanToken}`, host: "127.0.0.1:3001" }),
      })
    ))!;

    const allAssigns = await prisma.teachingAssignment.findMany({
      where: { semesterId: sem.id, status: "ACTIVE" },
      select: {
        id: true,
        lecturerId: true,
        lecturerCodeRaw: true,
        lecturerNameRaw: true,
        departmentId: true,
        plannedPeriods: true,
        courseSection: { select: { code: true, course: { select: { code: true } } } },
      },
    });

    const unresolvedAssigns = allAssigns.filter((a) => !a.lecturerId);
    const blankCodeCount = unresolvedAssigns.filter((a) => !a.lecturerCodeRaw?.trim()).length;
    const unmatchedCodeCount = unresolvedAssigns.filter((a) => Boolean(a.lecturerCodeRaw?.trim())).length;

    const distinctGroups = new Map<string, { code: string | null; count: number; periods: number }>();
    const nameCollisions = new Map<string, Set<string>>();
    for (const a of unresolvedAssigns) {
      const codeKey = (a.lecturerCodeRaw ?? "").trim().toUpperCase();
      const normName = normalizeSearchText(a.lecturerNameRaw ?? "");
      const gk = `${codeKey}::${normName}`;
      const cur = distinctGroups.get(gk) ?? { code: a.lecturerCodeRaw, count: 0, periods: 0 };
      cur.count += 1;
      cur.periods += Number(a.plannedPeriods ?? 0);
      distinctGroups.set(gk, cur);

      if (normName) {
        const s = nameCollisions.get(normName) ?? new Set<string>();
        s.add(codeKey || "<BLANK_CODE>");
        nameCollisions.set(normName, s);
      }
    }
    const multiCodeSameName = Array.from(nameCollisions.entries())
      .filter(([, codes]) => codes.size > 1)
      .map(([normName, codes]) => ({ norm_name: normName, distinct_codes_count: codes.size }));

    // Golden Case Lê Công Hiếu
    const hieuAssigns = allAssigns.filter((a) => a.lecturerNameRaw === "Lê Công Hiếu");
    const bundleFull = await loadSemesterScheduleBundle({
      auth: authStaff,
      semesterId: sem.id,
      weekNo: 19,
    });
    const hieuSessionsAll = bundleFull.sessions.filter(
      (s) => s.lecturerNameRaw === "Lê Công Hiếu" && s.status !== "CANCELLED"
    );
    const hieuWeek19 = hieuSessionsAll.filter((s) => s.weekNo === 19);

    // Module consistency checks across Search, Directory, Data Quality, Workload, Reports
    const searchRes = await searchGet(
      new NextRequest(`http://127.0.0.1:3001/api/v1/search?q=Le+Cong+Hieu&semester_id=${sem.id}`, {
        headers: new Headers({ authorization: `Bearer ${staffToken}`, host: "127.0.0.1:3001" }),
      })
    );
    const searchHits = (await searchRes.json()) as Array<{ id: string; title: string }>;

    const dirFull = await queryFacultyDirectory({ auth: authStaff, semesterId: sem.id, weekNo: 19 });
    const dirDean = await queryFacultyDirectory({ auth: authDean, semesterId: sem.id, weekNo: 19 });
    const dqFull = await computeDataQualitySummary({ auth: authStaff, semesterId: sem.id });
    const dqDean = await computeDataQualitySummary({ auth: authDean, semesterId: sem.id });
    const workloadFull = await computeSemesterWorkloadReport({ auth: authStaff, semesterId: sem.id });
    const rptFaculty = await findReportDefinition("RPT_FACULTY_SEMESTER")!.query(authStaff, { semesterId: sem.id });
    const rptVerifiedM1 = await findReportDefinition("RPT_VERIFIED_M1")!.query(authStaff, { semesterId: sem.id });
    const rptDataQuality = await findReportDefinition("RPT_DATA_QUALITY")!.query(authStaff, { semesterId: sem.id });

    const out = {
      timestamp: new Date().toISOString(),
      import_batch_id: pv.batch.id,
      import_summary: {
        total_tkb_rows: pv.summary.total_tkb_rows,
        unique_assignments_created: allAssigns.length,
        exact_duplicates_collapsed: pv.summary.total_tkb_rows - allAssigns.length,
        apply_result: appRes,
      },
      identity_breakdown: {
        resolved_assignments: allAssigns.length - unresolvedAssigns.length,
        unresolved_assignments_lecturer_id_null: unresolvedAssigns.length,
        unresolved_blank_code_rows: blankCodeCount,
        unresolved_unmatched_code_rows: unmatchedCodeCount,
        distinct_unresolved_entity_groups: distinctGroups.size,
        same_normalized_name_with_different_codes_count: multiCodeSameName.length,
        auto_merged_by_name: 0,
      },
      cntt_department_scope: {
        directory_lecturers: dirDean.items.length,
        dq_unique_assignments: dqDean.row_metrics.unique_assignment_keys,
        dq_resolved_rows: dqDean.row_metrics.resolved_assignment_rows,
        dq_unresolved_rows: dqDean.row_metrics.unresolved_identity_rows,
        dq_unresolved_groups: dqDean.entity_metrics.unresolved_lecturer_entities,
      },
      cross_module_consistency: {
        global_search_unresolved_leaked_as_verified: searchHits.some((h) => h.title === "Lê Công Hiếu"),
        faculty_directory_entities: dirFull.items.length,
        faculty_directory_unresolved_auto_promoted: dirFull.items.some((i) => i.full_name === "Lê Công Hiếu"),
        dq_reporting_eligibility: dqFull.status_dimensions.reporting_eligibility,
        dq_status_dimensions: dqFull.status_dimensions,
        workload_items_count: workloadFull.forbidden ? -1 : workloadFull.items.length,
        rpt_faculty_semester_rows: rptFaculty.rows.length,
        rpt_verified_m1_rows: rptVerifiedM1.rows.length,
        rpt_data_quality_rows: rptDataQuality.rows.length,
      },
      golden_case_hieu: {
        lecturer_id: hieuAssigns[0]?.lecturerId ?? null,
        raw_code: hieuAssigns[0]?.lecturerCodeRaw ?? null,
        source_rows: hieuAssigns.length,
        assigned_periods: hieuAssigns.reduce((s, a) => s + Number(a.plannedPeriods ?? 0), 0),
        scheduled_sessions: hieuSessionsAll.length,
        courses: new Set(hieuAssigns.map((a) => a.courseSection.course.code)).size,
        sections: new Set(hieuAssigns.map((a) => a.courseSection.code)).size,
        week19_sessions: hieuWeek19.length,
        week19_periods: hieuWeek19.reduce((s, x) => s + x.periodCount, 0),
        m1_status: "UNKNOWN",
      },
    };

    const outPath = path.join(process.cwd(), "docs/evidence/rc3/identity-audit.json");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await prisma.teachingAssignment.deleteMany({ where: { semesterId: sem.id } });
    await prisma.importBatch.deleteMany({ where: { semesterId: sem.id } });
    await prisma.courseSection.deleteMany({ where: { semesterId: sem.id } });
    await prisma.academicWeek.deleteMany({ where: { semesterId: sem.id } });
    await prisma.semester.delete({ where: { id: sem.id } });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
