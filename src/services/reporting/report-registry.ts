import { AuthContext, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkBatchDepartmentAuthorization } from "@/services/import/import-service";
import { computeDataQualitySummary } from "@/services/quality/data-quality-service";
import { hasHrQualityReadPrivilege } from "@/services/quality/security-sanitizer";
import { queryFacultyDirectory } from "@/services/schedule/faculty-query";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";
import { computeSemesterWorkloadReport } from "@/services/workload/workload-service";
import { ExcelExportColumn } from "@/services/reporting/excel-exporter";

export interface ReportFilterInput {
  semesterId?: string | null;
  academicYearId?: string | null;
  weekNo?: number | null;
  departmentId?: string | null;
  unitId?: string | null;
  lecturerId?: string | null;
  m1Status?: string | null;
}

export interface ReportExecutionResult {
  forbidden?: boolean;
  metadata: {
    report_id: string;
    report_title: string;
    report_version: string;
    data_classification: string;
    generated_at: string;
    generated_by: string;
    semester_code: string;
    scope: string;
    source: string;
    disclaimer: string;
  };
  columns: ExcelExportColumn[];
  rows: Array<Record<string, unknown>>;
}

export type AnyRoleCode = (typeof RoleCode)[keyof typeof RoleCode];

export interface ReportDefinition {
  id: string;
  title: string;
  category: "FACULTY" | "WORKLOAD" | "SCHEDULE" | "QUALITY" | "EXECUTIVE";
  version: string;
  dataClassification: string;
  requiredRoles: AnyRoleCode[];
  supportedFilters: Array<"academic_year" | "semester" | "week" | "department" | "unit" | "lecturer" | "m1_status">;
  exportRules: string[];
  query: (auth: AuthContext, filters: ReportFilterInput) => Promise<ReportExecutionResult>;
}

const ALL_OPS_ROLES: AnyRoleCode[] = [
  RoleCode.TECH_ADMIN,
  RoleCode.FACULTY_LEAD,
  RoleCode.DEPT_HEAD,
  RoleCode.ACADEMIC_STAFF,
  RoleCode.AUDITOR,
];

const HR_QUALITY_ROLES: AnyRoleCode[] = [
  RoleCode.FACULTY_LEAD,
  RoleCode.DEPT_HEAD,
  RoleCode.QA_OFFICER,
  RoleCode.AUDITOR,
  RoleCode.ACADEMIC_STAFF,
  RoleCode.LECTURER,
];

function checkScopeAndBuildMeta(
  auth: AuthContext,
  def: Pick<ReportDefinition, "id" | "title" | "version" | "dataClassification">,
  semesterCode: string | null,
  filters: ReportFilterInput,
  source: string,
  disclaimer: string
): { forbidden: boolean; meta: ReportExecutionResult["metadata"] } {
  const deptIds = auth.authorizedDepartmentIds();
  if (filters.departmentId && deptIds !== null && !deptIds.includes(filters.departmentId)) {
    return {
      forbidden: true,
      meta: {
        report_id: def.id,
        report_title: def.title,
        report_version: def.version,
        data_classification: def.dataClassification,
        generated_at: new Date().toISOString(),
        generated_by: auth.user.fullName,
        semester_code: semesterCode ?? "N/A",
        scope: "FORBIDDEN",
        source,
        disclaimer,
      },
    };
  }

  return {
    forbidden: false,
    meta: {
      report_id: def.id,
      report_title: def.title,
      report_version: def.version,
      data_classification: def.dataClassification,
      generated_at: new Date().toISOString(),
      generated_by: auth.user.fullName,
      semester_code: semesterCode ?? "Chưa chọn học kỳ",
      scope: filters.departmentId
        ? `DEPT:${filters.departmentId}`
        : deptIds !== null
          ? `DEPT_SCOPED(${deptIds.length})`
          : "ALL_AUTHORIZED",
      source,
      disclaimer,
    },
  };
}

export const REPORT_REGISTRY: ReportDefinition[] = [
  {
    id: "RPT_FACULTY_SEMESTER",
    title: "1. Danh sách giảng viên theo học kỳ",
    category: "FACULTY",
    version: "1.0.0",
    dataClassification: "INTERNAL_HR_REDACTED_NO_PII",
    requiredRoles: [...ALL_OPS_ROLES, RoleCode.LECTURER],
    supportedFilters: ["semester", "week", "department", "m1_status"],
    exportRules: ["Loại bỏ hoàn toàn PII AD–AF", "Giữ nguyên trạng thái UNKNOWN khi chưa xác minh M1"],
    async query(auth, filters) {
      const dir = await queryFacultyDirectory({
        auth,
        semesterId: filters.semesterId,
        weekNo: filters.weekNo,
        departmentId: filters.departmentId,
        m1Status: filters.m1Status,
      });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        dir.semester?.code ?? null,
        filters,
        "Lecturers + LecturerSemesterProfile + TeachingAssignment",
        "Không bao gồm PII AD–AF. Chỉ tổng hợp giảng viên có hồ sơ hợp lệ theo scope."
      );
      if (check.forbidden || dir.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      const rows = dir.items
        .filter((i) => !filters.lecturerId || i.id === filters.lecturerId)
        .filter((i) => !filters.unitId || i.unit_name !== null);
      return {
        metadata: check.meta,
        columns: [
          { key: "employee_code", header: "Mã GV", width: 14 },
          { key: "full_name", header: "Họ và tên", width: 28 },
          { key: "department_name", header: "Khoa chủ quản", width: 24 },
          { key: "unit_name", header: "Bộ môn", width: 24 },
          { key: "m1_status", header: "Phân loại M1", width: 16 },
          { key: "verified_status", header: "Trạng thái hồ sơ", width: 16 },
          { key: "assigned_periods", header: "Tiết phân công", width: 16 },
          { key: "week_periods", header: "Tiết tuần chọn", width: 18 },
        ],
        rows: rows.map((r) => ({
          employee_code: r.employee_code ?? "CHƯA CÓ MÃ",
          full_name: r.full_name,
          department_name: r.department_name ?? "Chưa phân khoa",
          unit_name: r.unit_name ?? "—",
          m1_status: r.m1_status,
          verified_status: r.verified_status,
          assigned_periods: r.assigned_periods,
          week_periods: r.week_periods,
        })),
      };
    },
  },
  {
    id: "RPT_VERIFIED_M1",
    title: "2. Danh sách giảng viên M1 đã xác minh",
    category: "FACULTY",
    version: "1.0.0",
    dataClassification: "INTERNAL_HR_VERIFIED",
    requiredRoles: ALL_OPS_ROLES,
    supportedFilters: ["semester", "department"],
    exportRules: ["Chỉ xuất bản ghi có m1_status = VERIFIED_M1", "Không tự động quy Cơ hữu thành VERIFIED_M1"],
    async query(auth, filters) {
      const dir = await queryFacultyDirectory({
        auth,
        semesterId: filters.semesterId,
        departmentId: filters.departmentId,
        m1Status: "VERIFIED_M1",
      });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        dir.semester?.code ?? null,
        filters,
        "LecturerSemesterProfile (VERIFIED_M1)",
        "Chỉ gồm giảng viên đã được xác minh VERIFIED_M1 trong học kỳ (D04)."
      );
      if (check.forbidden || dir.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      return {
        metadata: check.meta,
        columns: [
          { key: "employee_code", header: "Mã GV", width: 14 },
          { key: "full_name", header: "Họ và tên", width: 28 },
          { key: "department_name", header: "Khoa chủ quản", width: 24 },
          { key: "unit_name", header: "Bộ môn", width: 24 },
          { key: "m1_status", header: "Trạng thái M1", width: 16 },
          { key: "assigned_periods", header: "Tiết phân công", width: 16 },
        ],
        rows: dir.items.map((r) => ({
          employee_code: r.employee_code ?? "—",
          full_name: r.full_name,
          department_name: r.department_name ?? "Chưa phân khoa",
          unit_name: r.unit_name ?? "—",
          m1_status: r.m1_status,
          assigned_periods: r.assigned_periods,
        })),
      };
    },
  },
  {
    id: "RPT_ASSIGNED_PERIODS",
    title: "3. Tổng hợp tiết phân công (Kế hoạch)",
    category: "WORKLOAD",
    version: "1.0.0",
    dataClassification: "INTERNAL_ACADEMIC_PLAN",
    requiredRoles: [...ALL_OPS_ROLES, RoleCode.LECTURER],
    supportedFilters: ["academic_year", "semester", "week", "department", "lecturer", "m1_status"],
    exportRules: ["Không đánh đồng tiết phân công với giờ chuẩn (equivalent_hours)"],
    async query(auth, filters) {
      const rep = await computeSemesterWorkloadReport({
        auth,
        semesterId: filters.semesterId,
        academicYearId: filters.academicYearId,
        weekNo: filters.weekNo,
        departmentId: filters.departmentId,
        m1Status: filters.m1Status,
      });
      if ("forbidden" in rep && rep.forbidden) {
        return {
          forbidden: true,
          metadata: checkScopeAndBuildMeta(auth, this, null, filters, "TeachingAssignment", "").meta,
          columns: [],
          rows: [],
        };
      }
      const okRep = rep as Exclude<typeof rep, { forbidden: true }>;
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        okRep.semester?.code ?? null,
        filters,
        "TeachingAssignment (ACTIVE)",
        "Tiết phân công là số tiết theo kế hoạch TKB, không đồng nhất với giờ quy đổi chuẩn."
      );
      const items = okRep.items.filter((i) => !filters.lecturerId || i.lecturer_id === filters.lecturerId);
      return {
        metadata: check.meta,
        columns: [
          { key: "employee_code", header: "Mã GV", width: 14 },
          { key: "lecturer_name", header: "Giảng viên", width: 28 },
          { key: "department_name", header: "Khoa chủ quản", width: 22 },
          { key: "m1_status", header: "Nhóm M1", width: 16 },
          { key: "assigned_periods", header: "Tiết phân công (TKB)", width: 20 },
          { key: "scheduled_periods", header: "Tiết kế hoạch còn lại", width: 22 },
        ],
        rows: items.map((i) => ({
          employee_code: i.employee_code ?? "—",
          lecturer_name: i.full_name,
          department_name: i.department_name ?? "Chưa phân khoa",
          m1_status: i.m1_status,
          assigned_periods: i.assigned_periods,
          scheduled_periods: i.scheduled_periods,
        })),
      };
    },
  },
  {
    id: "RPT_CONFIRMED_PERIODS",
    title: "4. Tổng hợp tiết đã xác nhận thực giảng",
    category: "WORKLOAD",
    version: "1.0.0",
    dataClassification: "INTERNAL_ACADEMIC_ACTUAL",
    requiredRoles: [...ALL_OPS_ROLES, RoleCode.LECTURER],
    supportedFilters: ["academic_year", "semester", "week", "department", "lecturer", "m1_status"],
    exportRules: ["Chỉ tính các buổi CONFIRMED/MAKEUP đã xác nhận thực tế; không tự xác nhận buổi quá khứ"],
    async query(auth, filters) {
      const rep = await computeSemesterWorkloadReport({
        auth,
        semesterId: filters.semesterId,
        academicYearId: filters.academicYearId,
        weekNo: filters.weekNo,
        departmentId: filters.departmentId,
        m1Status: filters.m1Status,
      });
      if ("forbidden" in rep && rep.forbidden) {
        return {
          forbidden: true,
          metadata: checkScopeAndBuildMeta(auth, this, null, filters, "TeachingConfirmation", "").meta,
          columns: [],
          rows: [],
        };
      }
      const okRep = rep as Exclude<typeof rep, { forbidden: true }>;
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        okRep.semester?.code ?? null,
        filters,
        "TeachingConfirmation (CONFIRMED)",
        "Chỉ gồm số tiết đã được xác nhận thực giảng rõ ràng (D06)."
      );
      const items = okRep.items.filter((i) => !filters.lecturerId || i.lecturer_id === filters.lecturerId);
      return {
        metadata: check.meta,
        columns: [
          { key: "employee_code", header: "Mã GV", width: 14 },
          { key: "lecturer_name", header: "Giảng viên", width: 28 },
          { key: "department_name", header: "Khoa chủ quản", width: 22 },
          { key: "scheduled_periods", header: "Tiết kế hoạch", width: 16 },
          { key: "confirmed_periods", header: "Tiết đã xác nhận", width: 18 },
          { key: "completion_percent", header: "Tỉ lệ xác nhận (%)", width: 18 },
        ],
        rows: items.map((i) => ({
          employee_code: i.employee_code ?? "—",
          lecturer_name: i.full_name,
          department_name: i.department_name ?? "Chưa phân khoa",
          scheduled_periods: i.scheduled_periods,
          confirmed_periods: i.confirmed_periods,
          completion_percent:
            i.scheduled_periods > 0
              ? Math.round((i.confirmed_periods / i.scheduled_periods) * 10000) / 100
              : "N/A",
        })),
      };
    },
  },
  {
    id: "RPT_WORKLOAD_NORM",
    title: "5. Giờ chuẩn và định mức giảng viên (D05)",
    category: "WORKLOAD",
    version: "1.0.0",
    dataClassification: "INTERNAL_POLICY_WORKLOAD",
    requiredRoles: [...ALL_OPS_ROLES, RoleCode.LECTURER],
    supportedFilters: ["academic_year", "semester", "department", "lecturer", "m1_status"],
    exportRules: [
      "Giữ nguyên null / CHƯA CẤU HÌNH nếu chưa có Policy APPROVED",
      "Không biến UNKNOWN hoặc null thành 0",
    ],
    async query(auth, filters) {
      const rep = await computeSemesterWorkloadReport({
        auth,
        semesterId: filters.semesterId,
        academicYearId: filters.academicYearId,
        departmentId: filters.departmentId,
        m1Status: filters.m1Status,
      });
      if ("forbidden" in rep && rep.forbidden) {
        return {
          forbidden: true,
          metadata: checkScopeAndBuildMeta(auth, this, null, filters, "PolicyVersion + WorkloadCalculator", "").meta,
          columns: [],
          rows: [],
        };
      }
      const okRep = rep as Exclude<typeof rep, { forbidden: true }>;
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        okRep.semester?.code ?? null,
        filters,
        "WorkloadCalculator + PolicyVersion",
        "Giá trị null được giữ nguyên thành CHƯA CẤU HÌNH (D05), tuyệt đối không ép thành 0."
      );
      const items = okRep.items.filter((i) => !filters.lecturerId || i.lecturer_id === filters.lecturerId);
      return {
        metadata: check.meta,
        columns: [
          { key: "employee_code", header: "Mã GV", width: 14 },
          { key: "lecturer_name", header: "Giảng viên", width: 26 },
          { key: "m1_status", header: "Phân loại M1", width: 16 },
          { key: "assigned_periods", header: "Tiết phân công", width: 16 },
          { key: "planned_equivalent_hours", header: "Giờ chuẩn DK", width: 16 },
          { key: "confirmed_equivalent_hours", header: "Giờ chuẩn XN", width: 16 },
          { key: "adjusted_target", header: "Định mức áp dụng", width: 18 },
          { key: "workload_status", header: "Trạng thái định mức", width: 22 },
          { key: "policy_version_label", header: "Phiên bản quy chế", width: 24 },
        ],
        rows: items.map((i) => ({
          employee_code: i.employee_code ?? "—",
          lecturer_name: i.full_name,
          m1_status: i.m1_status,
          assigned_periods: i.assigned_periods,
          planned_equivalent_hours: i.planned_equivalent_hours ?? "CHƯA CẤU HÌNH",
          confirmed_equivalent_hours: i.confirmed_equivalent_hours ?? "CHƯA CẤU HÌNH",
          adjusted_target: i.adjusted_target ?? "CHƯA CẤU HÌNH",
          workload_status: i.workload_status,
          policy_version_label: i.policy_name
            ? `${i.policy_name} (v${i.policy_version_no ?? 1})`
            : "CHƯA PHÊ DUYỆT D05",
        })),
      };
    },
  },
  {
    id: "RPT_WEEKLY_SCHEDULE",
    title: "6. Lịch giảng dạy theo tuần",
    category: "SCHEDULE",
    version: "1.0.0",
    dataClassification: "INTERNAL_SCHEDULE",
    requiredRoles: [...ALL_OPS_ROLES, RoleCode.LECTURER],
    supportedFilters: ["semester", "week", "department", "lecturer"],
    exportRules: ["Ngày theo múi giờ Asia/Ho_Chi_Minh", "Phản ánh cả các buổi điều phối nội bộ nếu có"],
    async query(auth, filters) {
      const isSelf = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER);
      if (isSelf && filters.lecturerId && filters.lecturerId !== auth.user.lecturerId) {
        const check = checkScopeAndBuildMeta(
          auth,
          this,
          null,
          filters,
          "ScheduleEngine (Asia/Ho_Chi_Minh)",
          "Lịch chi tiết theo tuần đã chọn."
        );
        return { forbidden: true, metadata: { ...check.meta, scope: "FORBIDDEN" }, columns: [], rows: [] };
      }
      const enforcedLecturerId = isSelf
        ? (auth.user.lecturerId ?? "00000000-0000-0000-0000-000000000000")
        : filters.lecturerId;
      const bundle = await loadSemesterScheduleBundle({
        auth,
        semesterId: filters.semesterId,
        weekNo: filters.weekNo,
        departmentIdFilter: filters.departmentId,
        lecturerIdFilter: enforcedLecturerId ?? undefined,
        weekOnly: filters.weekNo !== null && filters.weekNo !== undefined,
        skipConflicts: true,
      });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        bundle.semester?.code ?? null,
        filters,
        "ScheduleEngine (Asia/Ho_Chi_Minh)",
        "Lịch chi tiết theo tuần đã chọn."
      );
      if (check.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      const targetWeek = bundle.selectedWeek?.weekNo ?? filters.weekNo;
      const sessions = bundle.sessions
        .filter((s) => (targetWeek !== null && targetWeek !== undefined ? s.weekNo === targetWeek : true))
        .filter((s) => !enforcedLecturerId || s.lecturerId === enforcedLecturerId);
      return {
        metadata: check.meta,
        columns: [
          { key: "date", header: "Ngày dạy", width: 14 },
          { key: "week_no", header: "Tuần", width: 8 },
          { key: "session_of_day", header: "Buổi", width: 10 },
          { key: "lecturer_name", header: "Giảng viên (nguồn)", width: 26 },
          { key: "course_code", header: "Mã HP", width: 14 },
          { key: "section_code", header: "Lớp học phần", width: 20 },
          { key: "room_code", header: "Phòng", width: 14 },
          { key: "period_count", header: "Số tiết", width: 10 },
          { key: "status", header: "Trạng thái buổi", width: 18 },
        ],
        rows: sessions.map((s) => ({
          date: s.date,
          week_no: s.weekNo ?? "—",
          session_of_day: s.sessionOfDay,
          lecturer_name: s.lecturerNameRaw ?? "UNRESOLVED",
          course_code: s.courseCode,
          section_code: s.sectionCode,
          room_code: s.roomCode ?? "—",
          period_count: s.periodCount,
          status: s.status,
        })),
      };
    },
  },
  {
    id: "RPT_SCHEDULE_CONFLICTS",
    title: "7. Báo cáo xung đột lịch giảng dạy",
    category: "SCHEDULE",
    version: "1.0.0",
    dataClassification: "INTERNAL_OPERATIONAL_ALERT",
    requiredRoles: ALL_OPS_ROLES,
    supportedFilters: ["semester", "week", "department"],
    exportRules: ["Phân biệt rõ DEFINITE_CONFLICT và POTENTIAL_CONFLICT (D02)"],
    async query(auth, filters) {
      const bundle = await loadSemesterScheduleBundle({
        auth,
        semesterId: filters.semesterId,
        weekNo: filters.weekNo,
        departmentIdFilter: filters.departmentId,
      });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        bundle.semester?.code ?? null,
        filters,
        "ConflictDetector",
        "Xung đột lịch phát hiện theo quy tắc D02; không tự động sửa lịch."
      );
      if (check.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      const conflicts = bundle.conflicts.filter((c) =>
        filters.weekNo ? c.weekNo === filters.weekNo : true
      );
      return {
        metadata: check.meta,
        columns: [
          { key: "id", header: "Mã xung đột", width: 18 },
          { key: "type", header: "Loại xung đột", width: 20 },
          { key: "certainty", header: "Mức độ chắc chắn", width: 20 },
          { key: "date", header: "Ngày", width: 14 },
          { key: "week_no", header: "Tuần", width: 10 },
          { key: "session_of_day", header: "Buổi", width: 10 },
          { key: "reason", header: "Chi tiết", width: 48 },
        ],
        rows: conflicts.map((c) => ({
          id: c.id,
          type: c.type,
          certainty: c.certainty,
          date: c.date ?? "—",
          week_no: c.weekNo ?? "—",
          session_of_day: c.sessionOfDay ?? "—",
          reason: c.reason,
        })),
      };
    },
  },
  {
    id: "RPT_TKB_RECONCILIATION",
    title: "8. Đối soát thời khóa biểu (Import Batches)",
    category: "SCHEDULE",
    version: "1.0.0",
    dataClassification: "INTERNAL_AUDIT_RECONCILIATION",
    requiredRoles: ALL_OPS_ROLES,
    supportedFilters: ["semester"],
    exportRules: ["Báo cáo theo từng đợt import đã upload/apply", "Không chứa PII AD–AF"],
    async query(auth, filters) {
      const sem = filters.semesterId
        ? await prisma.semester.findUnique({ where: { id: filters.semesterId } })
        : await prisma.semester.findFirst({ where: { isActive: true } });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        sem?.code ?? null,
        filters,
        "ImportBatch + ImportReconciliationIssue",
        "Tổng hợp lịch sử đối soát file Excel TKB."
      );
      if (check.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      const deptIds = auth.authorizedDepartmentIds();
      const rawBatches = sem
        ? await prisma.importBatch.findMany({
            where: { semesterId: sem.id },
            include: { _count: { select: { rows: true, issues: true, assignments: true } } },
            orderBy: { createdAt: "desc" },
          })
        : [];
      const batches = rawBatches.filter((b) => checkBatchDepartmentAuthorization(b.summaryJson, deptIds));
      return {
        metadata: check.meta,
        columns: [
          { key: "file_name", header: "Tên tệp", width: 32 },
          { key: "status", header: "Trạng thái batch", width: 18 },
          { key: "total_rows", header: "Số dòng đọc", width: 14 },
          { key: "assignments_count", header: "Phân công hiệu lực", width: 18 },
          { key: "issues_count", header: "Số vấn đề đối soát", width: 18 },
          { key: "created_at", header: "Thời điểm tải lên", width: 22 },
        ],
        rows: batches.map((b) => {
          const sum = (b.summaryJson as Record<string, unknown>) ?? {};
          return {
            file_name: b.fileName,
            status: b.status,
            total_rows: typeof sum.totalRows === "number" ? sum.totalRows : b._count.rows,
            assignments_count: b._count.assignments,
            issues_count: b._count.issues,
            created_at: b.createdAt.toISOString(),
          };
        }),
      };
    },
  },
  {
    id: "RPT_PUBLISHED_SURVEYS",
    title: "9. Kết quả khảo sát đã được phép công bố",
    category: "QUALITY",
    version: "1.0.0",
    dataClassification: "INTERNAL_SURVEY_PUBLISHED_ONLY",
    requiredRoles: HR_QUALITY_ROLES,
    supportedFilters: ["semester", "department", "lecturer"],
    exportRules: [
      "Chặn TECH_ADMIN mặc định",
      "Không xuất đợt WITHHELD_SMALL_SAMPLE",
      "Không xuất ý kiến chưa kiểm duyệt",
    ],
    async query(auth, filters) {
      if (!hasHrQualityReadPrivilege(auth)) {
        return {
          forbidden: true,
          metadata: checkScopeAndBuildMeta(auth, this, null, filters, "SurveyAggregate", "").meta,
          columns: [],
          rows: [],
        };
      }
      const sem = filters.semesterId
        ? await prisma.semester.findUnique({ where: { id: filters.semesterId } })
        : await prisma.semester.findFirst({ where: { isActive: true } });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        sem?.code ?? null,
        filters,
        "SurveyAggregate (publishState = PUBLISHED)",
        "Chỉ xuất đợt khảo sát đạt ngưỡng mẫu tối thiểu (PUBLISHED); tuyệt đối ẩn dữ liệu dưới ngưỡng."
      );
      if (check.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      const deptIds = auth.authorizedDepartmentIds();
      const isSelf = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER);
      if (isSelf && filters.lecturerId && filters.lecturerId !== auth.user.lecturerId) {
        return { forbidden: true, metadata: { ...check.meta, scope: "FORBIDDEN" }, columns: [], rows: [] };
      }
      const enforcedLecturerId = isSelf
        ? (auth.user.lecturerId ?? "00000000-0000-0000-0000-000000000000")
        : filters.lecturerId;
      const aggs = sem
        ? await prisma.surveyAggregate.findMany({
            where: {
              semesterId: sem.id,
              publishState: "PUBLISHED",
              ...(enforcedLecturerId ? { lecturerId: enforcedLecturerId } : {}),
              ...(deptIds !== null
                ? { lecturer: { departmentId: { in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"] } } }
                : filters.departmentId
                  ? { lecturer: { departmentId: filters.departmentId } }
                  : {}),
            },
            include: {
              campaign: { include: { courseSection: { include: { course: true } } } },
              lecturer: { include: { department: true } },
            },
          })
        : [];
      return {
        metadata: check.meta,
        columns: [
          { key: "campaign_name", header: "Đợt khảo sát", width: 28 },
          { key: "course_code", header: "Mã HP", width: 14 },
          { key: "section_code", header: "Lớp học phần", width: 20 },
          { key: "lecturer_name", header: "Giảng viên", width: 26 },
          { key: "valid_response_count", header: "Mẫu hợp lệ", width: 14 },
          { key: "eligible_count", header: "Sinh viên đủ ĐK", width: 16 },
          { key: "response_rate_percent", header: "Tỉ lệ tham gia (%)", width: 18 },
        ],
        rows: aggs.map((a) => {
          const sum = (a.summaryJson as Record<string, unknown>) ?? {};
          return {
            campaign_name: a.campaign.name,
            course_code: a.campaign.courseSection.course.code,
            section_code: a.campaign.courseSection.code,
            lecturer_name: a.lecturer.fullName,
            valid_response_count: a.validResponseCount,
            eligible_count: a.eligibleCount,
            response_rate_percent: typeof sum.response_rate_percent === "number" ? sum.response_rate_percent : 0,
          };
        }),
      };
    },
  },
  {
    id: "RPT_EVALUATION_PROGRESS",
    title: "10. Tiến độ và kết quả đánh giá giảng viên",
    category: "QUALITY",
    version: "1.0.0",
    dataClassification: "CONFIDENTIAL_HR_EVALUATION",
    requiredRoles: HR_QUALITY_ROLES,
    supportedFilters: ["semester", "department", "lecturer"],
    exportRules: [
      "Chặn TECH_ADMIN đọc nội dung nhận xét nhân sự",
      "Chỉ xuất xếp loại chính thức nếu có quy chế D10 phê duyệt",
    ],
    async query(auth, filters) {
      if (!hasHrQualityReadPrivilege(auth)) {
        return {
          forbidden: true,
          metadata: checkScopeAndBuildMeta(auth, this, null, filters, "LecturerSelfAssessment", "").meta,
          columns: [],
          rows: [],
        };
      }
      const sem = filters.semesterId
        ? await prisma.semester.findUnique({ where: { id: filters.semesterId } })
        : await prisma.semester.findFirst({ where: { isActive: true } });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        sem?.code ?? null,
        filters,
        "LecturerSelfAssessment + EvaluationCycle",
        "Không tự suy diễn kết quả xếp loại nếu thiếu bộ tiêu chí D10 chính thức."
      );
      if (check.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      const deptIds = auth.authorizedDepartmentIds();
      const isSelf = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER);
      if (isSelf && filters.lecturerId && filters.lecturerId !== auth.user.lecturerId) {
        return { forbidden: true, metadata: { ...check.meta, scope: "FORBIDDEN" }, columns: [], rows: [] };
      }
      const enforcedLecturerId = isSelf
        ? (auth.user.lecturerId ?? "00000000-0000-0000-0000-000000000000")
        : filters.lecturerId;
      const rows = sem
        ? await prisma.lecturerSelfAssessment.findMany({
            where: {
              semesterId: sem.id,
              ...(enforcedLecturerId ? { lecturerId: enforcedLecturerId } : {}),
              ...(deptIds !== null
                ? { lecturer: { departmentId: { in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"] } } }
                : filters.departmentId
                  ? { lecturer: { departmentId: filters.departmentId } }
                  : {}),
            },
            include: {
              cycle: { select: { name: true } },
              lecturer: { include: { department: true } },
              _count: { select: { reviews: true, evidences: true } },
            },
          })
        : [];
      return {
        metadata: check.meta,
        columns: [
          { key: "cycle_name", header: "Đợt đánh giá", width: 28 },
          { key: "employee_code", header: "Mã GV", width: 14 },
          { key: "lecturer_name", header: "Giảng viên", width: 26 },
          { key: "department_name", header: "Khoa", width: 20 },
          { key: "status", header: "Trạng thái hồ sơ", width: 18 },
          { key: "rating_status", header: "Trạng thái quy chế (D10)", width: 26 },
          { key: "reviews_count", header: "Số nhận xét", width: 14 },
        ],
        rows: rows.map((r) => ({
          cycle_name: r.cycle.name,
          employee_code: r.lecturer.employeeCode ?? "—",
          lecturer_name: r.lecturer.fullName,
          department_name: r.lecturer.department?.name ?? "—",
          status: r.status,
          rating_status: r.ratingStatus,
          reviews_count: r._count.reviews,
        })),
      };
    },
  },
  {
    id: "RPT_DATA_QUALITY",
    title: "11. Báo cáo chất lượng dữ liệu & đối soát danh tính",
    category: "QUALITY",
    version: "1.0.0",
    dataClassification: "INTERNAL_DATA_GOVERNANCE",
    requiredRoles: ALL_OPS_ROLES,
    supportedFilters: ["semester", "department"],
    exportRules: ["Tách biệt rõ số thực thể giảng viên chưa xác minh và số dòng phân công UNRESOLVED_IDENTITY"],
    async query(auth, filters) {
      const dq = await computeDataQualitySummary({
        auth,
        semesterId: filters.semesterId,
        departmentId: filters.departmentId,
      });
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        dq.semester?.code ?? null,
        filters,
        "DataQualityService (Import + Identity + Conflicts)",
        dq.entity_metrics.note
      );
      if (check.forbidden) return { forbidden: true, metadata: check.meta, columns: [], rows: [] };
      return {
        metadata: check.meta,
        columns: [
          { key: "metric_group", header: "Nhóm chỉ tiêu", width: 24 },
          { key: "metric_name", header: "Chỉ tiêu", width: 38 },
          { key: "value", header: "Giá trị", width: 20 },
        ],
        rows: [
          { metric_group: "Import Rows", metric_name: "Tổng dòng nguồn đã đọc (Source rows)", value: dq.row_metrics.source_rows_total },
          { metric_group: "Import Rows", metric_name: "Số khóa phân công duy nhất (Unique keys)", value: dq.row_metrics.unique_assignment_keys },
          { metric_group: "Import Rows", metric_name: "Số dòng trùng hoàn toàn được gộp (Exact duplicates)", value: dq.row_metrics.exact_duplicates_collapsed },
          { metric_group: "Assignment Identity", metric_name: "Phân công đã gắn giảng viên", value: dq.row_metrics.resolved_assignment_rows },
          { metric_group: "Assignment Identity", metric_name: "Phân công UNRESOLVED_IDENTITY", value: dq.row_metrics.unresolved_identity_rows },
          { metric_group: "Schedule Integrity", metric_name: "Phân công có cảnh báo xung đột (CONFLICT)", value: dq.row_metrics.conflict_rows },
          { metric_group: "Lecturer Entities", metric_name: "Thực thể giảng viên VERIFIED", value: dq.entity_metrics.verified_lecturer_entities },
          { metric_group: "Lecturer Entities", metric_name: "Thực thể giảng viên PROVISIONAL", value: dq.entity_metrics.provisional_lecturer_entities },
          { metric_group: "Lecturer Entities", metric_name: "Nhóm danh tính chưa xác minh (Unresolved Entities)", value: dq.entity_metrics.unresolved_lecturer_entities },
        ],
      };
    },
  },
  {
    id: "RPT_EXECUTIVE_SUMMARY",
    title: "12. Báo cáo quản trị tổng hợp toàn khoa",
    category: "EXECUTIVE",
    version: "1.0.0",
    dataClassification: "INTERNAL_EXECUTIVE_OVERVIEW",
    requiredRoles: ALL_OPS_ROLES,
    supportedFilters: ["semester", "department"],
    exportRules: ["Tổng hợp chỉ số điều hành theo học kỳ, giữ nguyên trạng thái POLICY_NOT_CONFIGURED khi thiếu D05"],
    async query(auth, filters) {
      const [rep, dq] = await Promise.all([
        computeSemesterWorkloadReport({
          auth,
          semesterId: filters.semesterId,
          departmentId: filters.departmentId,
        }),
        computeDataQualitySummary({
          auth,
          semesterId: filters.semesterId,
          departmentId: filters.departmentId,
        }),
      ]);
      if ("forbidden" in rep && rep.forbidden) {
        return {
          forbidden: true,
          metadata: checkScopeAndBuildMeta(auth, this, null, filters, "ExecutiveAggregator", "").meta,
          columns: [],
          rows: [],
        };
      }
      const okRep = rep as Exclude<typeof rep, { forbidden: true }>;
      const check = checkScopeAndBuildMeta(
        auth,
        this,
        okRep.semester?.code ?? null,
        filters,
        "WorkloadService + DataQualityService",
        "Báo cáo điều hành tổng hợp; các chỉ tiêu định mức giữ nguyên CHƯA CẤU HÌNH nếu thiếu D05."
      );
      return {
        metadata: check.meta,
        columns: [
          { key: "pillar", header: "Lĩnh vực", width: 24 },
          { key: "indicator", header: "Chỉ số điều hành", width: 38 },
          { key: "value", header: "Giá trị hiện tại", width: 24 },
        ],
        rows: [
          { pillar: "Giảng viên", indicator: "Thực thể giảng viên VERIFIED", value: dq.entity_metrics.verified_lecturer_entities },
          { pillar: "Giảng viên", indicator: "Giảng viên chưa xác minh M1", value: okRep.kpis.unverified_m1_count },
          { pillar: "Khối lượng giảng dạy", indicator: "Tổng tiết phân công kỳ", value: okRep.kpis.total_assigned_periods },
          { pillar: "Khối lượng giảng dạy", indicator: "Tổng tiết kế hoạch còn lại", value: okRep.kpis.total_scheduled_periods },
          { pillar: "Khối lượng giảng dạy", indicator: "Tổng tiết đã xác nhận thực giảng", value: okRep.kpis.total_confirmed_periods },
          {
            pillar: "Định mức (D05)",
            indicator: "Tổng giờ chuẩn dự kiến",
            value: okRep.kpis.total_planned_equivalent_hours ?? "CHƯA CẤU HÌNH D05",
          },
          { pillar: "Chất lượng dữ liệu", indicator: "Số dòng UNRESOLVED_IDENTITY", value: dq.row_metrics.unresolved_identity_rows },
          { pillar: "Lịch giảng dạy", indicator: "Số phân công có xung đột lịch", value: dq.row_metrics.conflict_rows },
        ],
      };
    },
  },
];

export function listPermittedReports(auth: AuthContext) {
  return REPORT_REGISTRY.filter((def) => {
    if (def.id === "RPT_PUBLISHED_SURVEYS" || def.id === "RPT_EVALUATION_PROGRESS") {
      if (!hasHrQualityReadPrivilege(auth)) return false;
    }
    return auth.hasAnyRole(def.requiredRoles);
  }).map((def) => ({
    id: def.id,
    title: def.title,
    category: def.category,
    version: def.version,
    data_classification: def.dataClassification,
    supported_filters: def.supportedFilters,
    export_rules: def.exportRules,
  }));
}

export function findReportDefinition(reportId: string): ReportDefinition | null {
  return REPORT_REGISTRY.find((r) => r.id === reportId) ?? null;
}

export function parseReportFiltersFromSearchParams(sp: URLSearchParams): ReportFilterInput {
  const weekNoRaw = sp.get("week_no")?.trim();
  const weekNo = weekNoRaw ? Number(weekNoRaw) : null;
  return {
    semesterId: sp.get("semester_id")?.trim() || null,
    academicYearId: sp.get("academic_year_id")?.trim() || null,
    weekNo: weekNo !== null && Number.isFinite(weekNo) ? weekNo : null,
    departmentId: sp.get("department_id")?.trim() || null,
    unitId: sp.get("unit_id")?.trim() || null,
    lecturerId: sp.get("lecturer_id")?.trim() || null,
    m1Status: sp.get("m1_status")?.trim() || null,
  };
}
