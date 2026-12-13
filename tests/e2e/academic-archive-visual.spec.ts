import { expect, test, type Page, type Route } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3109";
const OUT = path.resolve("artifacts/v211");
// This spec needs a non-authenticated temporary route that is created only in
// an isolated /tmp copy. Keep the repository's ordinary Playwright suite safe.
test.skip(!process.env.RUN_ARCHIVE_VISUAL_FIXTURE, "Requires the isolated temporary archive fixture server.");
const idA = "a".repeat(64);
const idB = "b".repeat(64);
const newerId = "22222222-2222-4222-8222-222222222222";
const olderId = "11111111-1111-4111-8111-111111111111";
const input = (id: string, ids = [idA, idB], status: "FINALIZED" | "SUPERSEDED" | "DRAFT" | "INCOMPLETE" = "FINALIZED", revision = 1, supersedesReportId: string | null = null) => ({
  id,
  generatedAt: "2026-12-12T09:00:00.000Z",
  type: "MONTHLY" as const,
  periodStart: "2026-11-01",
  periodEnd: "2026-11-30",
  status,
  revision,
  supersedesReportId,
  scope: "CNTT-K15-K20",
  scopeVersion: "scope-1",
  cohort: null,
  checksum: status === "DRAFT" || status === "INCOMPLETE" ? null : "c".repeat(64),
  sizeBytes: 38_000,
  snapshotIds: ids,
  metadata: {
    reportName: `Báo cáo tháng 11 · R${revision}`,
    cohort: null,
    classCount: 67,
    studentCount: 2996,
    activeCount: 1994,
    metricCalculationVersion: "metric-2.1",
    templateVersion: "report-xlsx-1",
    snapshotIds: ids,
    snapshotContentHashes: ["d".repeat(64), "e".repeat(64)],
    dataQualityNotes: [],
    periods: [{ obs: { at: "2026-11-01T02:00:00+07:00" } }, { obs: { at: "2026-11-30T02:00:00+07:00" } }],
  },
});
const oldRow = input(olderId, [idA, idB], "SUPERSEDED", 1);
const newRow = input(newerId, [idA, idB], "FINALIZED", 2, olderId);
const draftRow = input("33333333-3333-4333-8333-333333333333", [idB], "DRAFT", 1);
const fixtures = [newRow, oldRow, draftRow];

type Report = Omit<ReturnType<typeof input>, "type" | "metadata"> & {
  type: "WEEKLY" | "MONTHLY" | "SEMESTER" | "ACADEMIC_YEAR" | "CUSTOM";
  metadata: Record<string, unknown>;
};

async function mockArchive(page: Page, mode: string, delay = 0) {
  await page.route("**/api/v1/essoft/reports**", async (route: Route) => {
    const url = new URL(route.request().url());
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (mode === "error") {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "UNAVAILABLE" }) });
      return;
    }
    if (url.pathname.match(/\/reports\/[^/]+\/artifact$/)) {
      await route.fulfill({ status: 404, body: "fixture only" });
      return;
    }
    if (url.pathname.endsWith("/reports")) {
      const reports = mode === "empty" ? [] : fixtures;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reports, nextCursor: null }) });
      return;
    }
    const id = url.pathname.split("/").pop();
    const report = fixtures.find((row) => row.id === id);
    const newerFinalizedRevision = id === olderId ? { id: newerId, revision: 2 } : null;
    await route.fulfill({
      status: report ? 200 : 404,
      contentType: "application/json",
      body: JSON.stringify({ report: report ? { ...report, newerFinalizedRevision } as Report : null }),
    });
  });
}

const viewports = [
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1280x800", width: 1280, height: 800 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "390x844", width: 390, height: 844 },
] as const;

for (const viewport of viewports) {
  test(`archive fixture renders at ${viewport.name}, table stays within page and remains keyboard operable`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockArchive(page, "full");
    await page.goto(`${BASE_URL}/report-archive-qa`);
    await expect(page.getByRole("heading", { name: "Kho báo cáo", exact: true })).toBeVisible();
    await expect(page.getByText("Đã chốt", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Đã có bản mới", { exact: true }).first()).toBeVisible();
    const sizes = await page.evaluate(() => ({
      viewport: window.innerWidth,
      page: document.documentElement.scrollWidth,
      list: document.querySelector<HTMLElement>(".at-archive-table-scroll")?.scrollWidth ?? 0,
      listClient: document.querySelector<HTMLElement>(".at-archive-table-scroll")?.clientWidth ?? 0,
    }));
    expect(sizes.page).toBeLessThanOrEqual(sizes.viewport);
    expect(sizes.listClient).toBeGreaterThan(0);
    if (viewport.width <= 768) expect(sizes.list).toBeGreaterThanOrEqual(sizes.listClient);
    const report = page.getByRole("button", { name: /Báo cáo tháng 11 · R1/ }).first();
    await report.focus();
    await expect(report).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("2 mốc đã ghim")).toBeVisible();
    await expect(page.getByText(/Có bản hiệu chỉnh R2/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Chi tiết báo cáo" })).toBeHidden();
    await mkdir(OUT, { recursive: true });
    await page.screenshot({ path: path.join(OUT, `${viewport.name}-archive.png`), fullPage: true, animations: "disabled" });
  });
}

test("client-only archive filters retain every loaded page and the URL cursor", async ({ page }) => {
  const firstPageId = "44444444-4444-4444-8444-444444444444";
  const secondPageId = "55555555-5555-4555-8555-555555555555";
  const firstPage: Report = {
    ...input(firstPageId),
    type: "ACADEMIC_YEAR",
    periodStart: "2023-09-01",
    periodEnd: "2024-08-31",
    metadata: { ...input(firstPageId).metadata, reportName: "Năm học 2023-2024", calendar: { year: "2023-2024" } },
  };
  const secondPage: Report = {
    ...input(secondPageId),
    type: "ACADEMIC_YEAR",
    periodStart: "2024-09-01",
    periodEnd: "2025-08-31",
    metadata: { ...input(secondPageId).metadata, reportName: "Năm học 2024-2025", calendar: { year: "2024-2025" } },
  };
  let listRequests = 0;
  await page.route("**/api/v1/essoft/reports**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/reports")) {
      listRequests++;
      const second = url.searchParams.get("cursor") === firstPageId;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ reports: second ? [secondPage] : [firstPage], nextCursor: second ? null : firstPageId }),
      });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });

  await page.goto(`${BASE_URL}/report-archive-qa`);
  await expect(page.getByRole("button", { name: "Năm học 2023-2024", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tải thêm báo cáo" }).click();
  await expect(page.getByRole("button", { name: "Năm học 2024-2025", exact: true })).toBeVisible();
  await expect.poll(() => listRequests).toBe(2);

  const cursorBeforeFilters = new URL(page.url()).searchParams.get("archiveCursor");
  expect(cursorBeforeFilters).toBe(firstPageId);
  const academicYear = page.getByLabel("Năm học trong báo cáo đã tải");
  await academicYear.selectOption("2024-2025");
  await expect(page.getByRole("button", { name: "Năm học 2024-2025", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Năm học 2023-2024", exact: true })).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("archiveAcademicYear")).toBe("2024-2025");
  await expect.poll(() => new URL(page.url()).searchParams.get("archiveCursor")).toBe(cursorBeforeFilters);

  await academicYear.selectOption("");
  await expect(page.getByRole("button", { name: "Năm học 2023-2024", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Năm học 2024-2025", exact: true })).toBeVisible();
  const search = page.getByRole("searchbox");
  await search.fill("2024-2025");
  await expect(page.getByRole("button", { name: "Năm học 2024-2025", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Năm học 2023-2024", exact: true })).toHaveCount(0);
  await search.fill("");
  await page.getByRole("button", { name: "Sắp xếp theo tên báo cáo" }).click();
  await expect(page.getByRole("button", { name: "Năm học 2023-2024", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Năm học 2024-2025", exact: true })).toBeVisible();
  expect(listRequests).toBe(2);
});

test("archive shows professional empty, error, loading and stays read-only fixture", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockArchive(page, "empty");
  await page.goto(`${BASE_URL}/report-archive-qa?qa=empty`);
  await expect(page.getByText("Chưa có báo cáo trong nhóm này")).toBeVisible();
  await mkdir(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, "390-empty.png"), fullPage: true });

  await page.unrouteAll();
  await mockArchive(page, "error");
  await page.goto(`${BASE_URL}/report-archive-qa?qa=error`);
  await expect(page.locator(".at-archive-state[role=alert]")).toContainText("Không tải được kho báo cáo");
  await page.screenshot({ path: path.join(OUT, "390-error.png"), fullPage: true });

  await page.unrouteAll();
  await mockArchive(page, "full", 900);
  await page.goto(`${BASE_URL}/report-archive-qa?qa=loading`);
  await expect(page.getByRole("status", { name: "Đang tải kho báo cáo" })).toBeVisible();
  await page.screenshot({ path: path.join(OUT, "390-loading.png"), fullPage: true });
  await expect(page.getByText("Đang tải danh mục…")).toBeVisible();
  await expect(page.getByText("Báo cáo tháng 11 · R2")).toBeVisible();
});
