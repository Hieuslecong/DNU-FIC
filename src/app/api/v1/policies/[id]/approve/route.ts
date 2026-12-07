import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { dateRangesOverlap, normalizeEmploymentCategory } from "@/services/workload/policy-schema";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "Yêu cầu không hợp lệ về nguồn gốc (CSRF).", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD])) {
    return jsonError(403, "FORBIDDEN", "Chỉ TECH_ADMIN hoặc FACULTY_LEAD mới được phê duyệt chính sách.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "POLICY_NOT_FOUND", "Không tìm thấy chính sách.", requestId);
  }

  const target = await prisma.policyVersion.findUnique({
    where: { id },
    include: { semester: true },
  });
  if (!target) {
    return jsonError(404, "POLICY_NOT_FOUND", "Không tìm thấy chính sách.", requestId);
  }
  if (target.semester && (target.semester.status === "APPROVED" || target.semester.status === "ARCHIVED")) {
    return jsonError(409, "SEMESTER_LOCKED", "Không thể phê duyệt hồi tố chính sách cho học kỳ đã chốt.", requestId);
  }

  const supersededIds: string[] = [];

  try {
    await prisma.$transaction(async (tx) => {
      // Optimistic state guard: only DRAFT can be approved concurrently once
      const claim = await tx.policyVersion.updateMany({
        where: { id: target.id, status: "DRAFT" },
        data: {
          status: "APPROVED",
          approvedBy: auth.user.id,
          approvedAt: new Date(),
        },
      });
      if (claim.count === 0) {
        throw new Error("CONFLICT_NOT_DRAFT");
      }

      // Supersede any existing APPROVED policy with same scope & overlapping dates & category
      const existingApproved = await tx.policyVersion.findMany({
        where: {
          id: { not: target.id },
          status: "APPROVED",
          scopeType: target.scopeType,
          semesterId: target.semesterId,
          academicYearId: target.academicYearId,
        },
      });

      const targetCat = normalizeEmploymentCategory(target.employmentCategory);
      const tStart = target.effectiveFrom?.toISOString().slice(0, 10) ?? null;
      const tEnd = target.effectiveTo?.toISOString().slice(0, 10) ?? null;

      for (const prev of existingApproved) {
        const prevCat = normalizeEmploymentCategory(prev.employmentCategory);
        const catOverlaps = targetCat === "ALL" || prevCat === "ALL" || targetCat === prevCat;
        if (!catOverlaps) continue;

        const pStart = prev.effectiveFrom?.toISOString().slice(0, 10) ?? null;
        const pEnd = prev.effectiveTo?.toISOString().slice(0, 10) ?? null;
        if (dateRangesOverlap(tStart, tEnd, pStart, pEnd)) {
          await tx.policyVersion.update({
            where: { id: prev.id },
            data: { status: "SUPERSEDED", supersededById: target.id },
          });
          supersededIds.push(prev.id);
        }
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message === "CONFLICT_NOT_DRAFT") {
      return jsonError(409, "POLICY_ALREADY_PROCESSED", "Chính sách không ở trạng thái DRAFT hoặc đã được duyệt đồng thời.", requestId);
    }
    throw err;
  }

  await recordAuditLog({
    actorId: auth.user.id,
    action: "POLICY_APPROVED",
    entityType: "policy_version",
    entityId: target.id,
    scope: `POLICY:${target.scopeType}`,
    redactedAfter: {
      name: target.name,
      version_no: target.versionNo,
      superseded_ids: supersededIds,
    },
    requestId,
  });

  return NextResponse.json({
    id: target.id,
    status: "APPROVED",
    superseded_ids: supersededIds,
  });
}
