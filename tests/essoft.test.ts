import { expect, it, vi } from "vitest";
import { sync, canRead } from "@/lib/essoft";
import type { AuthContext } from "@/lib/auth";

const env = {
  NODE_ENV: "test", ESSOFT_READ_APPROVED:"DC-05", ESSOFT_STORAGE_APPROVED:"DC-05",
  ESSOFT_CLASS_ID:"2", ESSOFT_FACULTY_ID:"1", ESSOFT_ACCESS_TOKEN:"test",
  ESSOFT_ROSTER_URL:"https://example.invalid/roster",
} as const;
function page(n:number) {
  return {
    account:"gv.cntt", dataset:"DC-05", className:"HTTT 18 - 01", facultyCode:"CNTT",
    sourceAt:"2026-01-01T00:00:00Z", page:n, total:2, hasMore:n===1, nextPage:n===1?2:null,
    items:[{ID_sv:String(n), Ma_sv:"S"+n, Ho_ten:" Test ", ID_lop:2, ID_khoa:1, extra:"omit"}],
  };
}
const source: typeof fetch = async url => Response.json(page(Number(new URL(String(url)).searchParams.get("page"))));

it("requires approval before reading or storing", async () => {
  const commit = vi.fn();
  const request = vi.fn(source);
  await expect(sync({...env,ESSOFT_READ_APPROVED:""},commit,request)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  expect(await sync({...env,ESSOFT_STORAGE_APPROVED:""},commit,request)).toMatchObject({count:2,stored:false});
  expect(commit).not.toHaveBeenCalled();
});

it.each([{page:3},{total:3},{sourceAt:"2026-01-02T00:00:00Z"},{account:"other"},
  {items:page(1).items},{items:[{...page(2).items[0],ID_lop:3}]}, {nextPage:3}, null])
("rejects a broken second page %j",async change => {
  const commit = vi.fn();
  const request = vi.fn().mockResolvedValueOnce(Response.json(page(1)))
    .mockResolvedValueOnce(change ? Response.json({...page(2),...change}) : new Response(null,{status:403}));
  await expect(sync(env,commit,request)).rejects.toThrow();
  expect(commit).not.toHaveBeenCalled();
});

it("binds role and department on the same grant",()=>{
  const auth = {user:{isSynthetic:false}, roles:new Set(["ACADEMIC_STAFF","LECTURER"]),
    scopes:[{roleCode:"ACADEMIC_STAFF",scopeType:"DEPARTMENT",departmentCode:"OTHER"},
      {roleCode:"LECTURER",scopeType:"DEPARTMENT",departmentCode:"CNTT"}]} as unknown as AuthContext;
  expect(canRead(auth)).toBe(false);
  auth.scopes[0].departmentCode="CNTT";
  expect(canRead(auth)).toBe(true);
  auth.user.isSynthetic=true;
  expect(canRead(auth)).toBe(false);
});

it("projects only approved fields",async()=>{
  const commit=vi.fn();
  await sync(env,commit,source);
  expect(commit.mock.calls[0][0].students).toEqual([{code:"S1",name:"Test"},{code:"S2",name:"Test"}]);
});

it.skipIf(!process.env.ESSOFT_TEST_DATABASE_URL)("replays three times in an isolated PostgreSQL database",async()=>{
  vi.stubEnv("DATABASE_URL",process.env.ESSOFT_TEST_DATABASE_URL!);
  const {storeRoster}=await import("../scripts/essoft-store");
  const {PrismaClient}=await import("@prisma/client");
  const db=new PrismaClient();
  try {
    for(let run=0;run<3;run++) await sync(env,storeRoster,source);
    const rows=await db.essoftRoster.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].students).toEqual([{code:"S1",name:"Test"},{code:"S2",name:"Test"}]);
  } finally {
    await db.$disconnect();
    vi.unstubAllEnvs();
  }
});
