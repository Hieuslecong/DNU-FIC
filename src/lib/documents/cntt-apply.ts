import { Prisma, PrismaClient } from "@prisma/client";
import { normalizeSearchText } from "@/lib/vietnamese";
import type {
  DetectedPdfSurveyPreview,
  DetectedXlsxPreview,
} from "@/lib/documents/cntt-detector";

const DNU_OFFICIAL_QUESTIONS: Array<{
  code: string;
  groupCode: string;
  prompt: string;
  questionType: "LIKERT_5" | "FREE_TEXT";
}> = [
  { code: "Q01", groupCode: "EXPERTISE", prompt: "1. Giảng viên phổ biến đầy đủ thông tin về mục tiêu, ý nghĩa của học phần đến người học", questionType: "LIKERT_5" },
  { code: "Q02", groupCode: "EXPERTISE", prompt: "2. Giảng viên cung cấp đầy đủ thông tin và tài liệu học tập của học phần tới người học", questionType: "LIKERT_5" },
  { code: "Q03", groupCode: "ASSESSMENT", prompt: "3. Giảng viên phổ biến đầy đủ thông tin về hình thức kiểm tra, kế hoạch đánh giá học phần tới người học, trọng số các đầu điểm của học phần", questionType: "LIKERT_5" },
  { code: "Q04", groupCode: "EXPERTISE", prompt: "4. Người học được phổ biến về sự đóng góp của học phần vào chuẩn đầu ra của chương trình đào tạo", questionType: "LIKERT_5" },
  { code: "Q05", groupCode: "EXPERTISE", prompt: "5. Nội dung học phần đáp ứng chuẩn đầu ra tương ứng của học phần", questionType: "LIKERT_5" },
  { code: "Q06", groupCode: "EXPERTISE", prompt: "6. Nội dung học phần đáp ứng chuẩn đầu ra của chương trình đào tạo", questionType: "LIKERT_5" },
  { code: "Q07", groupCode: "EXPERTISE", prompt: "7. Nội dung học phần cập nhật các thông tin, kiến thức mới", questionType: "LIKERT_5" },
  { code: "Q08", groupCode: "ORGANIZATION", prompt: "8. Giảng viên thực hiện giảng dạy các nội dung trong đề cương chi tiết học phần", questionType: "LIKERT_5" },
  { code: "Q09", groupCode: "METHODOLOGY", prompt: "9. Người học được hướng dẫn phương pháp học tập, nghiên cứu và các kỹ năng bổ trợ phục vụ học tập và học tập suốt đời", questionType: "LIKERT_5" },
  { code: "Q10", groupCode: "METHODOLOGY", prompt: "10. Các hoạt động dạy học phù hợp với chuẩn đầu ra của học phần", questionType: "LIKERT_5" },
  { code: "Q11", groupCode: "CLARITY", prompt: "11. Phương pháp giảng dạy của giảng viên dễ tiếp thu và lôi cuốn người học tích cực tham gia vào các hoạt động học tập", questionType: "LIKERT_5" },
  { code: "Q12", groupCode: "CLARITY", prompt: "12. Slide bài giảng được thiết kế đẹp mắt, thu hút, mạch lạc, súc tích", questionType: "LIKERT_5" },
  { code: "Q13", groupCode: "ORGANIZATION", prompt: "13. Giảng viên thực hiện lịch giảng dạy theo quy định: lên giảng đúng giờ, dạy đúng thời khoá biểu", questionType: "LIKERT_5" },
  { code: "Q14", groupCode: "ASSESSMENT", prompt: "14. Giảng viên công bằng trong đánh giá kết quả học phần", questionType: "LIKERT_5" },
  { code: "Q15", groupCode: "ASSESSMENT", prompt: "15. Phương pháp kiểm tra đánh giá phù hợp với việc đánh giá mức độ đạt chuẩn đầu ra của học phần", questionType: "LIKERT_5" },
  { code: "Q16", groupCode: "ASSESSMENT", prompt: "16. Kết quả kiểm tra đánh giá phản ánh đúng năng lực của người học", questionType: "LIKERT_5" },
  { code: "Q17", groupCode: "ASSESSMENT", prompt: "17. Phản hồi về kết quả đánh giá theo quá trình (chuyên cần, thường xuyên, giữa kỳ…) giúp người học cải thiện việc học tập", questionType: "LIKERT_5" },
  { code: "Q18", groupCode: "ASSESSMENT", prompt: "18. Người học dễ dàng thực hiện quy trình khiếu nại về kết quả học tập khi cần", questionType: "LIKERT_5" },
  { code: "Q19", groupCode: "INTERACTION", prompt: "19. Trang phục khi lên lớp của giảng viên gọn gàng, lịch sự, thẩm mỹ, đúng chuẩn mực", questionType: "LIKERT_5" },
  { code: "Q20", groupCode: "INTERACTION", prompt: "20. Giảng viên có thái độ thân thiện với người học, ngôn ngữ diễn đạt chuẩn mực", questionType: "LIKERT_5" },
  { code: "Q21", groupCode: "INTERACTION", prompt: "21. Giảng viên quan tâm đến sự tiến bộ của người học cả kiến thức, kỹ năng và thái độ", questionType: "LIKERT_5" },
  { code: "Q22", groupCode: "CLARITY", prompt: "22. Anh/chị cảm thấy hài lòng về chất lượng và hiệu quả giảng dạy, hướng dẫn của giảng viên đối với tiến bộ học tập của bản thân", questionType: "LIKERT_5" },
  { code: "Q23_1", groupCode: "INTERACTION", prompt: "23.1 Góp ý cho giảng viên", questionType: "FREE_TEXT" },
  { code: "Q23_2", groupCode: "ORGANIZATION", prompt: "23.2 Góp ý cho Nhà trường", questionType: "FREE_TEXT" },
];

export interface ApplyCnttDocumentResult {
  lecturers_upserted: number;
  profiles_updated: number;
  campaigns_synced: number;
  evaluations_synced: number;
  semester_id: string;
  semester_code: string;
}

export async function applyCnttPdfSurveyToDb(
  prisma: PrismaClient,
  detection: DetectedPdfSurveyPreview,
  options?: {
    semesterId?: string | null;
    actorId?: string | null;
  }
): Promise<ApplyCnttDocumentResult> {
  const cnttDept = await prisma.department.upsert({
    where: { code: "CNTT" },
    update: { name: "Khoa Công nghệ thông tin" },
    create: { code: "CNTT", name: "Khoa Công nghệ thông tin" },
  });

  const semester =
    (options?.semesterId
      ? await prisma.semester.findUnique({ where: { id: options.semesterId } })
      : null) ??
    (await prisma.semester.findFirst({ where: { isActive: true } })) ??
    (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

  if (!semester) {
    throw new Error("Không tìm thấy học kỳ trong hệ thống để đồng bộ dữ liệu.");
  }

  // Ensure official 22-question survey form (Phụ lục 6) exists & is APPROVED
  let formVersion = await prisma.surveyFormVersion.findFirst({
    where: { name: "Phiếu khảo sát hoạt động giảng dạy ĐH Đại Nam — Phụ lục 6", isOfficial: true },
  });

  if (!formVersion) {
    formVersion = await prisma.surveyFormVersion.create({
      data: {
        name: "Phiếu khảo sát hoạt động giảng dạy ĐH Đại Nam — Phụ lục 6",
        versionNo: 1,
        status: "APPROVED",
        isOfficial: true,
        isSynthetic: false,
        sourceDocument: detection.file_name.slice(0, 255),
        createdById: options?.actorId ?? null,
        approvedById: options?.actorId ?? null,
        approvedAt: new Date(),
        questions: {
          create: DNU_OFFICIAL_QUESTIONS.map((q, idx) => ({
            code: q.code,
            groupCode: q.groupCode,
            prompt: q.prompt,
            questionType: q.questionType,
            optionsJson: [],
            isRequired: q.questionType === "LIKERT_5",
            sortOrder: idx + 1,
          })),
        },
      },
    });
  }

  // Ensure course & section placeholder for Faculty-level official survey report import
  const surveyCourse = await prisma.course.upsert({
    where: { code: "CNTT-KHAOSAT" },
    update: { departmentId: cnttDept.id },
    create: {
      code: "CNTT-KHAOSAT",
      name: "Tổng hợp Khảo sát Giảng dạy Khoa CNTT",
      credits: 3,
      departmentId: cnttDept.id,
    },
  });

  const sectionCode = `CNTT-KS-${semester.code}`;
  const surveySection = await prisma.courseSection.upsert({
    where: {
      semesterId_code: {
        semesterId: semester.id,
        code: sectionCode,
      },
    },
    update: { name: `Tổng hợp Khoa CNTT (${detection.detected_semester_label ?? semester.code})` },
    create: {
      semesterId: semester.id,
      code: sectionCode,
      name: `Tổng hợp Khoa CNTT (${detection.detected_semester_label ?? semester.code})`,
      courseId: surveyCourse.id,
    },
  });

  // Ensure an OPEN EvaluationCycle for CNTT in active semester
  let evalCycle = await prisma.evaluationCycle.findFirst({
    where: {
      semesterId: semester.id,
      departmentId: cnttDept.id,
      isSynthetic: false,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!evalCycle) {
    evalCycle = await prisma.evaluationCycle.create({
      data: {
        academicYearId: semester.academicYearId,
        semesterId: semester.id,
        departmentId: cnttDept.id,
        name: `Đánh giá Giảng viên Khoa CNTT — ${semester.code}`,
        targetCategory: "ALL",
        status: "OPEN",
        startDate: semester.startDate,
        endDate: semester.endDate,
        createdById: options?.actorId ?? null,
        isSynthetic: false,
      },
    });
  }

  let lecturersUpserted = 0;
  let profilesUpdated = 0;
  let campaignsSynced = 0;
  let evaluationsSynced = 0;

  const facultySummaryMeta = {
    source_file: detection.file_name,
    detected_semester: detection.detected_semester_label ?? "HK3 - NH 2025-2026",
    appendix1: detection.appendix1,
    appendix2: detection.appendix2,
    bang2b_count: detection.cntt_section_pages.bang2b_count,
    institutional_feedback: detection.institutional_feedback,
  };

  const evidenceLabel = `PDF Khảo sát CNTT (${detection.detected_semester_label ?? "HK3 NH 2025-2026"})`;

  for (const item of detection.lecturers) {
    // 1. Upsert lecturer by employeeCode
    const lecturer = await prisma.lecturer.upsert({
      where: { employeeCode: item.employee_code },
      update: {
        fullName: item.full_name,
        searchName: normalizeSearchText(item.full_name),
        departmentId: cnttDept.id,
        isSynthetic: false,
        verifiedStatus: "VERIFIED",
      },
      create: {
        employeeCode: item.employee_code,
        fullName: item.full_name,
        searchName: normalizeSearchText(item.full_name),
        departmentId: cnttDept.id,
        isSynthetic: false,
        verifiedStatus: "VERIFIED",
      },
    });
    lecturersUpserted += 1;

    // 2. Upsert LecturerSemesterProfile with M1 classification (Cơ hữu -> VERIFIED_M1, Thỉnh giảng -> VISITING)
    const latestProfile = await prisma.lecturerSemesterProfile.findFirst({
      where: { lecturerId: lecturer.id, semesterId: semester.id },
      orderBy: [{ version: "desc" }],
    });

    if (!latestProfile) {
      await prisma.lecturerSemesterProfile.create({
        data: {
          lecturerId: lecturer.id,
          semesterId: semester.id,
          version: 1,
          m1Status: item.m1_status,
          sourceEmploymentRaw: item.employment_type,
          verificationStatus: "VERIFIED",
          evidenceRef: evidenceLabel.slice(0, 255),
          effectiveFrom: semester.startDate,
          approvedBy: options?.actorId ?? null,
          approvedAt: new Date(),
          notes: `Đồng bộ tự động từ Bảng 2A báo cáo khảo sát CNTT (${item.employment_type}).`,
        },
      });
      profilesUpdated += 1;
    } else if (latestProfile.m1Status !== item.m1_status || latestProfile.verificationStatus !== "VERIFIED") {
      await prisma.lecturerSemesterProfile.update({
        where: { id: latestProfile.id },
        data: {
          m1Status: item.m1_status,
          sourceEmploymentRaw: item.employment_type,
          verificationStatus: "VERIFIED",
          evidenceRef: evidenceLabel.slice(0, 255),
          approvedBy: options?.actorId ?? latestProfile.approvedBy,
          approvedAt: new Date(),
        },
      });
      profilesUpdated += 1;
    }

    // 3. Upsert SurveyCampaign + SurveyAggregate
    const campaignName = `Khảo sát SV — ${item.full_name} (${item.employment_type})`;
    const campaign = await prisma.surveyCampaign.upsert({
      where: {
        semesterId_courseSectionId_lecturerId_formVersionId: {
          semesterId: semester.id,
          courseSectionId: surveySection.id,
          lecturerId: lecturer.id,
          formVersionId: formVersion.id,
        },
      },
      update: {
        name: campaignName.slice(0, 200),
        departmentId: cnttDept.id,
        status: "CLOSED",
        minResponsesToPublish: 5,
        isSynthetic: false,
      },
      create: {
        semesterId: semester.id,
        courseSectionId: surveySection.id,
        lecturerId: lecturer.id,
        departmentId: cnttDept.id,
        formVersionId: formVersion.id,
        name: campaignName.slice(0, 200),
        status: "CLOSED",
        minResponsesToPublish: 5,
        openAt: semester.startDate,
        closeAt: semester.endDate,
        createdById: options?.actorId ?? null,
        isSynthetic: false,
      },
    });

    const summaryPayload = {
      source: "DNU_PDF_SURVEY_REPORT",
      stt: item.stt,
      overall_average: item.average_score,
      rating_label: item.rating,
      employment_type: item.employment_type,
      response_rate_percent: detection.appendix1?.response_rate_percent ?? 100,
      min_responses_to_publish: 5,
      student_feedback_verbatim: item.student_feedback,
      faculty_appendix_summary: facultySummaryMeta,
      groups: [
        {
          group_code: "Điểm TB (Bảng 2A)",
          average_likert: item.average_score,
          response_count: item.response_count,
        },
      ],
      questions: [],
    } as unknown as Prisma.InputJsonValue;

    const publishState = item.response_count >= 5 ? "PUBLISHED" : "WITHHELD_SMALL_SAMPLE";
    await prisma.surveyAggregate.upsert({
      where: { campaignId: campaign.id },
      update: {
        semesterId: semester.id,
        lecturerId: lecturer.id,
        validResponseCount: item.response_count,
        eligibleCount: item.response_count,
        publishState,
        summaryJson: summaryPayload,
        computedAt: new Date(),
      },
      create: {
        campaignId: campaign.id,
        semesterId: semester.id,
        lecturerId: lecturer.id,
        validResponseCount: item.response_count,
        eligibleCount: item.response_count,
        publishState,
        summaryJson: summaryPayload,
        computedAt: new Date(),
      },
    });
    campaignsSynced += 1;

    // 4. Create DRAFT LecturerSelfAssessment if none exists in cycle (never modify SUBMITTED/FINALIZED)
    const existingEval = await prisma.lecturerSelfAssessment.findUnique({
      where: {
        cycleId_lecturerId: {
          cycleId: evalCycle.id,
          lecturerId: lecturer.id,
        },
      },
    });

    const surveyRefLine = `Kết quả khảo sát ĐH Đại Nam (${detection.detected_semester_label ?? "HK3 2025-2026"}): Điểm TB ${item.average_score.toFixed(2)}/5.00 (${item.rating}, ${item.response_count} phiếu).`;
    const feedbackLine = item.student_feedback
      ? `Nhận xét sinh viên (Bảng 2C):\n${item.student_feedback}`
      : "";

    if (!existingEval) {
      await prisma.lecturerSelfAssessment.create({
        data: {
          cycleId: evalCycle.id,
          semesterId: semester.id,
          lecturerId: lecturer.id,
          status: "DRAFT",
          teachingSummary: surveyRefLine,
          achievements: `Xếp loại khảo sát sinh viên: ${item.rating} (${item.average_score.toFixed(2)}/5.00).`,
          limitations: feedbackLine,
          ratingStatus: "POLICY_NOT_CONFIGURED",
          computedRatingLabel: item.rating,
          isSynthetic: false,
        },
      });
      evaluationsSynced += 1;
    } else if (existingEval.status === "DRAFT") {
      await prisma.lecturerSelfAssessment.update({
        where: { id: existingEval.id },
        data: {
          teachingSummary: existingEval.teachingSummary || surveyRefLine,
          achievements: existingEval.achievements || `Xếp loại khảo sát sinh viên: ${item.rating} (${item.average_score.toFixed(2)}/5.00).`,
          limitations: existingEval.limitations || feedbackLine,
          computedRatingLabel: item.rating,
        },
      });
      evaluationsSynced += 1;
    }
  }

  return {
    lecturers_upserted: lecturersUpserted,
    profiles_updated: profilesUpdated,
    campaigns_synced: campaignsSynced,
    evaluations_synced: evaluationsSynced,
    semester_id: semester.id,
    semester_code: semester.code,
  };
}

export async function applyCnttXlsxToDb(
  prisma: PrismaClient,
  detection: DetectedXlsxPreview,
  options?: {
    semesterId?: string | null;
    actorId?: string | null;
  }
): Promise<ApplyCnttDocumentResult> {
  const cnttDept = await prisma.department.upsert({
    where: { code: "CNTT" },
    update: { name: "Khoa Công nghệ thông tin" },
    create: { code: "CNTT", name: "Khoa Công nghệ thông tin" },
  });

  const semester =
    (options?.semesterId
      ? await prisma.semester.findUnique({ where: { id: options.semesterId } })
      : null) ??
    (await prisma.semester.findFirst({ where: { isActive: true } })) ??
    (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

  if (!semester) {
    throw new Error("Không tìm thấy học kỳ trong hệ thống để đồng bộ dữ liệu.");
  }

  const uniqueLecturers = new Map<
    string,
    { code: string; name: string; m1Raw: string | null }
  >();

  for (const row of detection.all_cntt_rows) {
    if (!row.lecturer_code && !row.lecturer_name) continue;
    const key = (row.lecturer_code || row.lecturer_name || "").trim();
    if (!key) continue;
    if (!uniqueLecturers.has(key)) {
      uniqueLecturers.set(key, {
        code: row.lecturer_code?.trim() || "",
        name: row.lecturer_name?.trim() || key,
        m1Raw: row.m1_raw,
      });
    }
  }

  let lecturersUpserted = 0;
  let profilesUpdated = 0;

  for (const item of uniqueLecturers.values()) {
    let lecturer = item.code
      ? await prisma.lecturer.findUnique({ where: { employeeCode: item.code } })
      : await prisma.lecturer.findFirst({
          where: { fullName: item.name, departmentId: cnttDept.id },
        });

    if (!lecturer) {
      lecturer = await prisma.lecturer.create({
        data: {
          employeeCode: item.code || null,
          fullName: item.name,
          searchName: normalizeSearchText(item.name),
          departmentId: cnttDept.id,
          isSynthetic: false,
          verifiedStatus: "VERIFIED",
        },
      });
    } else {
      lecturer = await prisma.lecturer.update({
        where: { id: lecturer.id },
        data: {
          fullName: item.name,
          searchName: normalizeSearchText(item.name),
          departmentId: cnttDept.id,
          isSynthetic: false,
        },
      });
    }
    lecturersUpserted += 1;

    if (item.m1Raw) {
      const lm = item.m1Raw.toLowerCase();
      const m1Status =
        lm.includes("thỉnh") || lm.includes("visiting")
          ? "VISITING"
          : lm.includes("cơ hữu") || lm.includes("m1") || lm.includes("verified")
            ? "VERIFIED_M1"
            : null;
      if (m1Status) {
        const existingProfile = await prisma.lecturerSemesterProfile.findFirst({
          where: { lecturerId: lecturer.id, semesterId: semester.id },
          orderBy: [{ version: "desc" }],
        });
        if (!existingProfile) {
          await prisma.lecturerSemesterProfile.create({
            data: {
              lecturerId: lecturer.id,
              semesterId: semester.id,
              version: 1,
              m1Status,
              sourceEmploymentRaw: item.m1Raw.slice(0, 64),
              verificationStatus: "VERIFIED",
              evidenceRef: `XLSX: ${detection.file_name}`.slice(0, 255),
              effectiveFrom: semester.startDate,
              approvedBy: options?.actorId ?? null,
              approvedAt: new Date(),
            },
          });
          profilesUpdated += 1;
        } else {
          await prisma.lecturerSemesterProfile.update({
            where: { id: existingProfile.id },
            data: {
              m1Status,
              sourceEmploymentRaw: item.m1Raw.slice(0, 64),
              verificationStatus: "VERIFIED",
            },
          });
          profilesUpdated += 1;
        }
      }
    }
  }

  return {
    lecturers_upserted: lecturersUpserted,
    profiles_updated: profilesUpdated,
    campaigns_synced: 0,
    evaluations_synced: 0,
    semester_id: semester.id,
    semester_code: semester.code,
  };
}
