import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword, RoleCode, ScopeType } from "../src/lib/auth";
import { normalizeSearchText } from "../src/lib/vietnamese";

export const DEMO_PASSWORD = "DemoUser@2026!";

export async function seedSyntheticData(prisma: PrismaClient) {
  if (
    process.env.ENVIRONMENT === "production" &&
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_PRODUCTION_SYNTHETIC_SEED !== "true" &&
    !process.env.VITEST
  ) {
    throw new Error(
      "SECURITY_BLOCK: Refusing to seed synthetic/demo accounts in ENVIRONMENT=production."
    );
  }
  const rolesSpec = [
    { code: RoleCode.TECH_ADMIN, name: "Quản trị kỹ thuật" },
    { code: RoleCode.FACULTY_LEAD, name: "Ban lãnh đạo khoa" },
    { code: RoleCode.DEPT_HEAD, name: "Trưởng bộ môn" },
    { code: RoleCode.ACADEMIC_STAFF, name: "Cán bộ đào tạo" },
    { code: RoleCode.LECTURER, name: "Giảng viên" },
    { code: RoleCode.QA_OFFICER, name: "QA khảo sát" },
    { code: RoleCode.AUDITOR, name: "Kiểm toán viên" },
  ];

  const roles: Record<string, string> = {};
  for (const r of rolesSpec) {
    const rec = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name },
      create: r,
    });
    roles[r.code] = rec.id;
  }

  const deptCNTT = await prisma.department.upsert({
    where: { code: "CNTT" },
    update: {},
    create: { code: "CNTT", name: "Khoa Công nghệ thông tin" },
  });
  const deptKT = await prisma.department.upsert({
    where: { code: "KT" },
    update: {},
    create: { code: "KT", name: "Khoa Kinh tế (Scope Isolation Test)" },
  });

  const unitCNPM = await prisma.academicUnit.upsert({
    where: { departmentId_code: { departmentId: deptCNTT.id, code: "BM_CNPM" } },
    update: {},
    create: { departmentId: deptCNTT.id, code: "BM_CNPM", name: "Bộ môn Công nghệ phần mềm" },
  });
  const unitHTTT = await prisma.academicUnit.upsert({
    where: { departmentId_code: { departmentId: deptCNTT.id, code: "BM_HTTT" } },
    update: {},
    create: { departmentId: deptCNTT.id, code: "BM_HTTT", name: "Bộ môn Hệ thống thông tin" },
  });
  const unitAI = await prisma.academicUnit.upsert({
    where: { departmentId_code: { departmentId: deptCNTT.id, code: "BM_AI" } },
    update: {},
    create: { departmentId: deptCNTT.id, code: "BM_AI", name: "Bộ môn Trí tuệ nhân tạo" },
  });

  const catSpec = [
    { code: "VERIFIED_M1", label: "M1 (Cơ hữu 100% đã xác minh)", fteRequired: "1.00" },
    { code: "OTHER_CORE", label: "Cơ hữu khác (OTHER_CORE)", fteRequired: null },
    { code: "OTHER_PERMANENT", label: "Cơ hữu khác", fteRequired: null },
    { code: "VISITING", label: "Thỉnh giảng", fteRequired: null },
    { code: "UNKNOWN", label: "Chưa xác minh", fteRequired: null },
  ];
  const cats: Record<string, string> = {};
  for (const c of catSpec) {
    const rec = await prisma.employmentCategory.upsert({
      where: { code: c.code },
      update: {},
      create: c,
    });
    cats[c.code] = rec.id;
  }

  const year = await prisma.academicYear.upsert({
    where: { code: "2026-2027" },
    update: {},
    create: {
      code: "2026-2027",
      startDate: new Date("2026-09-01T00:00:00Z"),
      endDate: new Date("2027-06-30T00:00:00Z"),
    },
  });

  const sem2 = await prisma.semester.upsert({
    where: { academicYearId_code: { academicYearId: year.id, code: "HK2" } },
    update: {},
    create: {
      academicYearId: year.id,
      code: "HK2",
      name: "Học kỳ 2 (2026-2027) — Provisional Synthetic",
      startDate: new Date("2026-11-30T00:00:00Z"),
      endDate: new Date("2027-03-28T00:00:00Z"),
      status: "PROVISIONAL",
      isActive: true,
    },
  });

  const existingWeeks = await prisma.academicWeek.count({ where: { semesterId: sem2.id } });
  if (existingWeeks === 0) {
    const baseMs = new Date("2026-11-30T00:00:00Z").getTime();
    const dayMs = 86_400_000;
    for (let i = 0; i < 12; i++) {
      const weekNo = 18 + i;
      const start = new Date(baseMs + i * 7 * dayMs);
      const end = new Date(baseMs + (i * 7 + 6) * dayMs);
      await prisma.academicWeek.create({
        data: {
          semesterId: sem2.id,
          weekNo,
          startDate: start,
          endDate: end,
          label: `Tuần ${weekNo}`,
        },
      });
    }
  }

  await prisma.semester.upsert({
    where: { academicYearId_code: { academicYearId: year.id, code: "HK1" } },
    update: {},
    create: {
      academicYearId: year.id,
      code: "HK1",
      name: "Học kỳ 1 (2026-2027) — Historical Synthetic",
      startDate: new Date("2026-09-01T00:00:00Z"),
      endDate: new Date("2026-11-29T00:00:00Z"),
      status: "ARCHIVED",
      isActive: false,
    },
  });

  const lecturersSpec = [
    {
      employeeCode: "SYN-CNTT-001",
      fullName: "Nguyễn Minh Quân (Synthetic)",
      degree: "Tiến sĩ",
      specialization: "Công nghệ phần mềm",
      departmentId: deptCNTT.id,
      unitId: unitCNPM.id,
      verifiedStatus: "VERIFIED",
      rawEmp: "Cơ hữu",
      m1Status: "UNKNOWN",
    },
    {
      employeeCode: "SYN-CNTT-002",
      fullName: "Trần Thị Lan Anh (Synthetic)",
      degree: "Thạc sĩ",
      specialization: "Hệ thống thông tin",
      departmentId: deptCNTT.id,
      unitId: unitHTTT.id,
      verifiedStatus: "VERIFIED",
      rawEmp: "Cơ hữu",
      m1Status: "VERIFIED_M1",
    },
    {
      employeeCode: "SYN-CNTT-003",
      fullName: "Nguyễn Minh Quân (Synthetic)",
      degree: "Thạc sĩ",
      specialization: "An toàn thông tin",
      departmentId: deptCNTT.id,
      unitId: unitHTTT.id,
      verifiedStatus: "VERIFIED",
      rawEmp: "Cơ hữu",
      m1Status: "OTHER_PERMANENT",
    },
    {
      employeeCode: null,
      fullName: "Phạm Hoàng Nam (Synthetic - Chưa có mã)",
      degree: "Thạc sĩ",
      specialization: "Trí tuệ nhân tạo",
      departmentId: deptCNTT.id,
      unitId: unitAI.id,
      verifiedStatus: "UNVERIFIED",
      rawEmp: null,
      m1Status: "UNKNOWN",
    },
    {
      employeeCode: "SYN-CNTT-004",
      fullName: "Lê Thu Hà (Synthetic)",
      degree: "Thạc sĩ",
      specialization: "Khoa học dữ liệu",
      departmentId: deptCNTT.id,
      unitId: unitAI.id,
      verifiedStatus: "VERIFIED",
      rawEmp: "Thỉnh giảng",
      m1Status: "VISITING",
    },
    {
      employeeCode: "SYN-KT-001",
      fullName: "Vũ Quốc Bảo (Synthetic - Khoa KT)",
      degree: "Tiến sĩ",
      specialization: "Kinh tế số",
      departmentId: deptKT.id,
      unitId: null,
      verifiedStatus: "VERIFIED",
      rawEmp: "Cơ hữu",
      m1Status: "VERIFIED_M1",
    },
  ];

  const createdLecturers: string[] = [];
  for (const item of lecturersSpec) {
    let lec = item.employeeCode
      ? await prisma.lecturer.findUnique({ where: { employeeCode: item.employeeCode } })
      : await prisma.lecturer.findFirst({
          where: { fullName: item.fullName, employeeCode: null },
        });
    if (!lec) {
      lec = await prisma.lecturer.create({
        data: {
          employeeCode: item.employeeCode,
          fullName: item.fullName,
          searchName: normalizeSearchText(item.fullName),
          degree: item.degree,
          specialization: item.specialization,
          departmentId: item.departmentId,
          unitId: item.unitId,
          verifiedStatus: item.verifiedStatus,
          isSynthetic: true,
        },
      });
      await prisma.lecturerSemesterProfile.create({
        data: {
          lecturerId: lec.id,
          semesterId: sem2.id,
          categoryId: cats[item.m1Status],
          sourceEmploymentRaw: item.rawEmp,
          m1Status: item.m1Status,
          fte: item.m1Status === "VERIFIED_M1" ? "1.00" : null,
          effectiveFrom: sem2.startDate,
          effectiveTo: sem2.endDate,
          source: "SYNTHETIC_SEED",
        },
      });
    }
    createdLecturers.push(lec.id);
  }

  const pwHash = hashPassword(DEMO_PASSWORD);
  const usersSpec = [
    {
      username: "admin.demo",
      email: "admin.demo@synthetic.dnu.local",
      fullName: "Quản trị kỹ thuật (Synthetic)",
      roleCode: RoleCode.TECH_ADMIN,
      scopeType: ScopeType.ALL,
      departmentId: null,
      lecturerId: null,
    },
    {
      username: "dean.cntt",
      email: "dean.cntt@synthetic.dnu.local",
      fullName: "Trưởng khoa CNTT (Synthetic)",
      roleCode: RoleCode.FACULTY_LEAD,
      scopeType: ScopeType.DEPARTMENT,
      departmentId: deptCNTT.id,
      lecturerId: null,
    },
    {
      username: "staff.cntt",
      email: "staff.cntt@synthetic.dnu.local",
      fullName: "Giáo vụ khoa CNTT (Synthetic)",
      roleCode: RoleCode.ACADEMIC_STAFF,
      scopeType: ScopeType.DEPARTMENT,
      departmentId: deptCNTT.id,
      lecturerId: null,
    },
    {
      username: "head.cntt",
      email: "head.cntt@synthetic.dnu.local",
      fullName: "Trưởng bộ môn CNPM (Synthetic)",
      roleCode: RoleCode.DEPT_HEAD,
      scopeType: ScopeType.DEPARTMENT,
      departmentId: deptCNTT.id,
      lecturerId: null,
    },
    {
      username: "qa.cntt",
      email: "qa.cntt@synthetic.dnu.local",
      fullName: "Chuyên viên QA Khoa CNTT (Synthetic)",
      roleCode: RoleCode.QA_OFFICER,
      scopeType: ScopeType.DEPARTMENT,
      departmentId: deptCNTT.id,
      lecturerId: null,
    },
    {
      username: "lecturer.demo",
      email: "lecturer.demo@synthetic.dnu.local",
      fullName: "Nguyễn Minh Quân (Synthetic)",
      roleCode: RoleCode.LECTURER,
      scopeType: ScopeType.SELF,
      departmentId: null,
      lecturerId: createdLecturers[0],
    },
  ];

  for (const u of usersSpec) {
    const existingUser = await prisma.user.findUnique({ where: { username: u.username } });
    if (!existingUser) {
      const user = await prisma.user.create({
        data: {
          id: crypto.randomUUID(),
          username: u.username,
          email: u.email,
          fullName: u.fullName,
          passwordHash: pwHash,
          isActive: true,
          isSynthetic: true,
          lecturerId: u.lecturerId,
        },
      });
      await prisma.userScope.create({
        data: {
          userId: user.id,
          roleId: roles[u.roleCode],
          scopeType: u.scopeType,
          departmentId: u.departmentId,
        },
      });
    }
  }

  return { semesterId: sem2.id, cnttDeptId: deptCNTT.id };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedSyntheticData(prisma)
    .then((res) => {
      console.log("Synthetic seed completed:", res);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
