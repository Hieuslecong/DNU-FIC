import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execSync, execFileSync } from "child_process";
import { NextRequest } from "next/server";

const WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

function deriveDbUrl(baseUrl: string, dbName: string): string {
  const idx = baseUrl.lastIndexOf("/");
  return `${baseUrl.slice(0, idx)}/${dbName}`;
}

async function computeAllBusinessChecksums(prisma: import("@prisma/client").PrismaClient) {
  const tables = [
    "lecturers",
    "lecturer_semester_profiles",
    "teaching_assignments",
    "import_batches",
    "import_lineage",
    "identity_reconciliation_actions",
    "schedule_exceptions",
    "teaching_confirmations",
    "schedule_coordination_requests",
    "policy_versions",
    "survey_form_versions",
    "survey_participation_eligibilities",
    "survey_responses",
    "survey_aggregates",
    "evaluation_reviews",
    "lecturer_self_assessments",
    "user_sessions",
    "audit_logs",
  ];

  const summary: Record<string, { count: number; sha256: string }> = {};
  for (const t of tables) {
    const rows = (await prisma.$queryRawUnsafe(`SELECT * FROM "${t}" ORDER BY id`)) as unknown[];
    const payload = JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    const hash = crypto.createHash("sha256").update(payload).digest("hex").slice(0, 16);
    summary[t] = { count: rows.length, sha256: hash };
  }
  return summary;
}

async function phasePopulate() {
  const { prisma } = await import("@/lib/prisma");
  const { seedSyntheticData } = await import("../prisma/seed");
  const { createImportPreview, approveAndApplyImport } = await import("@/services/import/import-service");

  const seeded = await seedSyntheticData(prisma);
  const year = await prisma.academicYear.findFirstOrThrow({ where: { code: "2026-2027" } });
  const dean = await prisma.user.findUniqueOrThrow({ where: { username: "dean.cntt" } });
  const lec1 = await prisma.lecturer.findFirstOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });

  const realSem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      code: "HK2_RC3_BACKUP_REAL",
      name: "HK2 2026-2027 Real TKB RC3 Backup Drill",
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
        semesterId: realSem.id,
        weekNo: 18 + i,
        startDate: new Date(baseMs + i * 7 * 86_400_000),
        endDate: new Date(baseMs + (i * 7 + 6) * 86_400_000),
        label: `Tuần ${18 + i}`,
      },
    });
  }

  const buf = fs.readFileSync(WORKBOOK_PATH);
  const preview = await createImportPreview({
    buffer: buf,
    fileName: "TKB_rc3_backup_drill.xlsx",
    semesterId: realSem.id,
    actorId: dean.id,
    authorizedDepartmentIds: null,
    requestId: "req-rc3-backup-up",
  });
  await approveAndApplyImport({
    batchId: preview.batch.id,
    previewVersion: preview.batch.previewVersion,
    actorId: dean.id,
    authorizedDepartmentIds: null,
    requestId: "req-rc3-backup-app",
  });

  const sampleAssign = await prisma.teachingAssignment.findFirstOrThrow({
    where: {
      semesterId: realSem.id,
      NOT: { lecturerNameRaw: { contains: "Lê Công Hiếu" } },
    },
    include: { courseSection: true },
  });

  await prisma.scheduleException.create({
    data: {
      semesterId: realSem.id,
      assignmentId: sampleAssign.id,
      exceptionType: "RESCHEDULED",
      originalDate: new Date("2026-12-07T00:00:00Z"),
      newDate: new Date("2026-12-14T00:00:00Z"),
      newSessionOfDay: "Chiều",
      reason: "RC3 Backup Drill exception",
      createdById: dean.id,
    },
  });

  await prisma.scheduleCoordinationRequest.create({
    data: {
      semesterId: realSem.id,
      assignmentId: sampleAssign.id,
      actionType: "CHANGE_ROOM",
      status: "APPLIED_INTERNAL",
      afterJson: { room_code: "P.501" },
      reason: "RC3 Backup Drill coordination record",
      actorId: dean.id,
      approvedById: dean.id,
    },
  });

  await prisma.teachingConfirmation.create({
    data: {
      semesterId: seeded.semesterId,
      assignmentId: sampleAssign.id,
      eventKey: `RC3_BK|${sampleAssign.id}`,
      sessionDate: new Date("2026-12-07T00:00:00Z"),
      sessionOfDay: "Sáng",
      lecturerId: lec1.id,
      plannedPeriods: 5,
      actualPeriods: 5,
      status: "CONFIRMED",
      confirmedById: dean.id,
      confirmedAt: new Date(),
      notes: "RC3 Backup Drill confirmation",
    },
  });

  await prisma.identityReconciliationAction.create({
    data: {
      semesterId: realSem.id,
      action: "LINK_EXISTING",
      rawLecturerCode: sampleAssign.lecturerCodeRaw ?? "SAMPLE",
      rawLecturerName: sampleAssign.lecturerNameRaw ?? "Sample",
      normalizedName: "sample",
      targetLecturerId: lec1.id,
      affectedAssignmentIdsJson: [sampleAssign.id],
      affectedCount: 1,
      status: "APPLIED",
      reason: "RC3 Backup Drill reconciliation",
      actorId: dean.id,
    },
  });

  await prisma.policyVersion.create({
    data: {
      name: "RC3 Drill Draft Policy",
      policyType: "WORKLOAD_NORM",
      scopeType: "DEPARTMENT",
      semesterId: seeded.semesterId,
      versionNo: 1,
      status: "DRAFT",
      configJson: { baseTargetHours: 270 },
      createdById: dean.id,
      isSynthetic: true,
    },
  });

  const cycle = await prisma.evaluationCycle.create({
    data: {
      academicYearId: year.id,
      semesterId: seeded.semesterId,
      departmentId: seeded.cnttDeptId,
      name: "RC3 Drill Eval Cycle",
      status: "OPEN",
      startDate: new Date("2026-12-01T00:00:00Z"),
      endDate: new Date("2027-01-15T00:00:00Z"),
      createdById: dean.id,
      isSynthetic: true,
    },
  });

  const selfAssessment = await prisma.lecturerSelfAssessment.create({
    data: {
      cycleId: cycle.id,
      semesterId: seeded.semesterId,
      lecturerId: lec1.id,
      status: "SUBMITTED",
      teachingSummary: "RC3 Backup Drill self assessment",
      ratingStatus: "POLICY_NOT_CONFIGURED",
      createdAt: new Date(),
      isSynthetic: true,
    },
  });

  await prisma.evaluationReview.create({
    data: {
      selfAssessmentId: selfAssessment.id,
      reviewerId: dean.id,
      reviewerRole: "DEPT_HEAD",
      content: "RC3 Backup Drill review",
      recommendation: "APPROVE",
      status: "SUBMITTED",
    },
  });

  const form = await prisma.surveyFormVersion.create({
    data: {
      name: "RC3 Drill Survey Form",
      status: "APPROVED",
      isSynthetic: true,
      createdById: dean.id,
      approvedById: dean.id,
      approvedAt: new Date(),
    },
  });

  const campaign = await prisma.surveyCampaign.create({
    data: {
      semesterId: seeded.semesterId,
      courseSectionId: sampleAssign.courseSectionId,
      lecturerId: lec1.id,
      departmentId: seeded.cnttDeptId,
      formVersionId: form.id,
      name: "RC3 Drill Survey Campaign",
      status: "OPEN",
      minResponsesToPublish: 5,
      openAt: new Date("2026-12-01T00:00:00Z"),
      closeAt: new Date("2027-01-15T00:00:00Z"),
      createdById: dean.id,
      isSynthetic: true,
    },
  });

  await prisma.surveyParticipationEligibility.create({
    data: {
      campaignId: campaign.id,
      studentCodeHash: crypto.createHash("sha256").update("rc3-student-1").digest("hex"),
      tokenHash: crypto.createHash("sha256").update("rc3-token-1").digest("hex"),
      status: "SUBMITTED",
      submittedAt: new Date(),
    },
  });

  await prisma.surveyResponse.create({
    data: {
      campaignId: campaign.id,
      semesterId: seeded.semesterId,
      courseSectionId: sampleAssign.courseSectionId,
      lecturerId: lec1.id,
      submittedDate: new Date("2026-12-07T00:00:00Z"),
      isValid: true,
      isSynthetic: true,
    },
  });

  await prisma.surveyAggregate.create({
    data: {
      campaignId: campaign.id,
      semesterId: seeded.semesterId,
      lecturerId: lec1.id,
      eligibleCount: 20,
      validResponseCount: 1,
      publishState: "WITHHELD_SMALL_SAMPLE",
      summaryJson: {},
    },
  });

  const checksums = await computeAllBusinessChecksums(prisma);
  console.log(JSON.stringify({ realSemId: realSem.id, checksums }));
  await prisma.$disconnect();
}

async function phaseVerifyRestored(realSemId: string) {
  const { prisma } = await import("@/lib/prisma");
  const { POST: loginPost } = await import("@/app/api/v1/auth/login/route");
  const { GET: facultyDetailGet } = await import("@/app/api/v1/faculty/[id]/route");
  const { GET: healthGet } = await import("@/app/api/v1/health/route");
  const { DEMO_PASSWORD } = await import("../prisma/seed");

  const checksums = await computeAllBusinessChecksums(prisma);
  const healthRes = await healthGet();

  const loginRes = await loginPost(
    new NextRequest("http://localhost:3001/api/v1/auth/login", {
      method: "POST",
      headers: new Headers({ "content-type": "application/json", host: "localhost:3001" }),
      body: JSON.stringify({ username: "dean.cntt", password: DEMO_PASSWORD }),
    })
  );
  const { access_token: token } = (await loginRes.json()) as { access_token: string };

  const hieuAll = await prisma.teachingAssignment.findMany({
    where: { semesterId: realSemId, lecturerNameRaw: "Lê Công Hiếu" },
    include: { courseSection: { include: { course: true } } },
  });
  const totalPeriods = hieuAll.reduce((acc, a) => acc + Number(a.plannedPeriods ?? 0), 0);
  const courseCodes = new Set(hieuAll.map((a) => a.courseSection.course.code));
  const sectionCodes = new Set(hieuAll.map((a) => a.courseSection.code));

  const lec1 = await prisma.lecturer.findFirstOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });
  const detailRes = await facultyDetailGet(
    new NextRequest(`http://localhost:3001/api/v1/faculty/${lec1.id}?semester_id=${realSemId}`, {
      headers: new Headers({ authorization: `Bearer ${token}`, host: "localhost:3001" }),
    }),
    { params: Promise.resolve({ id: lec1.id }) }
  );

  const { loadSemesterScheduleBundle } = await import("@/services/schedule/semester-data");
  const { getAuthContext } = await import("@/lib/auth");
  const auth = await getAuthContext(
    new NextRequest("http://localhost:3001/api/v1/schedule/weekly", {
      headers: new Headers({ authorization: `Bearer ${token}`, host: "localhost:3001" }),
    })
  );
  const bundle = await loadSemesterScheduleBundle({
    auth: auth!,
    semesterId: realSemId,
    weekNo: 19,
  });
  const hieuAllSessions = bundle.sessions.filter(
    (s) => s.lecturerNameRaw === "Lê Công Hiếu" && s.status !== "CANCELLED"
  );
  const hieuWeek19 = hieuAllSessions.filter((s) => s.weekNo === 19);

  console.log(
    JSON.stringify({
      checksums,
      restored_health_status: healthRes.status,
      restored_faculty_api_status: detailRes.status,
      golden_case_hieu: {
        source_rows: hieuAll.length,
        assigned_periods: totalPeriods,
        scheduled_sessions: hieuAllSessions.length,
        courses: courseCodes.size,
        sections: sectionCodes.size,
        week19_sessions: hieuWeek19.length,
        week19_periods: hieuWeek19.reduce((s, x) => s + x.periodCount, 0),
      },
    })
  );
  await prisma.$disconnect();
}

async function runCoordinator() {
  const baseUrl = process.env.DATABASE_URL!;
  const srcDb = "dnu_fic_rc3_src";
  const dstDb = "dnu_fic_rc3_restore";
  const srcUrl = deriveDbUrl(baseUrl, srcDb);
  const dstUrl = deriveDbUrl(baseUrl, dstDb);
  const dumpPath = "/tmp/dnu_fic_rc3_src.dump";

  const psqlAdmin = (sql: string) =>
    execFileSync("docker", ["exec", "dnu-fic-db", "psql", "-U", "dnu_fic", "-d", "postgres", "-c", sql], {
      encoding: "utf8",
    });

  try {
    psqlAdmin(`DROP DATABASE IF EXISTS ${srcDb};`);
    psqlAdmin(`DROP DATABASE IF EXISTS ${dstDb};`);
    psqlAdmin(`CREATE DATABASE ${srcDb};`);
    psqlAdmin(`CREATE DATABASE ${dstDb};`);

    execFileSync("npx", ["prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: srcUrl },
      encoding: "utf8",
    });

    const popOut = execFileSync("npx", ["tsx", __filename, "--phase=populate"], {
      env: { ...process.env, DATABASE_URL: srcUrl },
      encoding: "utf8",
    }).trim();
    const popJson = JSON.parse(popOut.split("\n").pop()!);

    const b0 = performance.now();
    execSync(`docker exec dnu-fic-db pg_dump -U dnu_fic -d ${srcDb} -Fc -Z 6 > ${dumpPath}`, {
      encoding: "utf8",
    });
    const backupMs = Math.round((performance.now() - b0) * 100) / 100;
    const dumpBytes = fs.statSync(dumpPath).size;

    const r0 = performance.now();
    execSync(`docker exec -i dnu-fic-db pg_restore -U dnu_fic -d ${dstDb} --no-owner --no-privileges < ${dumpPath}`, {
      encoding: "utf8",
    });
    const restoreMs = Math.round((performance.now() - r0) * 100) / 100;

    const verOut = execFileSync(
      "npx",
      ["tsx", __filename, `--phase=verify-restored`, `--sem=${popJson.realSemId}`],
      {
        env: { ...process.env, DATABASE_URL: dstUrl },
        encoding: "utf8",
      }
    ).trim();
    const verJson = JSON.parse(verOut.split("\n").pop()!);

    const tableParity: Record<string, { src_count: number; dst_count: number; match: boolean }> = {};
    for (const [k, v] of Object.entries(popJson.checksums as Record<string, { count: number; sha256: string }>)) {
      const dstEntry = verJson.checksums[k];
      tableParity[k] = {
        src_count: v.count,
        dst_count: dstEntry?.count ?? -1,
        match: Boolean(dstEntry && dstEntry.count === v.count && dstEntry.sha256 === v.sha256),
      };
    }

    const report = {
      timestamp: new Date().toISOString(),
      tables_verified: Object.keys(tableParity).length,
      backup_ms: backupMs,
      dump_bytes: dumpBytes,
      restore_ms: restoreMs,
      table_parity: tableParity,
      checksum_all_match: Object.values(tableParity).every((t) => t.match),
      restored_health_status: verJson.restored_health_status,
      restored_faculty_api_status: verJson.restored_faculty_api_status,
      golden_case_hieu_after_restore: verJson.golden_case_hieu,
    };

    const outPath = path.join(process.cwd(), "docs/evidence/rc3/backup-restore-rc3.json");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    try {
      psqlAdmin(`DROP DATABASE IF EXISTS ${srcDb};`);
    } catch {}
    try {
      psqlAdmin(`DROP DATABASE IF EXISTS ${dstDb};`);
    } catch {}
    if (fs.existsSync(dumpPath)) fs.unlinkSync(dumpPath);
  }
}

const phaseArg = process.argv.find((a) => a.startsWith("--phase="))?.split("=")[1];
if (phaseArg === "populate") {
  phasePopulate().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else if (phaseArg === "verify-restored") {
  const semArg = process.argv.find((a) => a.startsWith("--sem="))?.split("=")[1] ?? "";
  phaseVerifyRestored(semArg).catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  runCoordinator().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
