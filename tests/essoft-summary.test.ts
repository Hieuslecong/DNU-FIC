import { describe, expect, it } from "vitest";
import {
  matchesBearerToken,
  parseSummaryPayload,
  summaryIngestEnabled,
  parseStoredSnapshot,
  snapshotHash,
  summaryPayloadSchema,
  summaryPublishEnabled,
  SUMMARY_APPROVAL,
} from "@/lib/essoft-summary";

const statuses = {
  "Đang học": 0, "Bảo lưu": 0, "Thôi học": 0,
  "Bỏ học": 0, "Tốt nghiệp": 0, "Khác": 0,
};
const percentages = {
  "Đang học": 0, "Bảo lưu": 0, "Thôi học": 0,
  "Bỏ học": 0, "Tốt nghiệp": 0, "Khác": 0,
};

function completePayload() {
  const classCatalog = Array.from({ length: 67 }, (_, index) => {
    const cohort = 15 + (index % 6);
    return { id: index + 100, name: `CNTT ${cohort} - ${String(index + 1).padStart(2, "0")}`, cohort };
  });
  const classes = classCatalog.map(row => ({
    id_lop: row.id, ten_lop: row.name, khoa_hoc: row.cohort,
    enrollment: 0, status_counts: { ...statuses }, percentages: { ...percentages }, decision_timeline: [],
  }));
  return {
    meta: {
      generated_at: "2026-12-12T13:00:00+00:00", scope: "CNTT K15-K20", catalog_class_count: 67,
      source_status: { qlsinhvien: "ok", nhapdiem: "ok", klgd: "ok" }, pii_policy: "aggregated only",
    },
    summary: { student_count: 0, status_counts: { ...statuses }, percentages: { ...percentages }, class_count: 67 },
    class_catalog: classCatalog, classes, decision_timeline: [], target_validation: null,
    courses_retake_top: [], risk_summary: { student_count: 0, students_at_risk: 0, risk_rate: 0 },
    teaching_load: [], extended_modules: {
      qlsinhvien: { status: "ok", decisions_without_valid_period: 0, history_missing_code_by_class: [] },
      nhapdiem: {
        status: "ok", provisional_debt_credits: 0, course_rows: 0, course_key_basis: "Ma_sv + Ky_hieu",
        coverage: classes.map(c => ({
          id_lop: c.id_lop, years: ["2026-2027"], rows: { "Học lại": 0, "Thi lại": 0 },
          affected: 0, students_at_risk: 0, provisional_debt_credits: 0,
        })),
      },
      klgd: { status: "ok", records_total: 0, source_records_total: 0,
        records_total_consistent: true, used_data_length: false, menus: ["ignored"] },
    },
  };
}

describe("ESSoft CNTT K15-K20 summary contract", () => {
  it("accepts and projects a complete aggregate-only snapshot", () => {
    const result = parseSummaryPayload(completePayload());
    expect(result.classes).toHaveLength(67);
    expect(result.extended_modules.nhapdiem.coverage).toHaveLength(67);
    expect(result.extended_modules.klgd).not.toHaveProperty("menus");
    expect(snapshotHash(parseStoredSnapshot(result))).toBe(snapshotHash(result));
    expect(snapshotHash(parseSummaryPayload(Object.fromEntries(Object.entries(completePayload()).reverse())))).toBe(snapshotHash(result));
  });

  it("rejects duplicate retake scope, inconsistent totals and positive KLGD mismatches", () => {
    const duplicate = completePayload();
    duplicate.extended_modules.nhapdiem.coverage[1].id_lop = duplicate.classes[0].id_lop;
    expect(() => parseSummaryPayload(duplicate)).toThrow();
    const credit = completePayload();
    credit.extended_modules.nhapdiem.provisional_debt_credits = 1;
    expect(() => parseSummaryPayload(credit)).toThrow();
    const klgd = completePayload();
    klgd.extended_modules.klgd.source_records_total = 3;
    expect(() => parseSummaryPayload(klgd)).toThrow();
  });

  it("retains cross-source anomalies, even at zero enrollment", () => {
    const input = completePayload();
    const nd = input.extended_modules.nhapdiem;
    Object.assign(nd.coverage[0], { rows: { "Học lại": 1, "Thi lại": 0 }, affected: 1, provisional_debt_credits: 3 });
    nd.course_rows = 1;
    nd.provisional_debt_credits = 3;
    const result = parseSummaryPayload(input);
    expect(result.anomalies).toEqual([{ code: "RETAKES_EXCEED_ROSTER", id_lop: 100, count: 1 }]);
    expect(result.extended_modules.nhapdiem.provisional_debt_credits).toBe(3);
  });

  it("rejects sample-sized or incomplete source snapshots", () => {
    const sample = completePayload();
    sample.classes = sample.classes.slice(0, 3);
    expect(summaryPayloadSchema.safeParse(sample).success).toBe(false);

    const missingSource = completePayload();
    missingSource.meta.source_status.nhapdiem = "not_requested";
    expect(() => parseSummaryPayload(missingSource)).toThrow();
  });

  it("reconciles per-class and overall status totals", () => {
    const payload = completePayload();
    payload.classes[0].enrollment = 1;
    payload.classes[0].status_counts["Đang học"] = 1;
    payload.classes[0].percentages["Đang học"] = 100;
    payload.summary.student_count = 1;
    expect(() => parseSummaryPayload(payload)).toThrow("Overall status counts do not reconcile");
  });

  it("rejects sensitive fields and values even in ignored diagnostics", () => {
    const withField = { ...completePayload(), extended_modules: { raw: [{ Ma_sv: "S123" }] } };
    expect(() => parseSummaryPayload(withField)).toThrow("Sensitive field is not accepted");

    const withValue = { ...completePayload(), teaching_load: [{ faculty_id: 1, faculty: "person@example.edu",
      academic_year: "2025-2026", term: 1, hours_scheduled: 1, hours_approved: 1 }] };
    expect(() => parseSummaryPayload(withValue)).toThrow("Sensitive value is not accepted");
  });

  it("keeps ingest and web publication disabled without explicit environment flags", () => {
    expect(summaryIngestEnabled({} as NodeJS.ProcessEnv)).toBe(false);
    expect(summaryPublishEnabled({} as NodeJS.ProcessEnv)).toBe(false);
    expect(summaryIngestEnabled({
      NODE_ENV: "test", ESSOFT_SUMMARY_INGEST_APPROVED: SUMMARY_APPROVAL, DNU_FIC_SYNC_TOKEN: "x".repeat(32),
    } as NodeJS.ProcessEnv)).toBe(true);
    expect(summaryPublishEnabled({ NODE_ENV: "test", ESSOFT_SUMMARY_WEB_APPROVED: SUMMARY_APPROVAL } as NodeJS.ProcessEnv)).toBe(true);
  });

  it("compares service bearer tokens without timing-sensitive string equality", () => {
    expect(matchesBearerToken("Bearer " + "a".repeat(32), "a".repeat(32))).toBe(true);
    expect(matchesBearerToken("Bearer " + "b".repeat(32), "a".repeat(32))).toBe(false);
    expect(matchesBearerToken(null, "a".repeat(32))).toBe(false);
  });

  it("validates optional PII-free V2.2 curriculums and analytics while rejecting PII", () => {
    const input = completePayload();
    Object.assign(input.extended_modules.nhapdiem, {
      curriculums: [{
        class_id: input.classes[0].id_lop,
        class_name: input.classes[0].ten_lop,
        major: "Hệ thống thông tin",
        major_code: "7480104",
        cohort_label: "2024-2028",
        declared_credits: 148,
        course_count: 1,
        unique_course_codes: 1,
        sum_regular_credits: 3,
        sum_conditional_credits: 0,
        courses: [{ stt: 1, semester: 1, code: "FIT4001", name: "Nhập môn CNTT", credits: 3, conditional: false }],
      }],
      analytics: [{
        class_id: input.classes[0].id_lop,
        class_name: input.classes[0].ten_lop,
        student_count_transcript: 15,
        gpa_distribution: { "3.20–3.59 (Giỏi)": 7 },
        credit_distribution: { "90–119 TC": 10 },
        course_analytics: [{
          code: "FIT4001", name: "Nhập môn CNTT", credits: 3, semester: "1",
          graded_students: 14, failed_students: 1, fail_rate: 7.14,
          retake_records: 1, reexam_records: 0, unique_affected_students: 1,
        }],
        curriculum_reconciliation: {
          ctdt_unique_codes: 70, transcript_unique_codes: 45,
          ungraded_in_transcript_count: 25, ungraded_in_transcript_codes: [],
          retake_codes_matched_ctdt: 1, retake_codes_outside_ctdt: [],
          timetable_matched_ctdt_codes: ["FIT4001"],
          note: "Môn chưa có điểm trên bảng điểm không đồng nghĩa chưa được mở.",
        },
      }],
    });
    const parsed = parseSummaryPayload(input);
    expect(parsed.extended_modules.nhapdiem.curriculums).toHaveLength(1);
    expect(parsed.extended_modules.nhapdiem.analytics).toHaveLength(1);
  });
});
