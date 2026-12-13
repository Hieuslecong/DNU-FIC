import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SUMMARY_APPROVAL } from "@/lib/essoft-summary";

const runDue = vi.hoisted(() => vi.fn());
vi.mock("@/lib/report-scheduler", () => ({ runDueAcademicReports: runDue }));

import { POST } from "@/app/api/v1/essoft/sync/route";

const token = "x".repeat(48);
const request = (body: unknown) => new NextRequest("http://localhost/api/v1/essoft/sync?mode=reports", {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify(body),
});

afterEach(() => {
  vi.unstubAllEnvs();
  runDue.mockReset();
});

it("requires the existing ingest and web-report approvals before report catch-up", async () => {
  vi.stubEnv("DNU_FIC_SYNC_TOKEN", token);
  vi.stubEnv("ESSOFT_SUMMARY_INGEST_APPROVED", SUMMARY_APPROVAL);
  vi.stubEnv("ESSOFT_SUMMARY_WEB_APPROVED", "");
  expect((await POST(request({}))).status).toBe(403);
  expect(runDue).not.toHaveBeenCalled();
});

it("accepts no client scope or snapshot data and returns only aggregate counts", async () => {
  vi.stubEnv("DNU_FIC_SYNC_TOKEN", token);
  vi.stubEnv("ESSOFT_SUMMARY_INGEST_APPROVED", SUMMARY_APPROVAL);
  vi.stubEnv("ESSOFT_SUMMARY_WEB_APPROVED", SUMMARY_APPROVAL);
  runDue.mockResolvedValue({ checked: 2, finalized: 1, draft: 0, incomplete: 1, failed: 0 });
  expect((await POST(request({ scope: "caller-scope" }))).status).toBe(422);
  expect(runDue).not.toHaveBeenCalled();
  const response = await POST(request({}));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    mode: "reports", scheduled: true,
    counts: { checked: 2, finalized: 1, draft: 0, incomplete: 1, failed: 0 },
  });
  expect(runDue).toHaveBeenCalledOnce();
});
