import { prisma } from "../src/lib/prisma";
import { normalizeSearchText } from "../src/lib/vietnamese";

const KNOWN_DEPT_CODES: Record<string, string> = {
  "công nghệ thông tin": "CNTT",
  "y": "Y",
  "dược": "DUOC",
  "luật": "LUAT",
  "imap": "IMAP",
  "điều dưỡng": "DIEU_DUONG",
  "du lịch": "DU_LICH",
  "truyền thông": "TRUYEN_THONG",
  "kế toán": "KE_TOAN",
  "ngôn ngữ anh": "NN_ANH",
  "tiếng anh cơ sở": "TACS",
  "ngôn ngữ và văn hóa trung quốc": "NN_TRUNG",
  "ngôn ngữ và văn hóa hàn quốc": "NN_HAN",
  "ngôn ngữ và văn hóa nhật bản": "NN_NHAT",
  "công nghệ kỹ thuật điện, điện tử": "CNKT_DDT",
  "công nghệ kỹ thuật ô tô": "CNKT_OTO",
  "quản trị kinh doanh và marketing": "QTKD_MKT",
  "chính trị - quốc phòng - thể chất": "CT_QP_TC",
  "khoa đào tạo và phát triển kỹ năng mềm": "KYNANGMEM",
  "viện đào tạo quốc tế": "VIEN_DTQT",
  "kinh tế và quản lý": "KT_QL",
  "kiến trúc và xây dựng": "KT_XD",
  "viện đào tạo y khoa quốc tế": "VIEN_YKQT",
  "viện công nghệ": "VIEN_CN",
  "tài chính ngân hàng": "TCNH",
  "logistics và kinh doanh quốc tế": "LOGISTICS",
  "tâm lý và khoa học giáo dục": "TAMLY_GD",
  "mỹ thuật và thiết kế": "MYTHUAT_TK",
  "viện công nghệ tài chính": "VIEN_CNTC",
};

function generateDeptCode(rawName: string, usedCodes: Set<string>): string {
  const known = KNOWN_DEPT_CODES[rawName.trim().toLowerCase().normalize("NFC")];
  if (known && !usedCodes.has(known)) {
    usedCodes.add(known);
    return known;
  }

  const ascii = normalizeSearchText(rawName)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const base = ascii.slice(0, 28) || "KHOA";
  if (!usedCodes.has(base)) {
    usedCodes.add(base);
    return base;
  }
  let idx = 2;
  while (usedCodes.has(`${base.slice(0, 24)}_${idx}`)) idx++;
  const candidate = `${base.slice(0, 24)}_${idx}`;
  usedCodes.add(candidate);
  return candidate;
}

async function main() {
  const before = {
    semesters: await prisma.semester.count(),
    departments: await prisma.department.count(),
    lecturers: await prisma.lecturer.count(),
    assignmentsTotal: await prisma.teachingAssignment.count(),
    assignmentsLinked: await prisma.teachingAssignment.count({ where: { lecturerId: { not: null } } }),
  };

  // 1. Ensure HK2 & HK1 names are clean and remove test semesters
  const hk2 = await prisma.semester.findFirst({ where: { code: "HK2" } });
  if (!hk2) {
    throw new Error("Không tìm thấy học kỳ HK2 để đồng bộ dữ liệu thật.");
  }

  await prisma.semester.update({
    where: { id: hk2.id },
    data: { name: "Học kỳ 2 — Năm học 2026–2027", isActive: true },
  });

  const hk1 = await prisma.semester.findFirst({ where: { code: "HK1" } });
  if (hk1) {
    await prisma.semester.update({
      where: { id: hk1.id },
      data: { name: "Học kỳ 1 — Năm học 2026–2027" },
    });
  }

  const testSemesters = await prisma.semester.findMany({
    where: { code: { notIn: ["HK1", "HK2"] } },
    select: { id: true, code: true },
  });
  const testSemIds = testSemesters.map((s) => s.id);
  if (testSemIds.length > 0) {
    await prisma.teachingConfirmation.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.scheduleException.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.scheduleCoordinationRequest.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.teachingAssignment.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.importBatch.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.courseSection.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.academicWeek.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.lecturerSemesterProfile.deleteMany({ where: { semesterId: { in: testSemIds } } });
    await prisma.semester.deleteMany({ where: { id: { in: testSemIds } } });
  }

  // 2. Sync all real departments from HK2 teaching_assignments
  const existingDepts = await prisma.department.findMany();
  const usedDeptCodes = new Set(existingDepts.map((d) => d.code));
  const deptIdByRawName = new Map<string, string>();

  const cnttDept = existingDepts.find((d) => d.code === "CNTT");
  if (cnttDept) {
    deptIdByRawName.set("Công nghệ thông tin", cnttDept.id);
    deptIdByRawName.set("Khoa Công nghệ thông tin", cnttDept.id);
  }

  const rawDeptRows = await prisma.$queryRaw<Array<{ dept_raw: string }>>`
    SELECT DISTINCT TRIM(department_code_raw) AS dept_raw
    FROM teaching_assignments
    WHERE semester_id = ${hk2.id}::uuid
      AND department_code_raw IS NOT NULL
      AND TRIM(department_code_raw) <> ''
    ORDER BY dept_raw ASC
  `;

  for (const row of rawDeptRows) {
    const rawName = row.dept_raw.normalize("NFC");
    if (deptIdByRawName.has(rawName)) continue;

    const existingMatch = existingDepts.find(
      (d) =>
        normalizeSearchText(d.name) === normalizeSearchText(rawName) ||
        normalizeSearchText(d.name) === normalizeSearchText(`Khoa ${rawName}`)
    );
    if (existingMatch) {
      deptIdByRawName.set(rawName, existingMatch.id);
      continue;
    }

    const code = generateDeptCode(rawName, usedDeptCodes);
    const created = await prisma.department.upsert({
      where: { code },
      update: { name: rawName },
      create: { code, name: rawName },
    });
    deptIdByRawName.set(rawName, created.id);
  }

  // Update teaching_assignments.departmentId for all HK2 assignments
  let updatedAssignmentDepts = 0;
  for (const [rawName, deptId] of deptIdByRawName.entries()) {
    const res = await prisma.$executeRaw`
      UPDATE teaching_assignments
      SET department_id = ${deptId}::uuid
      WHERE semester_id = ${hk2.id}::uuid
        AND TRIM(department_code_raw) = ${rawName}
        AND (department_id IS DISTINCT FROM ${deptId}::uuid)
    `;
    updatedAssignmentDepts += Number(res);
  }

  // 3. Extract and upsert all real lecturers from HK2 assignments
  const rawLecturerGroups = await prisma.$queryRaw<
    Array<{
      lecturer_code: string;
      lecturer_name: string | null;
      dept_id: string | null;
      cnt: number;
    }>
  >`
    SELECT
      TRIM(lecturer_code_raw) AS lecturer_code,
      MAX(NULLIF(TRIM(lecturer_name_raw), '')) AS lecturer_name,
      department_id::text AS dept_id,
      COUNT(*)::int AS cnt
    FROM teaching_assignments
    WHERE semester_id = ${hk2.id}::uuid
      AND lecturer_code_raw IS NOT NULL
      AND TRIM(lecturer_code_raw) <> ''
    GROUP BY TRIM(lecturer_code_raw), department_id
    ORDER BY lecturer_code ASC, cnt DESC
  `;

  const lecturerAggregate = new Map<
    string,
    { fullName: string; primaryDeptId: string | null; maxCnt: number }
  >();
  for (const row of rawLecturerGroups) {
    const code = row.lecturer_code;
    const candidateName = (row.lecturer_name || code).normalize("NFC");
    const prev = lecturerAggregate.get(code);
    if (!prev) {
      lecturerAggregate.set(code, {
        fullName: candidateName,
        primaryDeptId: row.dept_id,
        maxCnt: row.cnt,
      });
    } else if (row.cnt > prev.maxCnt && row.dept_id) {
      prev.primaryDeptId = row.dept_id;
      prev.maxCnt = row.cnt;
    }
  }

  let upsertedLecturers = 0;
  const lecturerIdByCode = new Map<string, string>();
  for (const [employeeCode, info] of lecturerAggregate.entries()) {
    const searchName = normalizeSearchText(info.fullName);
    const lec = await prisma.lecturer.upsert({
      where: { employeeCode },
      update: {
        fullName: info.fullName,
        searchName,
        departmentId: info.primaryDeptId,
        isSynthetic: false,
        verifiedStatus: "VERIFIED",
      },
      create: {
        employeeCode,
        fullName: info.fullName,
        searchName,
        departmentId: info.primaryDeptId,
        isSynthetic: false,
        verifiedStatus: "VERIFIED",
      },
    });
    lecturerIdByCode.set(employeeCode, lec.id);
    upsertedLecturers++;
  }

  // Link teaching_assignments.lecturerId in HK2
  let linkedAssignments = 0;
  for (const [employeeCode, lecturerId] of lecturerIdByCode.entries()) {
    const res = await prisma.$executeRaw`
      UPDATE teaching_assignments
      SET lecturer_id = ${lecturerId}::uuid
      WHERE semester_id = ${hk2.id}::uuid
        AND TRIM(lecturer_code_raw) = ${employeeCode}
        AND (lecturer_id IS DISTINCT FROM ${lecturerId}::uuid)
    `;
    linkedAssignments += Number(res);
  }

  // 4. Clean up synthetic lecturers and synthetic/test department KT
  const syntheticLecturers = await prisma.lecturer.findMany({
    where: {
      OR: [
        { isSynthetic: true },
        { employeeCode: { startsWith: "SYN-" } },
        { fullName: { contains: "(Synthetic" } },
      ],
    },
    select: { id: true },
  });
  const syntheticIds = syntheticLecturers.map((l) => l.id);
  if (syntheticIds.length > 0) {
    await prisma.user.updateMany({
      where: { lecturerId: { in: syntheticIds } },
      data: { lecturerId: null },
    });
    await prisma.teachingConfirmation.deleteMany({ where: { lecturerId: { in: syntheticIds } } });
    await prisma.teachingAssignment.deleteMany({ where: { lecturerId: { in: syntheticIds } } });
    await prisma.lecturerSemesterProfile.deleteMany({ where: { lecturerId: { in: syntheticIds } } });
    await prisma.lecturer.deleteMany({ where: { id: { in: syntheticIds } } });
  }

  const ktDept = await prisma.department.findFirst({
    where: {
      OR: [{ code: "KT" }, { name: { contains: "Scope Isolation Test" } }],
    },
  });
  if (ktDept) {
    await prisma.userScope.deleteMany({ where: { departmentId: ktDept.id } });
    await prisma.department.delete({ where: { id: ktDept.id } });
  }

  // Also deactivate leftover .test accounts created during S7/RC3 runs (preserve immutable audit_logs FK)
  await prisma.user.updateMany({
    where: {
      username: { endsWith: ".test" },
      isActive: true,
    },
    data: { isActive: false },
  });

  // Clean display names for active demo accounts so UI has zero "(Synthetic)" badges in executive view
  const cleanNames: Record<string, string> = {
    "admin.demo": "Quản trị hệ thống DNU",
    "dean.cntt": "Trưởng khoa CNTT",
    "staff.cntt": "Giáo vụ khoa CNTT",
    "head.cntt": "Trưởng bộ môn CNPM",
    "qa.cntt": "Chuyên viên QA Khoa CNTT",
    "lecturer.demo": "Giảng viên CNTT",
  };
  for (const [username, fullName] of Object.entries(cleanNames)) {
    await prisma.user.updateMany({
      where: { username, isActive: true },
      data: { fullName },
    });
  }

  const after = {
    semesters: await prisma.semester.count(),
    departments: await prisma.department.count(),
    lecturers: await prisma.lecturer.count(),
    assignmentsTotal: await prisma.teachingAssignment.count(),
    assignmentsLinked: await prisma.teachingAssignment.count({ where: { lecturerId: { not: null } } }),
    assignmentsUnassigned: await prisma.teachingAssignment.count({ where: { lecturerId: null } }),
    removedTestSemesters: testSemesters.map((s) => s.code),
    removedSyntheticLecturers: syntheticIds.length,
    updatedAssignmentDepts,
    upsertedLecturers,
    linkedAssignments,
  };

  console.log(JSON.stringify({ before, after }, null, 2));
}

main()
  .catch((err) => {
    console.error("SYNC_FAILED", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
