import fs from "fs";
import path from "path";
import { hashPassword } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}
loadEnvLocal();

async function main() {
  const username = "admin.fic";
  const passwordHash = hashPassword("123456");

  const cnttDept =
    (await prisma.department.findFirst({
      where: {
        OR: [
          { code: "CNTT" },
          { name: { contains: "Công nghệ thông tin", mode: "insensitive" } },
        ],
      },
      select: { id: true, code: true, name: true },
    })) ??
    (await prisma.department.findFirst({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }));

  const user = await prisma.user.upsert({
    where: { username },
    update: {
      passwordHash,
      isActive: true,
      isSynthetic: false,
      fullName: "Quản trị Khoa CNTT (FIC)",
    },
    create: {
      username,
      email: "admin.fic@fitdnu.id.vn",
      fullName: "Quản trị Khoa CNTT (FIC)",
      passwordHash,
      isActive: true,
      isSynthetic: false,
    },
  });

  const targetRoles: Array<{ code: string; scopeType: string; departmentId: string | null }> = [
    { code: "FACULTY_LEAD", scopeType: cnttDept ? "DEPARTMENT" : "ALL", departmentId: cnttDept?.id ?? null },
    { code: "TECH_ADMIN", scopeType: "ALL", departmentId: null },
  ];

  const grantedRoles: string[] = [];
  for (const grant of targetRoles) {
    const role = await prisma.role.findUnique({ where: { code: grant.code } });
    if (!role) continue;

    const existing = await prisma.userScope.findFirst({
      where: {
        userId: user.id,
        roleId: role.id,
        scopeType: grant.scopeType,
        departmentId: grant.departmentId,
        unitId: null,
      },
    });
    if (!existing) {
      await prisma.userScope.create({
        data: {
          userId: user.id,
          roleId: role.id,
          scopeType: grant.scopeType,
          departmentId: grant.departmentId,
          unitId: null,
        },
      });
    }
    grantedRoles.push(`${grant.code}:${grant.scopeType}`);
  }

  console.log(
    JSON.stringify({
      ok: true,
      userId: user.id,
      username: user.username,
      department: cnttDept?.code ?? null,
      grantedRoles,
    })
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
