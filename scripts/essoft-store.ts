import { PrismaClient } from "@prisma/client";
import type { sync } from "../src/lib/essoft";

export const storeRoster: Parameters<typeof sync>[1] = async snapshot => {
  const db = new PrismaClient({log: []});
  try {
    const changed = await db.$executeRaw`
      INSERT INTO essoft_rosters (scope, "sourceAt", "syncedAt", students)
      VALUES (${snapshot.scope}, ${snapshot.sourceAt}, NOW(), ${JSON.stringify(snapshot.students)}::jsonb)
      ON CONFLICT (scope) DO UPDATE SET "sourceAt" = excluded."sourceAt",
        "syncedAt" = NOW(), students = excluded.students
      WHERE essoft_rosters."sourceAt" <= excluded."sourceAt"`;
    if (!changed) throw Error("Stale source");
  } finally {
    await db.$disconnect();
  }
};
