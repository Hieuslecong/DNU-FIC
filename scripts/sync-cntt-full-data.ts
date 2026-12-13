import fs from "fs";
import { PrismaClient } from "@prisma/client";
import { detectCnttDocumentFromBuffer } from "../src/lib/documents/cntt-detector";
import { applyCnttPdfSurveyToDb } from "../src/lib/documents/cntt-apply";

const PDF_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796777605667_d92d93f7.pdf";

async function main() {
  const prisma = new PrismaClient();
  try {
    const actor =
      (await prisma.user.findUnique({ where: { username: "dean.cntt" } })) ??
      (await prisma.user.findUnique({ where: { username: "admin.demo" } }));

    const activeSem =
      (await prisma.semester.findFirst({ where: { isActive: true } })) ??
      (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

    if (!activeSem) {
      throw new Error("Không tìm thấy học kỳ đang hoạt động.");
    }

    // 1. Parse & sync all 35 CNTT lecturers + survey scores + verbatim comments from PDF
    const pdfBuf = fs.readFileSync(PDF_PATH);
    const detection = await detectCnttDocumentFromBuffer(
      pdfBuf,
      "PHỤ LỤC KHẢO SÁT HOẠT ĐỘNG GIẢNG DẠY HK3 - NH 2025-2026.pdf"
    );

    if (!detection.is_cntt_document || detection.kind !== "PDF_SURVEY_REPORT") {
      throw new Error(`Không nhận diện được tài liệu PDF CNTT: ${JSON.stringify(detection)}`);
    }

    const syncResult = await applyCnttPdfSurveyToDb(prisma, detection, {
      semesterId: activeSem.id,
      actorId: actor?.id ?? null,
    });

    // 2. Activate D05 Workload Policy: 240h/year ÷ 3 semesters = 80h/semester
    const policyName = "Định mức giảng dạy Khoa CNTT (240 giờ/năm — 80 giờ/kỳ)";
    const existingPol = await prisma.policyVersion.findFirst({
      where: {
        semesterId: activeSem.id,
        policyType: "WORKLOAD",
        status: "APPROVED",
        isSynthetic: false,
      },
    });

    const policyConfig = {
      base_target_hours: 80,
      year_target_hours: 240,
      semester_share_ratio: 0.3333,
      max_permitted_hours: 240,
      theory_factor: 1.0,
      practice_factor: 1.0,
      class_size_tiers: [],
      reduction_rules: [],
      rounding_scale: 2,
    };

    let policyId: string;
    if (existingPol) {
      const updated = await prisma.policyVersion.update({
        where: { id: existingPol.id },
        data: {
          name: policyName,
          employmentCategory: "ALL",
          configJson: policyConfig,
          sourceDocument: "Quy định định mức giảng dạy Khoa CNTT: 240 giờ chuẩn/năm ÷ 3 học kỳ = 80 giờ chuẩn/kỳ",
          effectiveFrom: activeSem.startDate,
          effectiveTo: activeSem.endDate,
          approvedBy: actor?.id ?? existingPol.approvedBy,
          approvedAt: new Date(),
        },
      });
      policyId = updated.id;
    } else {
      const created = await prisma.policyVersion.create({
        data: {
          name: policyName,
          policyType: "WORKLOAD",
          scopeType: "SEMESTER",
          academicYearId: activeSem.academicYearId,
          semesterId: activeSem.id,
          employmentCategory: "ALL",
          versionNo: 1,
          status: "APPROVED",
          configJson: policyConfig,
          sourceDocument: "Quy định định mức giảng dạy Khoa CNTT: 240 giờ chuẩn/năm ÷ 3 học kỳ = 80 giờ chuẩn/kỳ",
          effectiveFrom: activeSem.startDate,
          effectiveTo: activeSem.endDate,
          createdById: actor?.id ?? null,
          approvedBy: actor?.id ?? null,
          approvedAt: new Date(),
          isSynthetic: false,
        },
      });
      policyId = created.id;
    }

    const totalCnttLecturers = await prisma.lecturer.count();
    const m1Breakdown = await prisma.lecturerSemesterProfile.groupBy({
      by: ["m1Status"],
      where: { semesterId: activeSem.id },
      _count: true,
    });

    console.log(
      JSON.stringify(
        {
          syncResult,
          policyId,
          policyName,
          totalCnttLecturers,
          m1Breakdown,
        },
        null,
        2
      )
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
