import { prisma } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/auth";

async function main() {
  const cntt = await prisma.department.findFirst({
    where: { code: "CNTT" },
  });
  if (!cntt) {
    throw new Error("Không tìm thấy khoa CNTT (code = 'CNTT') trong cơ sở dữ liệu.");
  }

  const before = {
    departments: await prisma.department.count(),
    lecturers: await prisma.lecturer.count(),
    assignmentsTotal: await prisma.teachingAssignment.count(),
    activeUsers: await prisma.user.count({ where: { isActive: true } }),
  };

  // 1. Delete non-CNTT teaching assignments and dependent records
  const nonCnttAssignments = await prisma.teachingAssignment.findMany({
    where: {
      OR: [{ departmentId: { not: cntt.id } }, { departmentId: null }],
    },
    select: { id: true },
  });
  const nonCnttAssignmentIds = nonCnttAssignments.map((a) => a.id);

  if (nonCnttAssignmentIds.length > 0) {
    await prisma.teachingConfirmation.deleteMany({
      where: { assignmentId: { in: nonCnttAssignmentIds } },
    });
    await prisma.scheduleException.deleteMany({
      where: { assignmentId: { in: nonCnttAssignmentIds } },
    });
    await prisma.scheduleCoordinationRequest.deleteMany({
      where: { assignmentId: { in: nonCnttAssignmentIds } },
    });
    await prisma.teachingAssignment.deleteMany({
      where: { id: { in: nonCnttAssignmentIds } },
    });
  }

  // 2. Delete non-CNTT lecturers and dependent records
  const nonCnttLecturers = await prisma.lecturer.findMany({
    where: {
      OR: [{ departmentId: { not: cntt.id } }, { departmentId: null }],
    },
    select: { id: true },
  });
  const nonCnttLecturerIds = nonCnttLecturers.map((l) => l.id);

  if (nonCnttLecturerIds.length > 0) {
    await prisma.user.updateMany({
      where: { lecturerId: { in: nonCnttLecturerIds } },
      data: { lecturerId: null },
    });
    await prisma.teachingConfirmation.deleteMany({
      where: { lecturerId: { in: nonCnttLecturerIds } },
    });
    await prisma.lecturerSemesterProfile.deleteMany({
      where: { lecturerId: { in: nonCnttLecturerIds } },
    });
    await prisma.lecturer.deleteMany({
      where: { id: { in: nonCnttLecturerIds } },
    });
  }

  // 3. Delete non-CNTT departments (clear userScopes & academicUnits first; leave audit_logs intact)
  const nonCnttDepts = await prisma.department.findMany({
    where: { id: { not: cntt.id } },
    select: { id: true },
  });
  const nonCnttDeptIds = nonCnttDepts.map((d) => d.id);

  if (nonCnttDeptIds.length > 0) {
    await prisma.userScope.deleteMany({
      where: { departmentId: { in: nonCnttDeptIds } },
    });
    await prisma.academicUnit.deleteMany({
      where: { departmentId: { in: nonCnttDeptIds } },
    });
    await prisma.department.deleteMany({
      where: { id: { in: nonCnttDeptIds } },
    });
  }

  // 4. Update passwordHash to hashPassword("123456") for all active users
  const activeUsers = await prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, username: true },
    orderBy: { username: "asc" },
  });

  for (const u of activeUsers) {
    await prisma.user.update({
      where: { id: u.id },
      data: { passwordHash: hashPassword("123456") },
    });
  }

  const after = {
    departments: await prisma.department.count(),
    lecturers: await prisma.lecturer.count(),
    assignmentsTotal: await prisma.teachingAssignment.count(),
    assignmentsLinked: await prisma.teachingAssignment.count({
      where: { lecturerId: { not: null } },
    }),
    deletedAssignments: nonCnttAssignmentIds.length,
    deletedLecturers: nonCnttLecturerIds.length,
    deletedDepartments: nonCnttDeptIds.length,
    updatedUsers: activeUsers.map((u) => u.username),
  };

  console.log(JSON.stringify({ before, after }, null, 2));
}

main()
  .catch((err) => {
    console.error("FILTER_AND_PASSWORD_FAILED", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
