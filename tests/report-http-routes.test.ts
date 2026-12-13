import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocked = vi.hoisted(() => ({
  auth: null as unknown,
  csrf: true,
  publish: true,
  canRead: true,
  list: vi.fn(),
  get: vi.fn(),
  artifact: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getAuthContext: vi.fn(async () => mocked.auth),
  verifyCsrfOrigin: vi.fn(() => mocked.csrf),
}));
vi.mock("@/lib/essoft-summary", () => ({
  SUMMARY_SCOPE: "CNTT-K15-K20",
  summaryPublishEnabled: vi.fn(() => mocked.publish),
}));
vi.mock("@/lib/essoft", () => ({ canRead: vi.fn(() => mocked.canRead) }));
vi.mock("@/lib/report-archive", () => ({
  listReports: mocked.list,
  getReport: mocked.get,
  getReportArtifact: mocked.artifact,
  generateAcademicReport: mocked.generate,
}));

import { GET as listGET, POST as generatePOST } from "@/app/api/v1/essoft/reports/route";
import { GET as detailGET } from "@/app/api/v1/essoft/reports/[id]/route";
import { GET as artifactGET } from "@/app/api/v1/essoft/reports/[id]/artifact/route";

const reportId = "f9a16a2b-7a5d-42be-9cd6-a51082d1e522";
const authContext = {
  user: { id: "reader-1", isSynthetic: false },
  scopes: [{ roleCode: "ACADEMIC_STAFF", scopeType: "DEPARTMENT", departmentCode: "CNTT" }],
  roles: new Set(["ACADEMIC_STAFF"]),
};
const report = {
  id: reportId, scope: "CNTT-K15-K20", type: "MONTHLY", status: "FINALIZED",
  periodStart: new Date("2026-11-01T00:00:00.000Z"), periodEnd: new Date("2026-11-30T00:00:00.000Z"),
  generatedAt: new Date("2026-12-01T00:00:00.000Z"), revision: 1, checksum: "a".repeat(64),
  metadata: {
    snapshotIds: ["b".repeat(64), "c".repeat(64)],
    snapshotHashes: ["d".repeat(64), "e".repeat(64)],
    classCount: 67, studentCount: 2996,
  },
};
const request = (url: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(`https://fic.example.test${url}`, init);

describe("report archive route guards and responses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.auth = authContext;
    mocked.csrf = true;
    mocked.publish = true;
    mocked.canRead = true;
    mocked.list.mockResolvedValue({ reports: [report], nextCursor: null });
    mocked.get.mockResolvedValue({ ...report, newerFinalizedRevision: null });
    mocked.artifact.mockResolvedValue({
      bytes: Buffer.from("fixture-xlsx"), checksum: report.checksum,
      filename: "unsafe\\path.xlsx", mediaType: "application/octet-stream",
    });
    mocked.generate.mockResolvedValue({ id: reportId, status: "FINALIZED", revision: 1 });
    process.env.ESSOFT_ACADEMIC_READER_ID = "reader-1";
  });

  it("does not query report catalog without the authenticated approved reader", async () => {
    mocked.auth = null;
    const response = await listGET(request("/api/v1/essoft/reports"));
    expect(response.status).toBe(401);
    expect(mocked.list).not.toHaveBeenCalled();

    mocked.auth = authContext;
    mocked.canRead = false;
    const denied = await listGET(request("/api/v1/essoft/reports"));
    expect(denied.status).toBe(403);
    expect(mocked.list).not.toHaveBeenCalled();
  });

  it("returns pinned report counts/provenance and pagination without artifact bytes", async () => {
    const listing = await listGET(request("/api/v1/essoft/reports?type=MONTHLY&year=2026"));
    expect(listing.status).toBe(200);
    const listingBody = await listing.json();
    expect(listingBody.nextCursor).toBeNull();
    expect(listingBody.reports[0]).toMatchObject({ id: reportId, status: "FINALIZED", type: "MONTHLY" });
    expect(listingBody.reports[0].periodStart).toBe("2026-11-01T00:00:00.000Z");
    expect(mocked.list).toHaveBeenCalledWith({ type: "MONTHLY", year: "2026", limit: 20, cursor: undefined, scope: "CNTT-K15-K20" });

    const newerFinalizedRevision = { id: "34bb338e-4812-41c3-9584-2e2069fc0281", revision: 2 };
    mocked.get.mockResolvedValue({ ...report, newerFinalizedRevision });
    const listCallsBeforeDetail = mocked.list.mock.calls.length;
    const detail = await detailGET(request(`/api/v1/essoft/reports/${reportId}`), { params: Promise.resolve({ id: reportId }) });
    expect(detail.status).toBe(200);
    const body = await detail.json();
    expect(body.report.newerFinalizedRevision).toEqual(newerFinalizedRevision);
    expect(body.report.metadata.snapshotIds).toEqual(["b".repeat(64), "c".repeat(64)]);
    expect(body.report.metadata.classCount).toBe(67);
    expect(mocked.artifact).not.toHaveBeenCalled();
    expect(mocked.list).toHaveBeenCalledTimes(listCallsBeforeDetail);
    expect(detail.headers.get("cache-control")).toBe("private, no-store");
  });

  it("hides wrong-scope UUIDs and never reads their artifact", async () => {
    mocked.auth = null;
    const unauthenticated = await artifactGET(request(`/api/v1/essoft/reports/${reportId}/artifact`), { params: Promise.resolve({ id: reportId }) });
    expect(unauthenticated.status).toBe(401);
    expect(mocked.get).not.toHaveBeenCalled();
    expect(mocked.artifact).not.toHaveBeenCalled();

    mocked.auth = authContext;
    mocked.get.mockResolvedValue({ ...report, scope: "OTHER" });
    const response = await artifactGET(request(`/api/v1/essoft/reports/${reportId}/artifact`), { params: Promise.resolve({ id: reportId }) });
    expect(response.status).toBe(404);
    expect(mocked.artifact).not.toHaveBeenCalled();
  });

  it("downloads only checked finalized bytes with a generated safe filename", async () => {
    const response = await artifactGET(request(`/api/v1/essoft/reports/${reportId}/artifact`), { params: Promise.resolve({ id: reportId }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(`attachment; filename="DNU-FIC-Report-${reportId}.xlsx"`);
    expect(response.headers.get("x-report-sha256")).toBe(report.checksum);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("fixture-xlsx");
  });

  it("rejects cookie-authenticated generation with invalid CSRF before service access", async () => {
    mocked.csrf = false;
    const response = await generatePOST(request("/api/v1/essoft/reports", {
      method: "POST", headers: { "content-type": "application/json", "x-academic-report": "1" },
      body: JSON.stringify({ type: "CUSTOM", periodStart: "2026-11-01", periodEnd: "2026-11-30" }),
    }));
    expect(response.status).toBe(403);
    expect(mocked.generate).not.toHaveBeenCalled();
  });

  it("accepts generation intent but never accepts client snapshot IDs or scope", async () => {
    const bad = await generatePOST(request("/api/v1/essoft/reports", {
      method: "POST", headers: { "content-type": "application/json", "x-academic-report": "1" },
      body: JSON.stringify({ type: "CUSTOM", periodStart: "2026-11-01", periodEnd: "2026-11-30", snapshotIds: ["a".repeat(64)], scope: "OTHER" }),
    }));
    expect(bad.status).toBe(400);
    expect(mocked.generate).not.toHaveBeenCalled();

    const good = await generatePOST(request("/api/v1/essoft/reports", {
      method: "POST", headers: { "content-type": "application/json", "x-academic-report": "1" },
      body: JSON.stringify({ type: "CUSTOM", periodStart: "2026-11-01", periodEnd: "2026-11-30", cohort: 18 }),
    }));
    expect(good.status).toBe(200);
    expect(mocked.generate).toHaveBeenCalledWith({ type: "CUSTOM", periodStart: "2026-11-01", periodEnd: "2026-11-30", cohort: 18 });
  });

  it("surfaces a superseded report identity as a conflict, not a server error", async () => {
    mocked.generate.mockRejectedValueOnce(new Error("report_input_superseded"));
    const response = await generatePOST(request("/api/v1/essoft/reports", {
      method: "POST", headers: { "content-type": "application/json", "x-academic-report": "1" },
      body: JSON.stringify({ type: "CUSTOM", periodStart: "2026-11-01", periodEnd: "2026-11-30" }),
    }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "REPORT_INPUT_SUPERSEDED" });
  });
});
