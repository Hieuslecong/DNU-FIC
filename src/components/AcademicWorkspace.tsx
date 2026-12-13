"use client";
import { useEffect, useState, useRef } from "react";
import {
  Download,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  ArrowUpDown,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, ApiError } from "@/lib/api-client";
import type { SummaryPayload } from "@/lib/essoft-summary";
import type { StudentAcademicDetail } from "@/lib/essoft";
import {
  aggregateAnalytics,
  buildMonitoringIndicators,
  buildStatisticalSummary,
  classAnalytics,
  curriculums,
  invalidPeriods,
  metrics,
  rows,
  sum,
  type Row,
} from "@/lib/academic";
import "./academic.css";
import dynamic from "next/dynamic";
const AcademicTrends = dynamic(() => import("./AcademicTrends"), {
  loading: () => <p role="status">Đang mở lịch sử…</p>,
});

type Entry = { hash: string; sourceAt: string; syncedAt: string };
type Data = Entry & { summary: SummaryPayload; history: Entry[] };
type StudentPayload = {
  sourceAt: string;
  syncedAt: string;
  scope?: string;
  decisionsScopedOut?: boolean;
  details: StudentAcademicDetail[];
};
type Key = Exclude<keyof Row, "name" | "id" | "cohort">;
const statuses: Key[] = [
  "active",
  "leave",
  "withdrawn",
  "drop",
  "graduated",
  "other",
];
const study: Key[] = ["repeat", "resit", "debt", "risk"];
const kpis: Key[] = [
  "total",
  "active",
  "leave",
  "withdrawn",
  "graduated",
  "risk",
];
const short: Partial<Record<Key, string>> = {
  total: "Tổng hồ sơ",
  risk: "Vượt ngưỡng*",
  debt: "TC nợ*",
  missing: "Thiếu mã",
  mismatch: "Lệch nguồn",
};
const metric = (k: Key) => metrics.find((m) => m.key === k)!;
const label = (k: Key) => short[k] || metric(k).label;
const fmt = (n: number | null) =>
  n == null ? "N/A" : n.toLocaleString("vi-VN");
const pct = (n: number | null, d: number) =>
  d && n != null
    ? n > 0 && n / d < 0.001
      ? "<0,1%"
      : (n / d).toLocaleString("vi-VN", {
          style: "percent",
          maximumFractionDigits: 1,
        })
    : "N/A";
const date = (s: string) =>
  new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f\s_-]/g, "")
    .replaceAll("đ", "d");
const tabs = {
  overview: "Tổng quan",
  matrix: "Khóa & lớp",
  study: "Học vụ",
  trends: "Biến động",
};
function Bar({ row, max }: { row: Row; max: number }) {
  return (
    <span className="ac-bar">
      {statuses.map((k) => (
        <span
          key={k}
          className={k}
          title={
            label(k) +
            " · " +
            fmt(row[k]) +
            " hồ sơ · " +
            pct(row[k], row.total)
          }
          style={{ width: (max ? (100 * (row[k] ?? 0)) / max : 0) + "%" }}
        />
      ))}
    </span>
  );
}

export default function AcademicWorkspace() {
  const [data, setData] = useState<Data>(),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  const [params, setParams] = useState<URLSearchParams>();
  const [panel, setPanel] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [expanded, expand] = useState<number[]>([]),
    [flat, setFlat] = useState(false),
    [density, dense] = useState(false);
  const [mode, setMode] = useState("Số lượng"),
    [columns, setColumns] = useState("Mặc định");
  const [sort, setSort] = useState<keyof Row>("name"),
    [dir, setDir] = useState(1),
    [rank, setRank] = useState<Key>("repeat"),
    [relative, setRelative] = useState(false);
  const [studyView, setStudyView] = useState<"classes" | "curriculum" | "students">("classes");
  const [studentPayload, setStudentPayload] = useState<StudentPayload | null>(null);
  const [studentState, setStudentState] = useState<"idle" | "loading" | "ready" | "denied" | "empty">("idle");
  const [studentQuery, setStudentQuery] = useState("");
  const [studentStatus, setStudentStatus] = useState("");
  const [selectedStudent, setSelectedStudent] = useState<StudentAcademicDetail | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const studentFetched = useRef(false);
  function open(s: string) {
    trigger.current = document.activeElement as HTMLElement;
    setMessage("");
    setPanel(s);
  }
  useEffect(() => {
    const read = () => setParams(new URLSearchParams(location.search));
    read();
    dense(localStorage.getItem("academic.dense") === "1");
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const param = (k: string) => params?.get(k) || "";
  const hash = param("hash"),
    tab =
      param("tab") === "trends"
        ? "trends"
        : param("tab") === "matrix"
          ? "matrix"
          : param("tab") === "study"
            ? "study"
            : "overview";
  const ready = !!params;
  function change(obj: Record<string, string>) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(obj)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    history.replaceState(
      history.state,
      "",
      location.pathname + (p.size ? "?" + p : ""),
    );
    setParams(p);
  }
  useEffect(() => {
    if (!ready) return;
    const abort = new AbortController();
    setData(undefined);
    setError("");
    setMessage("");
    setPanel("");
    apiFetch<Data>(
      "/essoft/summary" + (hash ? "?hash=" + encodeURIComponent(hash) : ""),
      { signal: abort.signal, cache: "no-store" },
    )
      .then((d) => {
        if (!abort.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          setError(
            e instanceof ApiError && e.status === 404
              ? "Chưa có bản dữ liệu trong phạm vi này."
              : e instanceof ApiError && [401, 403].includes(e.status)
                ? "Phiên đăng nhập hoặc quyền xem chưa hợp lệ."
                : "Không tải được dữ liệu học vụ.",
          );
      });
    return () => abort.abort();
  }, [hash, reload, ready]);
  useEffect(() => {
    if (!ready) return;
    if (studyView !== "students" && !detailIdCheck(panel)) return;
    if (studentFetched.current) return;
    studentFetched.current = true;
    const abort = new AbortController();
    let settled = false;
    setStudentState("loading");
    apiFetch<StudentPayload>("/essoft?detail=1", { signal: abort.signal, cache: "no-store" })
      .then((res) => {
        settled = true;
        if (abort.signal.aborted) return;
        setStudentPayload(res);
        setStudentState("ready");
      })
      .catch((e) => {
        if (abort.signal.aborted) return;
        settled = true;
        if (e instanceof ApiError && e.status === 404) setStudentState("empty");
        else setStudentState("denied");
      });
    return () => {
      if (!settled) {
        studentFetched.current = false;
        abort.abort();
      }
    };
  }, [ready, studyView, panel]);

  function detailIdCheck(value: string) {
    return /^\d+$/.test(value);
  }

  if (!data)
    return (
      <section className="ac">
        <header>
          <div>
            <small>
              DNU-FIC Academic Intelligence · Khoa Công nghệ thông tin
            </small>
            <h1>Phân tích học vụ</h1>
          </div>
        </header>
        {error ? (
          <div role="alert">
            {error}{" "}
            <Button
              onClick={() => {
                change({ hash: "" });
                setReload(reload + 1);
              }}
            >
              Thử lại
            </Button>
          </div>
        ) : (
          <div role="status">
            Đang tải dữ liệu…
            <Skeleton className="mt-4 h-48" />
          </div>
        )}
      </section>
    );
  const snapshot = data.summary,
    all = rows(snapshot);
  const cohorts = [...new Set(all.map((r) => r.cohort))].sort((a, b) => a - b);
  const scope = all.filter(
    (r) => !param("cohort") || r.cohort === Number(param("cohort")),
  );
  const filter = [...statuses, "risk" as Key].find(
    (k) => k === param("status"),
  );
  const filtered = scope.filter(
    (r) =>
      (!param("class") || String(r.id) === param("class")) &&
      (!filter || !!r[filter]) &&
      norm(r.name).includes(norm(param("q"))),
  );
  const matrix = tab === "matrix",
    overview = tab === "overview";
  function compare(a: Row, b: Row) {
    const valueOf = (r: Row) =>
      matrix && mode === "Tỷ lệ" && statuses.includes(sort as Key)
        ? r.total
          ? Number(r[sort]) / r.total
          : null
        : r[sort];
    const x = valueOf(a),
      y = valueOf(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return (
      dir *
      (typeof x === "string"
        ? x.localeCompare(String(y), "vi", { numeric: true })
        : x - Number(y))
    );
  }
  const groups = cohorts
    .map((c) => {
      const items = filtered.filter((r) => r.cohort === c).sort(compare);
      return { ...sum(items), cohort: c, name: "K" + c, items };
    })
    .filter((g) => g.items.length)
    .sort(compare);
  const total = sum(filtered),
    detail = all.find((r) => String(r.id) === panel);
  const selectedIds = new Set(filtered.map((r) => r.id));
  const scopedAnalytics = classAnalytics(snapshot).filter((a) => selectedIds.has(a.class_id));
  const scopedCurriculums = curriculums(snapshot).filter((c) => selectedIds.has(c.class_id));
  const aggAnalytics = scopedAnalytics.length ? aggregateAnalytics(scopedAnalytics) : null;
  const monitoringList = buildMonitoringIndicators(filtered, date(data.sourceAt), scopedAnalytics);
  const summaryBullets = buildStatisticalSummary(filtered, date(data.sourceAt), scopedAnalytics);
  const visibleStudents = (studentPayload?.details ?? []).filter((st) => {
    if (param("cohort") && st.cohort && st.cohort !== Number(param("cohort"))) return false;
    if (param("class") && st.classId && String(st.classId) !== param("class")) return false;
    if (detail && st.classId && st.classId !== detail.id) return false;
    if (studentStatus && (st.status ?? "") !== studentStatus) return false;
    if (studentQuery.trim()) {
      const q = norm(studentQuery);
      if (!norm(st.code).includes(q) && !norm(st.name).includes(q)) return false;
    }
    return true;
  });

  const visible: Key[] = overview
    ? ["total", ...statuses, ...study, "missing", "mismatch"]
    : !matrix
      ? ["total", ...study, "decisions", "mismatch"]
      : columns === "Toàn bộ"
        ? ["total", ...statuses, ...study, "decisions", "missing", "mismatch"]
        : columns === "Học vụ"
          ? ["total", ...study, "decisions"]
          : columns === "Quy mô"
            ? ["total", "active", "graduated"]
            : columns === "Trạng thái"
              ? ["total", ...statuses]
              : [...kpis.slice(0, -1), ...study];
  const parts = [
    ["Quy mô", ["total"]],
    ["Trạng thái đào tạo", statuses],
    ["Học vụ", study.concat("decisions")],
    ["Đối soát", ["missing", "mismatch"]],
  ] as const;
  const ranking = filtered
    .filter((r) => r[rank] != null)
    .sort((a, b) => Number(b[rank]) - Number(a[rank]))
    .slice(0, 10);
  const gaps = filtered.filter((r) => r.repeat == null).length;
  function selectCohort(c: number) {
    change({ cohort: String(c), tab: "matrix" });
    expand([c]);
    setFlat(false);
  }
  function sortBy(key: keyof Row) {
    setDir(sort === key ? -dir : 1);
    setSort(key);
  }
  function cell(r: Row, k: Key) {
    const n = r[k],
      isStatus = statuses.includes(k),
      ratio = pct(n, r.total);
    const value =
      matrix && isStatus && mode !== "Số lượng"
        ? mode === "Tỷ lệ"
          ? ratio
          : fmt(n) + " · " + ratio
        : fmt(n);
    return (
      <td
        key={k}
        title={
          metric(k).label +
          " · " +
          fmt(n) +
          " " +
          metric(k).unit +
          (isStatus ? " · " + ratio : "")
        }
      >
        {value}
        {isStatus && !!r.total && (
          <i
            aria-hidden
            className={k}
            style={{ width: (100 * Number(n)) / r.total + "%" }}
          />
        )}
      </td>
    );
  }
  function line(r: Row, items?: Row[]) {
    const on = expanded.includes(r.cohort);
    return (
      <tr key={items ? r.name : r.id} className={items ? "ac-sub" : ""}>
        <th scope="row">
          <button
            aria-expanded={items && matrix ? on : undefined}
            onClick={() =>
              items
                ? overview
                  ? selectCohort(r.cohort)
                  : expand(
                      on
                        ? expanded.filter((c) => c !== r.cohort)
                        : [...expanded, r.cohort],
                    )
                : open(String(r.id))
            }
          >
            {items && matrix && (on ? <ChevronDown /> : <ChevronRight />)}
            {r.name}
            {items && <small>{items.length} lớp</small>}
          </button>
        </th>
        {visible.map((k) => cell(r, k))}
      </tr>
    );
  }
  async function action(kind: string) {
    setBusy(true);
    setMessage("");
    try {
      if (kind === "excel") {
        const { exportExcel } = await import("@/lib/academic-excel");
        await exportExcel(
          snapshot,
          filtered,
          [
            "K" + (param("cohort") || "15–20"),
            all.find((r) => String(r.id) === param("class"))?.name,
            filter && "Lớp có " + label(filter),
            param("q"),
          ]
            .filter(Boolean)
            .join(" · "),
          data!.hash,
          { includeMonitoring: true, students: visibleStudents },
        );
      } else {
        const res = await apiFetch<{ valid: boolean; stale: boolean }>(
          "/essoft/summary?mode=" +
            kind +
            "&hash=" +
            encodeURIComponent(hash || data!.hash),
          { method: "POST" },
        );
        setMessage(
          res.valid
            ? res.stale
              ? "Bản cũ, không ghi đè."
              : "Hợp lệ · Không ghi dữ liệu."
            : "Không hợp lệ",
        );
      }
    } catch {
      setMessage("Thao tác chưa thành công. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }
  const quality = (
    <>
      {fmt(total.missing)} thiếu mã · {fmt(total.mismatch)} lớp lệch nguồn ·{" "}
      {gaps} lớp thiếu học vụ
    </>
  );
  const stale = Date.now() - Date.parse(data.sourceAt) > 86400000;
  return (
    <section className="ac">
      <header>
        <div>
          <small>
            DNU-FIC Academic Intelligence · Khoa Công nghệ thông tin
          </small>
          <h1>Phân tích học vụ</h1>
        </div>
        <div className="ac-tools">
          <Button
            variant="outline"
            aria-label="Tải lại dữ liệu"
            title="Tải lại dữ liệu đã lưu"
            onClick={() => setReload(reload + 1)}
          >
            <RefreshCw />
          </Button>
          <Button variant="outline" onClick={() => open("sync")}>
            Đồng bộ
          </Button>
          {tab !== "trends" && (
            <Button
              disabled={busy || !filtered.length}
              onClick={() => action("excel")}
            >
              <Download />
              Xuất Excel
            </Button>
          )}
        </div>
      </header>
      <div className="ac-meta">
        K{cohorts[0]}–K{cohorts.at(-1)} · {all.length} lớp ·{" "}
        {hash ? "Bản lưu" : "Hiện hành"} {date(data.sourceAt)}{" "}
        {stale && " · Đã quá 24 giờ"}
        <span>
          {Object.entries(snapshot.meta.source_status).map(([k, v]) => (
            <span key={k}>
              {k === "qlsinhvien"
                ? "QLSV"
                : k === "nhapdiem"
                  ? "Nhập điểm"
                  : "KLGD"}{" "}
              {v === "ok" ? "✓" : v}
            </span>
          ))}
        </span>
      </div>
      <nav aria-label="Phân tích">
        {Object.entries(tabs).map(([key, t]) => (
          <button
            key={key}
            aria-current={tab === key ? "page" : undefined}
            onClick={() => change({ tab: key })}
          >
            {t}
          </button>
        ))}
      </nav>
      <div className="ac-tools ac-filter">
        <select
          name="academic-cohort"
          aria-label="Khóa"
          value={param("cohort")}
          onChange={(e) =>
            change({ cohort: e.target.value, class: "", term: "" })
          }
        >
          <option value="">Tất cả khóa</option>
          {cohorts.map((c) => (
            <option key={c} value={c}>
              K{c}
            </option>
          ))}
        </select>
        <select
          name="academic-class"
          aria-label="Lớp"
          value={param("class")}
          onChange={(e) => change({ class: e.target.value })}
        >
          <option value="">Tất cả lớp</option>
          {scope.map((r) => (
            <option value={r.id} key={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {tab !== "trends" && (
          <select
            name="academic-status"
            aria-label="Lớp có trạng thái"
            value={filter || ""}
            onChange={(e) => change({ status: e.target.value })}
          >
            <option value="">Mọi trạng thái</option>
            {[...statuses, "risk" as Key].map((k) => (
              <option key={k} value={k}>
                Lớp có · {label(k)}
              </option>
            ))}
          </select>
        )}
        <input
          name="academic-query"
          type="search"
          aria-label="Tìm lớp"
          placeholder="Tìm tên lớp…"
          value={param("q")}
          onChange={(e) => change({ q: e.target.value })}
        />
        <button
          onClick={() => {
            change({
              cohort: "",
              class: "",
              status: "",
              q: "",
              hash: "",
              period: "",
              from: "",
              to: "",
              a: "",
              b: "",
              term: "",
              prior: "",
              metric: "",
              second: "",
            });
            setColumns("Mặc định");
            setMode("Số lượng");
            setFlat(false);
            expand([]);
            setSort("name");
            setDir(1);
          }}
        >
          Đặt lại
        </button>
        <button className="ac-end" onClick={() => open("definitions")}>
          Định nghĩa chỉ số
        </button>
      </div>
      {filter && tab !== "trends" && (
        <p>
          Đang chọn lớp có phát sinh chỉ số. Số liệu gồm toàn bộ hồ sơ của các
          lớp này.
        </p>
      )}
      {!panel && message && <p role="status">{message}</p>}
      {tab === "trends" ? (
        <AcademicTrends params={params!} change={change} />
      ) : !filtered.length ? (
        <p role="status">Không tìm thấy lớp phù hợp. Hãy đặt lại bộ lọc.</p>
      ) : (
        <>
          {overview && (
            <>
              <div className="ac-kpis">
                {kpis.map((k) => (
                  <button
                    key={k}
                    title={metric(k).formula + " · " + metric(k).limitation}
                    onClick={() =>
                      change({ tab: "matrix", status: k === "total" ? "" : k })
                    }
                  >
                    {label(k)}
                    <strong>{fmt(total[k])}</strong>
                  </button>
                ))}
              </div>
              <div className="ac-distribution">
                <Bar row={total} max={total.total} />
                <div className="ac-key">
                  {statuses.map((k) => (
                    <span key={k}>
                      <i className={k} />
                      {label(k)} <b>{fmt(total[k])}</b> ·{" "}
                      {pct(total[k], total.total)}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
          {tab === "study" && (
            <>
              <div className="ac-tools" role="group" aria-label="Phân hệ học vụ">
                <button
                  aria-pressed={studyView === "classes"}
                  onClick={() => setStudyView("classes")}
                >
                  Lớp &amp; chỉ báo ({monitoringList.length})
                </button>
                <button
                  aria-pressed={studyView === "curriculum"}
                  onClick={() => setStudyView("curriculum")}
                >
                  Học phần &amp; CTĐT ({aggAnalytics?.courses.length ?? 0})
                </button>
                <button
                  aria-pressed={studyView === "students"}
                  onClick={() => setStudyView("students")}
                >
                  Sinh viên ({studentPayload?.details.length ?? "Chờ duyệt"})
                </button>
              </div>
              {studyView === "classes" && (
                <>
                  <div className="ac-kpis">
                    {study.map((k) => (
                      <button
                        key={k}
                        onClick={() => setRank(k)}
                        aria-pressed={k === rank}
                      >
                        {label(k)}
                        <strong>{fmt(total[k])}</strong>
                      </button>
                    ))}
                    <div>
                      Tổng lượt
                      <strong>
                        {total.repeat == null || total.resit == null
                          ? "N/A"
                          : fmt(total.repeat + total.resit)}
                      </strong>
                    </div>
                    <div>
                      SV duy nhất
                      <strong title="Thiếu định danh liên lớp khi chưa đồng bộ bảng điểm toàn bộ lớp">
                        {aggAnalytics ? `Theo môn (tối đa ${Math.max(0, ...aggAnalytics.courses.map((c) => c.unique_affected_students))})` : "N/A"}
                      </strong>
                    </div>
                  </div>
                  <div className="ac-box">
                    <header>
                      <h2>10 lớp có {label(rank).toLowerCase()} cao nhất</h2>
                      <select
                        name="academic-rank"
                        aria-label="Chỉ số xếp thứ tự"
                        value={rank}
                        onChange={(e) => setRank(e.target.value as Key)}
                      >
                        {study.map((k) => (
                          <option key={k} value={k}>
                            {metric(k).label}
                          </option>
                        ))}
                      </select>
                    </header>
                    {!ranking.length && <p>Không có số liệu cho chỉ số này.</p>}
                    {ranking.map((r) => (
                      <button
                        className="ac-plot"
                        key={r.id}
                        onClick={() => open(String(r.id))}
                      >
                        <span>{r.name}</span>
                        <span className="ac-bar">
                          <span
                            className="active"
                            style={{
                              width:
                                (100 * Number(r[rank])) /
                                  (Number(ranking[0][rank]) || 1) +
                                "%",
                            }}
                          />
                        </span>
                        <b>{fmt(r[rank])}</b>
                      </button>
                    ))}
                    <small>
                      Đơn vị tính theo {metric(rank).unit}. Các lớp thiếu dữ liệu
                      được tách khỏi biểu đồ.
                    </small>
                  </div>
                  <div className="ac-box">
                    <header>
                      <h2>
                        Danh sách chỉ báo cần kiểm tra <small>· {monitoringList.length} mục</small>
                      </h2>
                      <small>Không phải cảnh báo học vụ chính thức</small>
                    </header>
                    {!monitoringList.length ? (
                      <p className="ac-note">Không có chỉ báo phát sinh trong phạm vi lọc.</p>
                    ) : (
                      <div className="ac-scroll" tabIndex={0} role="region" aria-label="Bảng chỉ báo cần kiểm tra">
                        <table>
                          <thead>
                            <tr>
                              <th>Đối tượng</th>
                              <th>Khóa</th>
                              <th>Nhãn</th>
                              <th>Vấn đề</th>
                              <th>Chỉ số</th>
                              <th>Nguồn</th>
                              <th>Xác minh</th>
                            </tr>
                          </thead>
                          <tbody>
                            {monitoringList.slice(0, 60).map((ind, idx) => (
                              <tr key={idx}>
                                <th scope="row">{ind.target}</th>
                                <td>{ind.cohort ? `K${ind.cohort}` : "—"}</td>
                                <td>{ind.label}</td>
                                <td className="text-left">{ind.issue}</td>
                                <td className="text-left">{ind.metric}</td>
                                <td>{ind.source}</td>
                                <td>{ind.verificationStatus}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
              {studyView === "curriculum" && (
                <div className="ac-box">
                  <header>
                    <h2>
                      Học phần, CTĐT &amp; Đối soát TKB{" "}
                      <small>
                        · {scopedCurriculums.length} CTĐT · {aggAnalytics?.courses.length ?? 0} học phần
                      </small>
                    </h2>
                  </header>
                  {!aggAnalytics && !scopedCurriculums.length ? (
                    <p className="ac-note">
                      Snapshot hiện tại chỉ chứa dữ liệu tổng hợp cấp lớp. Chạy collector Web mở rộng (CTĐT + bảng điểm + TKB) để hiển thị phân tích theo học phần.
                    </p>
                  ) : (
                    <>
                      {aggAnalytics && (
                        <div className="ac-scroll" tabIndex={0} role="region" aria-label="Bảng phân tích học phần">
                          <table>
                            <thead>
                              <tr>
                                <th>Mã HP</th>
                                <th>Tên học phần</th>
                                <th>TC</th>
                                <th>Đã có điểm</th>
                                <th>Chưa đạt</th>
                                <th>Tỷ lệ chưa đạt</th>
                                <th>Bản ghi HL</th>
                                <th>Lượt TL</th>
                                <th>SV duy nhất</th>
                              </tr>
                            </thead>
                            <tbody>
                              {aggAnalytics.courses.map((c) => (
                                <tr key={c.code}>
                                  <th scope="row">{c.code}</th>
                                  <td className="text-left">{c.name}</td>
                                  <td>{c.credits}</td>
                                  <td>{fmt(c.graded_students)}</td>
                                  <td>{fmt(c.failed_students)}</td>
                                  <td>{c.fail_rate == null ? "N/A" : `${c.fail_rate}%`}</td>
                                  <td>{fmt(c.retake_records)}</td>
                                  <td>{fmt(c.reexam_records)}</td>
                                  <td>{fmt(c.unique_affected_students)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {scopedCurriculums.map((prog) => (
                        <div key={prog.class_id} className="ac-note">
                          <strong>{prog.class_name}</strong> · Ngành {prog.major} ({prog.major_code}) · Tín chỉ công bố:{" "}
                          {fmt(prog.declared_credits)} (Chuẩn: {prog.sum_regular_credits}, Điều kiện #: {prog.sum_conditional_credits}) ·{" "}
                          {prog.course_count} dòng ({prog.unique_course_codes} mã duy nhất). Tổng tín chỉ CTĐT chưa đủ căn cứ xác nhận tốt nghiệp nếu chưa kiểm chứng quy chế.
                        </div>
                      ))}
                      {aggAnalytics?.reconciliations.map((rec, idx) => (
                        <div key={idx} className="ac-note">
                          Đối soát CTĐT ↔ Bảng điểm ↔ TKB: {rec.ctdt_unique_codes} mã CTĐT · {rec.transcript_unique_codes} mã đã có trên bảng điểm ·{" "}
                          {rec.retake_codes_matched_ctdt} mã học lại khớp CTĐT · {rec.timetable_matched_ctdt_codes.length} mã khớp TKB kỳ đồng bộ · {rec.note}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
              {studyView === "students" && (
                <div className="ac-box">
                  <header>
                    <h2>Tra cứu sinh viên (Theo phạm vi cấp quyền)</h2>
                  </header>
                  {studentState === "loading" && <p className="ac-note">Đang kiểm tra dữ liệu cá nhân được cấp quyền…</p>}
                  {(studentState === "denied" || studentState === "empty") && (
                    <p className="ac-note">
                      Hồ sơ từng sinh viên đang tạm đóng (cần phê duyệt quyền xử lý dữ liệu cá nhân ESSOFT_READ_APPROVED / dữ liệu đã đồng bộ).
                      Quyết định học vụ chi tiết toàn hệ thống cũng tạm đóng cho tới khi xác minh bộ lọc Khoa CNTT.
                    </p>
                  )}
                  {studentState === "ready" && (
                    <>
                      <div className="ac-tools ac-note">
                        <input
                          type="search"
                          aria-label="Tìm sinh viên"
                          placeholder="Tìm mã SV hoặc họ tên…"
                          value={studentQuery}
                          onChange={(e) => setStudentQuery(e.target.value)}
                        />
                        <select
                          aria-label="Trạng thái sinh viên"
                          value={studentStatus}
                          onChange={(e) => setStudentStatus(e.target.value)}
                        >
                          <option value="">Tất cả trạng thái</option>
                          {[...new Set((studentPayload?.details ?? []).map((s) => s.status).filter(Boolean))].map((st) => (
                            <option key={st} value={st!}>{st}</option>
                          ))}
                        </select>
                      </div>
                      <div className="ac-scroll" tabIndex={0} role="region" aria-label="Danh sách sinh viên">
                        <table>
                          <thead>
                            <tr>
                              <th>Mã SV</th>
                              <th>Họ tên</th>
                              <th>Lớp</th>
                              <th>Trạng thái</th>
                              <th>TBCTL H4</th>
                              <th>TC TL</th>
                              <th>Học lại</th>
                              <th>Thi lại</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleStudents.map((st) => (
                              <tr key={st.code}>
                                <th scope="row">
                                  <button onClick={() => setSelectedStudent(st)}>{st.code}</button>
                                </th>
                                <td className="text-left">{st.name}</td>
                                <td>{st.className ?? "—"}</td>
                                <td>{st.status ?? "Chưa khả dụng"}</td>
                                <td>{st.gpaCumulative4 ?? "N/A"}</td>
                                <td>{st.creditsAccumulated ?? "N/A"}</td>
                                <td>{st.retakeCount ?? "N/A"}</td>
                                <td>{st.reexamCount ?? "N/A"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {selectedStudent && (
                        <div className="ac-note">
                          <strong>Hồ sơ {selectedStudent.code} — {selectedStudent.name}</strong> · TBCTL H4: {selectedStudent.gpaCumulative4 ?? "N/A"} · TC TL:{" "}
                          {selectedStudent.creditsAccumulated ?? "N/A"} · HP nợ: {selectedStudent.failedCoursesCount ?? "N/A"} · Quyết định học vụ chi tiết: Tạm đóng chờ bộ lọc Khoa CNTT.
                          {selectedStudent.grades && selectedStudent.grades.length > 0 && (
                            <span> · Đã ghi nhận {selectedStudent.grades.length} học phần có điểm.</span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
          <div className="ac-box">
            <header>
              <h2>
                {overview
                  ? "Tổng hợp theo khóa"
                  : matrix
                    ? "Ma trận khóa và lớp"
                    : "Học vụ theo lớp"}{" "}
                <small>· {filtered.length} lớp</small>
              </h2>
              {matrix && (
                <div className="ac-tools">
                  <button onClick={() => setFlat(!flat)}>
                    {flat ? "Nhóm theo khóa" : "Danh sách lớp"}
                  </button>
                  {!flat && (
                    <button
                      onClick={() =>
                        expand(
                          groups.every((g) => expanded.includes(g.cohort))
                            ? []
                            : cohorts,
                        )
                      }
                    >
                      {groups.every((g) => expanded.includes(g.cohort))
                        ? "Thu gọn"
                        : "Mở tất cả"}
                    </button>
                  )}
                  <select
                    name="academic-columns"
                    aria-label="Nhóm cột"
                    value={columns}
                    onChange={(e) => setColumns(e.target.value)}
                  >
                    {[
                      "Mặc định",
                      "Quy mô",
                      "Trạng thái",
                      "Học vụ",
                      "Toàn bộ",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <select
                    name="academic-mode"
                    aria-label="Hiển thị trạng thái"
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    {["Số lượng", "Tỷ lệ", "Kết hợp"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <button
                    aria-pressed={density}
                    onClick={() => {
                      dense(!density);
                      localStorage.setItem(
                        "academic.dense",
                        density ? "0" : "1",
                      );
                    }}
                  >
                    {density ? "Hàng thoáng" : "Hàng gọn"}
                  </button>
                </div>
              )}
            </header>
            <div
              className="ac-scroll"
              tabIndex={0}
              role="region"
              aria-label="Bảng phân tích cuộn ngang"
            >
              <table className={density ? "compact" : ""}>
                <thead>
                  <tr>
                    <th rowSpan={2} scope="col">
                      <button onClick={() => sortBy("name")}>
                        {overview ? "Khóa" : "Khóa / Lớp"} <ArrowUpDown />
                      </button>
                    </th>
                    {parts.map(([name, keys]) => {
                      const n = visible.filter((k) =>
                        (keys as readonly Key[]).includes(k),
                      ).length;
                      return n ? (
                        <th key={name} scope="colgroup" colSpan={n}>
                          {name}
                        </th>
                      ) : null;
                    })}
                  </tr>
                  <tr>
                    {visible.map((k) => (
                      <th
                        key={k}
                        scope="col"
                        aria-sort={
                          sort === k
                            ? dir === 1
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          title={metric(k).formula}
                          onClick={() => sortBy(k)}
                        >
                          {label(k)} {sort === k ? (dir === 1 ? "↑" : "↓") : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(!matrix && !overview) || (matrix && flat)
                    ? [...filtered].sort(compare).map((r) => line(r))
                    : groups.flatMap((g) => [
                        line(g, g.items),
                        ...(matrix && expanded.includes(g.cohort)
                          ? g.items.map((r) => line(r))
                          : []),
                      ])}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Tổng · {filtered.length} lớp</th>
                    {visible.map((k) => cell(total, k))}
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="ac-note">
              * Tín chỉ nợ và số sinh viên vượt ngưỡng đều tạm tính. Chưa đủ căn
              cứ tính tỷ lệ cảnh báo chính thức.
              {gaps > 0 &&
                " Tổng học vụ chỉ cộng lớp có dữ liệu. N/A là chưa có dữ liệu."}
            </p>
          </div>
          {overview && (
            <>
              <div className="ac-box">
                <header>
                  <h2>So sánh cơ cấu hồ sơ</h2>
                  <button onClick={() => setRelative(!relative)}>
                    {relative ? "Hiện số lượng" : "Hiện tỷ lệ"}
                  </button>
                </header>
                {groups.map((g) => (
                  <button
                    key={g.cohort}
                    className="ac-plot"
                    aria-label={
                      "Mở " +
                      g.name +
                      " · " +
                      statuses
                        .map(
                          (k) =>
                            label(k) +
                            " " +
                            (relative ? pct(g[k], g.total) : fmt(g[k])),
                        )
                        .join(", ")
                    }
                    onClick={() => selectCohort(g.cohort)}
                  >
                    <span>{g.name}</span>
                    <Bar
                      row={g}
                      max={
                        relative
                          ? g.total
                          : Math.max(...groups.map((a) => a.total))
                      }
                    />
                    <b>{fmt(g.total)}</b>
                  </button>
                ))}
                <small>
                  Đọc cùng bảng theo khóa. Mỗi khóa có thời gian đào tạo khác
                  nhau. Số cuối dòng là tổng hồ sơ.
                </small>
              </div>
              <button
                className="ac-link"
                onClick={() => change({ tab: "study" })}
              >
                Học vụ → {fmt(total.repeat)} lượt học lại · {fmt(total.resit)}{" "}
                lượt thi lại · {fmt(total.debt)} TC nợ tạm tính ·{" "}
                {fmt(total.decisions)} quyết định có kỳ
              </button>
              <div className="ac-box">
                <header>
                  <h2>Tóm tắt thống kê tự động</h2>
                  <small>Quy tắc xác định · Không ML (ML_NOT_READY)</small>
                </header>
                <ul className="ac-note">
                  {summaryBullets.map((line, idx) => (
                    <li key={idx}>• {line}</li>
                  ))}
                </ul>
                {aggAnalytics && (
                  <div className="ac-note">
                    <strong>Phân bố GPA tích lũy (cắt ngang): </strong>
                    {aggAnalytics.gpaDistribution.map((b) => `${b.label}: ${b.count}`).join(" · ")}
                    <br />
                    <strong>Phân bố tín chỉ tích lũy: </strong>
                    {aggAnalytics.creditDistribution.map((b) => `${b.label}: ${b.count}`).join(" · ")}
                  </div>
                )}
              </div>
            </>
          )}
          <button
            aria-label="Chất lượng dữ liệu"
            className="ac-quality"
            onClick={() => open("quality")}
          >
            Chất lượng dữ liệu · {quality} · Toàn khoa có{" "}
            {fmt(invalidPeriods(snapshot))} quyết định thiếu kỳ hợp lệ →
          </button>
        </>
      )}
      <Sheet
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) {
            setPanel("");
            setMessage("");
            requestAnimationFrame(() =>
              trigger.current?.focus({ preventScroll: true }),
            );
          }
        }}
      >
        <SheetContent className="ac ac-sheet overflow-y-auto sm:max-w-2xl">
          <SheetTitle>
            {detail?.name ??
              (panel === "sync"
                ? "Đồng bộ"
                : panel === "quality"
                  ? "Chất lượng dữ liệu"
                  : "Định nghĩa chỉ số")}
          </SheetTitle>
          {detail && (
            <>
              <p>
                K{detail.cohort} · {fmt(detail.total)} hồ sơ
              </p>
              <Bar row={detail} max={detail.total} />
              <dl>
                {metrics.map((m) => (
                  <div key={m.key}>
                    <dt>{m.label}</dt>
                    <dd>{fmt(detail[m.key as Key])}</dd>
                  </div>
                ))}
              </dl>
              {!!detail.mismatch && (
                <p>
                  Nhập điểm có phát sinh vượt phạm vi hồ sơ QLSV. Cần đối soát.
                </p>
              )}
              <h2>Quyết định theo kỳ</h2>
              {!detail.decisions && <p>Không ghi nhận quyết định có kỳ.</p>}
              {snapshot.classes
                .find((c) => c.id_lop === detail.id)
                ?.decision_timeline.map((d, i) => (
                  <p key={i}>
                    {d.year} · HK {d.term} · {d.date || "Chưa rõ ngày"} ·{" "}
                    {d.label} × {fmt(d.count)}
                  </p>
                ))}
              <small>
                Bản tổng hợp không lưu tên, mã hoặc kết quả từng sinh viên. Tín
                chỉ nợ và vượt ngưỡng là tạm tính.
              </small>
              {(() => {
                const classCtdt = scopedCurriculums.find((c) => c.class_id === detail.id);
                const classAn = scopedAnalytics.find((a) => a.class_id === detail.id);
                return (
                  <>
                    {classCtdt && (
                      <>
                        <h2>CTĐT · {classCtdt.major} ({classCtdt.major_code})</h2>
                        <p>
                          Tín chỉ công bố: {fmt(classCtdt.declared_credits)} (Chuẩn {classCtdt.sum_regular_credits} + Điều kiện # {classCtdt.sum_conditional_credits}) ·{" "}
                          {classCtdt.course_count} học phần ({classCtdt.unique_course_codes} mã duy nhất). Chưa đủ căn cứ xác nhận tốt nghiệp nếu chưa kiểm chứng quy chế.
                        </p>
                      </>
                    )}
                    {classAn && (
                      <>
                        <h2>Phân bố bảng điểm &amp; TKB lớp</h2>
                        <p>
                          GPA: {Object.entries(classAn.gpa_distribution).map(([k, v]) => `${k}: ${v}`).join(" · ")}
                        </p>
                        <p>
                          Khớp TKB: {classAn.curriculum_reconciliation.timetable_matched_ctdt_codes.length} mã ·{" "}
                          {classAn.curriculum_reconciliation.note}
                        </p>
                      </>
                    )}
                    <h2>Sinh viên lớp {detail.name}</h2>
                    {studentState === "ready" ? (
                      visibleStudents.length ? (
                        <p>{visibleStudents.length} sinh viên trong phạm vi được cấp quyền.</p>
                      ) : (
                        <p>Chưa có danh sách sinh viên chi tiết cho lớp này trong scope hiện tại.</p>
                      )
                    ) : (
                      <p>Tạm đóng (cần phê duyệt ESSOFT_READ_APPROVED). Chi tiết quyết định toàn hệ thống tạm đóng khi chưa có bộ lọc Khoa CNTT.</p>
                    )}
                  </>
                );
              })()}
            </>
          )}
          {panel === "quality" && (
            <>
              <p>{quality}</p>
              <p>
                Toàn khoa có {fmt(invalidPeriods(snapshot))} quyết định thiếu kỳ
                hợp lệ. Hồ sơ thiếu mã được tính riêng nhưng không tra được lịch
                sử.
              </p>
              {filtered
                .filter((r) => r.missing || r.mismatch || r.repeat == null)
                .map((r) => (
                  <button
                    className="ac-link"
                    key={r.id}
                    onClick={() => setPanel(String(r.id))}
                  >
                    {r.name} · {r.missing > 0 && r.missing + " thiếu mã "}
                    {r.mismatch > 0 &&
                      r.total +
                        " hồ sơ / " +
                        (Number(r.repeat) + Number(r.resit)) +
                        " lượt học vụ"}
                    {r.repeat == null && "Thiếu chương trình đào tạo"}
                  </button>
                ))}
              <p>
                Không có dữ liệu từng lần học, kết quả thay thế hoặc công nhận
                để kiểm tra lại trùng lặp. Cặp mã sinh viên và mã học phần chỉ
                dùng để ước tính tín chỉ.
              </p>
            </>
          )}
          {panel === "definitions" &&
            metrics.map((m) => (
              <section key={m.key}>
                <h2>
                  {m.label} · {m.unit}
                </h2>
                <p>
                  {m.formula}. {m.limitation}.
                </p>
                <small>{m.source}</small>
              </section>
            ))}
          {panel === "sync" && (
            <>
              <p>
                Nguồn chụp {date(data.sourceAt)} · Đã lưu {date(data.syncedAt)}
              </p>
              <code>{data.hash}</code>
              <p>
                QLSV · {fmt(snapshot.summary.student_count)} hồ sơ /{" "}
                {all.length} lớp
              </p>
              <p>
                Nhập điểm · {fmt(sum(all).repeat)} học lại ·{" "}
                {fmt(sum(all).resit)} thi lại
              </p>
              <p>
                KLGD · {snapshot.teaching_load.length} dòng theo khoa và kỳ. Xem
                chi tiết trong Giờ giảng.
              </p>
              <div className="ac-tools">
                <Button disabled={busy} onClick={() => action("validate")}>
                  Kiểm tra
                </Button>
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() => action("dry-run")}
                >
                  Chạy thử
                </Button>
              </div>
              <p role="status">{message}</p>
              <p>
                Hai thao tác kiểm tra bản đã lưu. Đồng bộ nguồn, thử lại và tiếp
                tục từ điểm lưu do trình thu thập ESSoft thực hiện trên máy chủ.
              </p>
              <h2>Lịch sử bản đã lưu</h2>
              {data.history?.map((h) => (
                <button
                  key={h.hash}
                  className="ac-link"
                  onClick={() => {
                    change({ hash: h.hash });
                    setPanel("");
                  }}
                >
                  {date(h.sourceAt)} · {h.hash.slice(0, 12)}
                </button>
              ))}
              <button
                onClick={() => {
                  change({ hash: "" });
                  setPanel("");
                }}
              >
                Về bản hiện hành
              </button>
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
