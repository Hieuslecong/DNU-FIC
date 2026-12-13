import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth";
import {
  ACADEMIC_REPORT_SCOPE,
  archiveAccess,
  parseArchiveQuery,
  reportFilename,
  reportWriteRequestAllowed,
  validReportPeriod,
} from "@/lib/report-http";

const auth = (overrides: Partial<AuthContext> = {}): AuthContext => ({
  user: {
    id: "reader-1", username: "reader", email: "reader@example.test", fullName: "Reader",
    isSynthetic: false, lecturerId: null,
  },
  sessionId: "session", jti: "jti", authMethod: "cookie",
  roles: new Set(["ACADEMIC_STAFF"]),
  scopes: [{
    roleCode: "ACADEMIC_STAFF", roleName: "Academic staff", scopeType: "DEPARTMENT",
    departmentId: "department", departmentCode: "CNTT", unitId: null,
  }],
  hasAnyRole: (roles) => roles.includes("ACADEMIC_STAFF"),
  authorizedDepartmentIds: () => ["department"],
  ...overrides,
});

describe("report archive HTTP boundaries", () => {
  it("requires a real session, enabled read approval, exact reader, role and report scope", () => {
    expect(archiveAccess(null, "reader-1", true)).toBe(401);
    expect(archiveAccess(auth(), "reader-1", false)).toBe(403);
    expect(archiveAccess(auth(), "other-reader", true)).toBe(403);
    expect(archiveAccess(auth(), undefined, true)).toBe(403);
    expect(archiveAccess(auth({ user: { ...auth().user, isSynthetic: true } }), "reader-1", true)).toBe(403);
    expect(archiveAccess(auth(), "reader-1", true, "OTHER-SCOPE")).toBe(403);
    expect(archiveAccess(auth(), "reader-1", true, ACADEMIC_REPORT_SCOPE)).toBeNull();
  });

  it("accepts bounded archive filters and rejects unknown, duplicate or malformed input", () => {
    expect(parseArchiveQuery(new URLSearchParams("type=MONTHLY&year=2026&limit=50"))).toEqual({
      type: "MONTHLY", year: "2026", limit: 50,
    });
    expect(parseArchiveQuery(new URLSearchParams("type=DAILY"))).toBeNull();
    expect(parseArchiveQuery(new URLSearchParams("type=WEEKLY&type=MONTHLY"))).toBeNull();
    expect(parseArchiveQuery(new URLSearchParams("scope=ALL"))).toBeNull();
    expect(parseArchiveQuery(new URLSearchParams("year=26"))).toBeNull();
    expect(parseArchiveQuery(new URLSearchParams("limit=101"))).toBeNull();
    expect(parseArchiveQuery(new URLSearchParams("cursor=not-a-uuid"))).toBeNull();
  });

  it("requires JSON, explicit report intent and same-origin protection for writes", () => {
    const make = (headers: Record<string, string>) => new Request("https://example.test/api", { method: "POST", headers });
    const valid = make({ "content-type": "application/json", "x-academic-report": "1" });
    expect(reportWriteRequestAllowed(valid, true)).toBe(true);
    expect(reportWriteRequestAllowed(valid, false)).toBe(false);
    expect(reportWriteRequestAllowed(make({ "content-type": "text/plain", "x-academic-report": "1" }), true)).toBe(false);
    expect(reportWriteRequestAllowed(make({ "content-type": "application/json" }), true)).toBe(false);
    expect(reportWriteRequestAllowed(make({ "content-type": "application/json", "x-academic-report": "1", "sec-fetch-site": "cross-site" }), true)).toBe(false);
  });

  it("generates a fixed filename from a validated id, never a user path", () => {
    expect(reportFilename("ABCD-1234")).toBe("DNU-FIC-Report-abcd-1234.xlsx");
  });

  it("accepts valid closed calendar-week/month boundaries only for those report types", () => {
    expect(validReportPeriod("WEEKLY", "2026-12-07", "2026-12-13")).toBe(true);
    expect(validReportPeriod("WEEKLY", "2026-12-08", "2026-12-13")).toBe(false);
    expect(validReportPeriod("MONTHLY", "2024-02-01", "2024-02-29")).toBe(true);
    expect(validReportPeriod("MONTHLY", "2023-02-01", "2023-02-29")).toBe(false);
    expect(validReportPeriod("CUSTOM", "2026-12-13", "2026-12-13")).toBe(true);
    expect(validReportPeriod("CUSTOM", "2026-02-30", "2026-03-01")).toBe(false);
  });
});
