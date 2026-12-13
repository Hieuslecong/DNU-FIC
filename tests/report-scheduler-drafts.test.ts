import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  listObservations: vi.fn(),
  listReports: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.queryRaw } }));
vi.mock("@/lib/essoft-history", () => ({ listObservations: mocks.listObservations }));
vi.mock("@/lib/report-archive", () => ({
  generateAcademicReport: mocks.generate,
  listReports: mocks.listReports,
  REPORT_SCOPE_VERSION: "CNTT-K15-K20-v1",
  REPORT_TEMPLATE_VERSION: "2.1.1",
}));

import { runDueAcademicReports } from "@/lib/report-scheduler";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("enqueues a closed zero-snapshot DRAFT once, transitions via the generator, and does not duplicate it", async () => {
  vi.stubEnv("ESSOFT_ACADEMIC_CALENDAR", "");
  const draft = {
    reportType: "WEEKLY",
    periodStart: new Date("2026-06-01T00:00:00Z"),
    periodEnd: new Date("2026-06-07T00:00:00Z"),
    cohort: null,
    metadata: { snapshotIds: [], periodState: "OPEN" },
  };
  mocks.queryRaw.mockResolvedValueOnce([draft]).mockResolvedValueOnce([]);
  mocks.listObservations.mockResolvedValue([]);
  mocks.listReports.mockResolvedValue({ reports: [], nextCursor: null });
  mocks.generate.mockResolvedValue({ status: "INCOMPLETE" });

  const now = new Date("2026-06-20T12:00:00Z");
  expect(await runDueAcademicReports(now)).toMatchObject({ checked: 1, incomplete: 1, failed: 0 });
  expect(mocks.generate).toHaveBeenCalledOnce();
  expect(mocks.generate).toHaveBeenCalledWith({
    type: "WEEKLY", periodStart: "2026-06-01", periodEnd: "2026-06-07",
  });

  expect(await runDueAcademicReports(now)).toMatchObject({ checked: 0, incomplete: 0, failed: 0 });
  expect(mocks.generate).toHaveBeenCalledOnce();
});

it("surfaces an archive supersession collision as a conflict, not successful finalization", async () => {
  vi.stubEnv("ESSOFT_ACADEMIC_CALENDAR", "");
  mocks.queryRaw.mockResolvedValue([]);
  mocks.listObservations.mockResolvedValue([
    { id: "a", at: "2026-06-02T09:00:00+07:00", contentHash: "a", version: "2.1", schema: "2.1" },
    { id: "b", at: "2026-06-05T09:00:00+07:00", contentHash: "b", version: "2.1", schema: "2.1" },
  ]);
  mocks.listReports.mockResolvedValue({ reports: [], nextCursor: null });
  mocks.generate.mockRejectedValue(new Error("report_input_superseded"));

  const counts = await runDueAcademicReports(new Date("2026-06-20T12:00:00Z"));
  expect(counts.conflict).toBeGreaterThan(0);
  expect(counts.failed).toBe(0);
  expect(counts.finalized).toBe(0);
});
