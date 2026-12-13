import { z } from "zod";
import type { AuthContext } from "./auth";

const id = z.number().int().positive().safe();
const label = z.string().trim().min(1).max(200);
const approval = "DC-05";
export const roster = z.array(z.object({ code: label, name: label }).strict());

export const studentCourseGradeSchema = z.object({
  code: z.string().max(40),
  name: label,
  semester: z.string().max(20).optional(),
  credits: z.number().min(0).max(50).nullable().optional(),
  h10: z.number().min(0).max(10).nullable().optional(),
  letter: z.string().max(10).nullable().optional(),
  h4: z.number().min(0).max(4).nullable().optional(),
}).strict();

export const studentAcademicDetailSchema = z.object({
  code: label,
  name: label,
  classId: z.number().int().positive().optional(),
  className: z.string().max(200).optional(),
  cohort: z.number().int().min(15).max(20).optional(),
  status: z.string().max(80).optional(),
  gpaSemester4: z.number().min(0).max(4).nullable().optional(),
  gpaCumulative4: z.number().min(0).max(4).nullable().optional(),
  gpaSemester10: z.number().min(0).max(10).nullable().optional(),
  academicRank: z.string().max(80).nullable().optional(),
  creditsAccumulated: z.number().min(0).max(500).nullable().optional(),
  creditsCompleted: z.number().min(0).max(500).nullable().optional(),
  failedCoursesCount: z.number().int().min(0).max(200).nullable().optional(),
  retakeCount: z.number().int().min(0).max(200).nullable().optional(),
  reexamCount: z.number().int().min(0).max(200).nullable().optional(),
  conductScore: z.number().min(0).max(100).nullable().optional(),
  grades: z.array(studentCourseGradeSchema).max(300).optional(),
}).strict();

export type StudentAcademicDetail = z.infer<typeof studentAcademicDetailSchema>;

export function parseStudentDetails(raw: unknown): StudentAcademicDetail[] {
  const arr = z.array(studentAcademicDetailSchema).safeParse(raw);
  if (arr.success) return arr.data;
  const basic = roster.parse(raw);
  return basic.map(item => ({ code: item.code, name: item.name }));
}

export function pilot(env: NodeJS.ProcessEnv) {
  if (env.ESSOFT_READ_APPROVED !== approval) throw Error("Read disabled");
  const faculty = id.parse(Number(env.ESSOFT_FACULTY_ID));
  const group = id.parse(Number(env.ESSOFT_CLASS_ID));
  return {
    faculty, group, scope: `DC-05:${faculty}:${group}`,
    storage: env.ESSOFT_STORAGE_APPROVED === approval,
    publish: env.ESSOFT_WEB_APPROVED === approval,
  };
}

export function canRead(auth: AuthContext) {
  return !auth.user.isSynthetic && auth.scopes.some(s =>
    auth.roles.has(s.roleCode) && ["ACADEMIC_STAFF", "FACULTY_LEAD"].includes(s.roleCode)
    && (s.scopeType === "ALL" || (s.scopeType === "DEPARTMENT" && s.departmentCode === "CNTT"))
  );
}

// Project the V5 DC-05 contract before validation to exclude status and other phases.
const pageSchema = z.object({
  account: z.literal("gv.cntt"), dataset: z.literal("DC-05"),
  className: z.literal("HTTT 18 - 01"), facultyCode: z.literal("CNTT"),
  sourceAt: z.string().datetime({offset:true}), page: id,
  total: id.max(2000), hasMore: z.boolean(), nextPage: id.nullable(),
  items: z.array(z.object({
    ID_sv: label, Ma_sv: label, Ho_ten: label, ID_khoa: id, ID_lop: id,
  })).min(1).max(100),
});

export async function sync(env: NodeJS.ProcessEnv, commit: (snapshot: {
  scope: string; sourceAt: Date; students: z.infer<typeof roster>;
}) => Promise<void>, request = fetch) {
  const config = pilot(env);
  const url = new URL(env.ESSOFT_ROSTER_URL ?? "");
  const token = env.ESSOFT_ACCESS_TOKEN;
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !token?.trim())
    throw Error("Invalid source configuration");
  url.searchParams.set("id_khoa", String(config.faculty));
  url.searchParams.set("id_lop", String(config.group));
  url.searchParams.set("pageSize", "100");
  url.searchParams.set("fields", "ID_sv,Ma_sv,Ho_ten,ID_khoa,ID_lop");
  const ids = new Set<string>();
  const students = new Map<string,string>();
  let first: {sourceAt:string; total:number} | undefined;
  for (let page = 1; page <= 100; page++) {
    url.searchParams.set("page", String(page));
    const response = await request(url.toString(), {
      headers: {Authorization: `Bearer ${token}`}, redirect: "error",
      cache: "no-store", signal: AbortSignal.timeout(15000),
    });
    if (response.status !== 200) throw Error("Source unavailable");
    const data = pageSchema.parse(await response.json());
    first ??= {sourceAt:data.sourceAt, total:data.total};
    if (data.page !== page || data.total !== first.total || data.sourceAt !== first.sourceAt ||
        data.nextPage !== (data.hasMore ? page + 1 : null)) throw Error("Snapshot changed");
    for (const row of data.items) {
      if (row.ID_khoa !== config.faculty || row.ID_lop !== config.group ||
          ids.has(row.ID_sv) || students.has(row.Ma_sv)) throw Error("Invalid roster");
      ids.add(row.ID_sv);
      students.set(row.Ma_sv, row.Ho_ten);
    }
    if (students.size > data.total || data.hasMore !== (students.size < data.total))
      throw Error("Incomplete roster");
    if (!data.hasMore) {
      const sourceAt = new Date(data.sourceAt);
      if (config.storage) await commit({
        scope: config.scope, sourceAt,
        students: Array.from(students, ([code,name]) => ({code,name})),
      });
      return {sourceAt, count: students.size, stored: config.storage};
    }
  }
  throw Error("Page limit exceeded");
}
