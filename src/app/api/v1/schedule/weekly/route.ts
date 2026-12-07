import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeNameKey } from "@/services/import/excel-parser";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";
import { addDaysDateOnly, toDateOnly } from "@/services/schedule/schedule-engine";
import { buildScheduleEventKey } from "@/services/workload/workload-calculator";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const weekNoRaw = sp.get("week_no")?.trim();
  const weekNo = weekNoRaw && Number.isFinite(Number(weekNoRaw)) ? Number(weekNoRaw) : null;
  const groupBy = (sp.get("group_by")?.trim() || "lecturer") as "lecturer" | "room" | "class";
  const scopeMode = sp.get("scope")?.trim() || "department";
  const departmentId = sp.get("department_id")?.trim() || null;
  const m1Filter = sp.get("m1_status")?.trim() || null;
  const q = sp.get("q")?.trim() || null;

  const deptIds = auth.authorizedDepartmentIds();
  if (departmentId && deptIds !== null && !deptIds.includes(departmentId)) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền truy cập lịch ngoài khoa.", requestId);
  }

  const bundle = await loadSemesterScheduleBundle({
    auth,
    semesterId,
    weekNo,
    departmentIdFilter: departmentId,
    weekOnly: true,
  });

  const neededLecIds = Array.from(
    new Set(bundle.assignments.map((a) => a.lecturerId).filter((x): x is string => Boolean(x)))
  );

  // Load lecturer metadata (degree, home dept, M1 status) only for referenced lecturers
  const [lecturers, confirmations] = await Promise.all([
    neededLecIds.length > 0
      ? prisma.lecturer.findMany({
          where: { id: { in: neededLecIds } },
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            department: { select: { name: true } },
            semesterProfiles: bundle.semester
              ? {
                  where: { semesterId: bundle.semester.id },
                  orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
                  take: 1,
                  select: { m1Status: true },
                }
              : false,
          },
        })
      : Promise.resolve([]),
    bundle.semester
      ? prisma.teachingConfirmation.findMany({
          where: { semesterId: bundle.semester.id },
          select: { eventKey: true, status: true, actualPeriods: true, notes: true },
        })
      : Promise.resolve([]),
  ]);
  const lecById = new Map(lecturers.map((l) => [l.id, l]));
  const confByKey = new Map(confirmations.map((c) => [c.eventKey, c]));
  const assignmentById = new Map(bundle.assignments.map((a) => [a.id, a]));

  // Determine active date window (7 days Mon..Sun of selected week)
  const weekStart =
    toDateOnly(bundle.selectedWeek?.startDate) ??
    bundle.semester?.startDate ??
    bundle.todayIct;
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: addDaysDateOnly(weekStart, i),
    dnu_day: i + 2, // 2=Mon .. 8=Sun
    label: i === 6 ? "Chủ nhật" : `Thứ ${i + 2}`,
  }));
  const weekEnd = days[6].date;

  // Map assignment conflicts
  const conflictsByAssignment = new Map<string, typeof bundle.conflicts>();
  for (const c of bundle.conflicts) {
    for (const aid of c.assignmentIds) {
      const arr = conflictsByAssignment.get(aid) ?? [];
      arr.push(c);
      conflictsByAssignment.set(aid, arr);
    }
  }

  // Filter sessions in selected week window
  let weekSessions = bundle.sessions.filter((s) => s.date >= weekStart && s.date <= weekEnd);

  if (scopeMode === "self" && auth.user.lecturerId) {
    weekSessions = weekSessions.filter((s) => s.lecturerId === auth.user.lecturerId);
  } else if (auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER) && auth.user.lecturerId) {
    weekSessions = weekSessions.filter((s) => s.lecturerId === auth.user.lecturerId);
  }

  interface ResourceGroup {
    resource_id: string;
    resource_type: "lecturer" | "room" | "class";
    label: string;
    sublabel: string | null;
    m1_status: string;
    department_name: string | null;
    total_week_periods: number;
    total_week_sessions: number;
    conflict_count: number;
    sessions: Array<
      (typeof weekSessions)[number] & {
        conflicts: typeof bundle.conflicts;
        event_key: string | null;
        confirmation_status: string;
        actual_periods: number | null;
        confirmation_notes: string | null;
      }
    >;
  }

  const groupMap = new Map<string, ResourceGroup>();

  for (const s of weekSessions) {
    let key: string;
    let label: string;
    let sublabel: string | null = null;
    let m1Status = "UNKNOWN";
    let deptName: string | null = s.departmentCodeRaw;

    if (groupBy === "room") {
      key = s.roomCode ? `ROOM:${s.roomCode}` : "ROOM:UNASSIGNED";
      label = s.roomCode ?? "Chưa gán phòng";
      sublabel = s.buildingRaw;
    } else if (groupBy === "class") {
      key = s.classCode ? `CLASS:${s.classCode}` : `SEC:${s.sectionCode}`;
      label = s.classCode ?? s.sectionCode;
      sublabel = s.courseName;
    } else {
      const lec = s.lecturerId ? lecById.get(s.lecturerId) : undefined;
      if (lec) {
        key = `LEC:${lec.id}`;
        label = lec.fullName;
        sublabel = lec.employeeCode ?? "Chưa có mã";
        const profiles = Array.isArray(lec.semesterProfiles) ? lec.semesterProfiles : [];
        m1Status = profiles[0]?.m1Status ?? "UNKNOWN";
        deptName = lec.department?.name ?? s.departmentCodeRaw;
      } else if (s.lecturerCodeRaw) {
        key = `RAWCODE:${s.lecturerCodeRaw}`;
        label = s.lecturerNameRaw ?? s.lecturerCodeRaw;
        sublabel = `${s.lecturerCodeRaw} (Chưa khớp danh mục)`;
      } else {
        key = `RAWNAME:${normalizeNameKey(s.lecturerNameRaw) || "UNASSIGNED"}|${s.departmentCodeRaw ?? ""}`;
        label = s.lecturerNameRaw ?? "Chưa phân công GV";
        sublabel = "Chưa có mã GV";
      }
    }

    const rowConflicts = conflictsByAssignment.get(s.assignmentId) ?? [];
    let grp = groupMap.get(key);
    if (!grp) {
      grp = {
        resource_id: key,
        resource_type: groupBy,
        label,
        sublabel,
        m1_status: m1Status,
        department_name: deptName,
        total_week_periods: 0,
        total_week_sessions: 0,
        conflict_count: 0,
        sessions: [],
      };
      groupMap.set(key, grp);
    }

    if (s.status === "PLANNED" || s.status === "MAKEUP") {
      grp.total_week_periods += s.periodCount || 0;
      grp.total_week_sessions += 1;
    }
    if (rowConflicts.length > 0) grp.conflict_count += 1;
    const assign = assignmentById.get(s.assignmentId);
    const eventKey = assign ? buildScheduleEventKey(assign.businessKey, s.date, s.status === "MAKEUP") : null;
    const conf = eventKey ? confByKey.get(eventKey) : undefined;
    grp.sessions.push({
      ...s,
      conflicts: rowConflicts,
      event_key: eventKey,
      confirmation_status: conf?.status ?? "PENDING_CONFIRMATION",
      actual_periods: conf ? Number(conf.actualPeriods) : null,
      confirmation_notes: conf?.notes ?? null,
    });
  }

  let resources = Array.from(groupMap.values());
  if (m1Filter && groupBy === "lecturer") {
    resources = resources.filter((r) => r.m1_status === m1Filter);
  }
  if (q) {
    const normQ = normalizeNameKey(q);
    resources = resources.filter(
      (r) =>
        normalizeNameKey(r.label).includes(normQ) ||
        normalizeNameKey(r.sublabel).includes(normQ) ||
        r.sessions.some(
          (s) =>
            normalizeNameKey(s.courseCode).includes(normQ) ||
            normalizeNameKey(s.sectionCode).includes(normQ) ||
            normalizeNameKey(s.roomCode).includes(normQ)
        )
    );
  }

  resources.sort((a, b) => b.total_week_periods - a.total_week_periods || a.label.localeCompare(b.label));

  return NextResponse.json({
    semester: bundle.semester,
    weeks: bundle.weeks.map((w) => ({
      week_no: w.weekNo,
      start_date: w.startDate,
      end_date: w.endDate,
      label: w.label,
    })),
    selected_week: bundle.selectedWeek
      ? {
          week_no: bundle.selectedWeek.weekNo,
          start_date: bundle.selectedWeek.startDate,
          end_date: bundle.selectedWeek.endDate,
          label: bundle.selectedWeek.label,
        }
      : null,
    days,
    today_date_ict: bundle.todayIct,
    group_by: groupBy,
    resources,
    conflicts_in_week: bundle.conflicts.filter((c) => !c.date || (c.date >= weekStart && c.date <= weekEnd)),
    as_of: bundle.asOf,
  });
}
