"use client";
import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { Button } from "./ui/button";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import {
  reference,
  keys,
  modes,
  unit,
  label,
  comparison,
  scoped,
  members,
  rate,
  stamp,
  day,
  value,
  type Key,
  type Mode,
  type Point,
  type Trend,
} from "@/lib/academic-periods";
import type { Row } from "@/lib/academic";
import ReportArchive from "./ReportArchive";
import "./trends.css";

const fmt = (v: number | null, signed = false) =>
  v == null
    ? "N/A"
    : v.toLocaleString("vi-VN", {
        maximumFractionDigits: 2,
        signDisplay: signed ? "exceptZero" : "auto",
      });
const offsetDays = (value: number | null) =>
  value == null ? "N/A" : `${value > 0 ? "+" : ""}${value.toLocaleString("vi-VN")} ngày`;
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f\s_-]/g, "")
    .replaceAll("đ", "d");
const missing: Point = {
  label: "Chưa có kỳ trước",
  rows: [],
  obs: null,
  invalid: null,
  start: "",
  end: "",
  open: false,
};
const styles = ["var(--ink)", "var(--at-contrast)"];
function Line({
  points,
  k,
  mini = false,
  second,
}: {
  points: Point[];
  k: Key;
  mini?: boolean;
  second?: Key;
}) {
  const series = second ? [k, second] : [k];
  const nums = series.flatMap((key) =>
    points.map((p) => value(p.rows, key)).filter((x): x is number => x != null),
  );
  const max = Math.max(1, ...nums),
    height = mini ? 32 : 150;
  const width = mini ? 98 : Math.max(550, points.length * 96);
  const position = (i: number) =>
    points.length === 1
      ? width / 2
      : (mini ? 4 : 51) +
        (i * (width - (mini ? 8 : 102))) / (points.length - 1);
  const x = (i: number) => (position(i) / width) * 100 + "%";
  const y = (n: number) =>
    height - (mini ? 5 : 26) - (n / max) * (height - (mini ? 10 : 52));
  const segments = points.some(
    (p, i) => i > 0 && !comparison(points[i - 1], p, k).reason,
  );
  if (mini && !segments) return <span>N/A</span>;
  return (
    <svg
      role="img"
      aria-label={
        label(k) + ", " + points.map((p) => fmt(value(p.rows, k))).join(", ")
      }
      width={width}
      height={height}
    >
      {!mini &&
        [0, 0.5, 1].map((r) => (
          <line
            key={r}
            x1="0"
            x2="100%"
            y1={y(r * max)}
            y2={y(r * max)}
            stroke="#dae2ed"
          />
        ))}
      {series.map((key, j) =>
        points.map((p, i) => {
          const n = value(p.rows, key),
            last = i ? value(points[i - 1].rows, key) : null;
          const text =
            p.label +
            ", " +
            stamp(p.obs?.at) +
            ", " +
            label(key) +
            " " +
            fmt(n) +
            " " +
            unit(key);
          return (
            <g key={j + "-" + i} fill={styles[j]}>
              {!mini && !j && (
                <text fontSize="12" y={height - 4} x={x(i)} textAnchor="middle">
                  {p.label.match(/^\d{2}\/\d{4}$/)
                    ? p.label
                    : p.obs
                      ? day(p.obs.at).split("-").reverse().join("/")
                      : p.start
                        ? p.start.slice(8) + "/" + p.start.slice(5, 7)
                        : p.label}
                </text>
              )}
              {n == null ? (
                !mini &&
                !j && (
                  <text
                    fontSize="12"
                    y={height / 2}
                    x={x(i)}
                    textAnchor="middle"
                  >
                    N/A
                  </text>
                )
              ) : (
                <>
                  {last != null &&
                    !comparison(points[i - 1], p, key).reason && (
                      <line
                        x1={x(i - 1)}
                        y1={y(last)}
                        x2={x(i)}
                        y2={y(n)}
                        stroke={styles[j]}
                        strokeWidth="2"
                        strokeDasharray={j ? "5 4" : undefined}
                      />
                    )}
                  <circle
                    cx={x(i)}
                    cy={y(n)}
                    r={mini ? 2 : 4}
                    tabIndex={mini ? undefined : 0}
                    aria-label={text}
                  >
                    <title>{text}</title>
                  </circle>
                  {!mini && !j && (
                    <text
                      x={x(i)}
                      textAnchor="middle"
                      y={y(n) - 9}
                      fontSize="13"
                    >
                      {fmt(n)}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        }),
      )}
    </svg>
  );
}
function Timeline({
  points,
  k,
  second,
}: {
  points: Point[];
  k: Key;
  second?: Key;
}) {
  return (
    <>
      <div
        className="at-chart"
        role="region"
        tabIndex={0}
        aria-label="Đồ thị theo kỳ"
      >
        <Line points={points} k={k} second={second} />
      </div>
      <div
        className="ac-scroll"
        tabIndex={0}
        role="region"
        aria-label="Giá trị theo kỳ"
      >
        <table className="compact">
          <thead>
            <tr>
              <th>Kỳ quan sát</th>
              <th>Bản chụp thực tế (VN)</th>
              <th>
                {label(k)} ({unit(k)})
              </th>
              {second && <th>{label(second)}</th>}
              <th>Nguồn cập nhật</th>
              <th>Phiên bản KPI</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={i}>
                <th>
                  {p.label}
                  {p.open ? " (đang diễn ra)" : ""}
                </th>
                <td title={p.obs?.id}>
                  {p.obs ? stamp(p.obs.at) : "Thiếu bản chụp"}
                </td>
                <td>{fmt(value(p.rows, k))}</td>
                {second && <td>{fmt(value(p.rows, second))}</td>}
                <td>{stamp(p.obs?.sourceUpdatedAt)}</td>
                <td>{p.obs?.version || "N/A"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
type Change = (v: Record<string, string>) => void;
export default function AcademicTrends({
  params,
  change,
}: {
  params: URLSearchParams;
  change: Change;
}) {
  const get = (s: string) => params.get(s) || "";
  const mode = (
    Object.hasOwn(modes, get("period")) ? get("period") : "MONTHLY"
  ) as Mode;
  const k = keys.find((x) => x === get("metric")) || "active";
  const second = keys.find(
    (x) => x === get("second") && x !== k && unit(x) === unit(k),
  );
  const [data, setData] = useState<Trend>(),
    [error, setError] = useState(""),
    [report, setReport] = useState(""),
    [busy, setBusy] = useState(false);
  const [expanded, expand] = useState<number[]>([]),
    [sort, order] = useState(0),
    [panel, open] = useState<Row>();
  const term = mode === "SEMESTER" || mode === "ACADEMIC_YEAR",
    pair = mode === "SNAPSHOT_COMPARE";
  const query = new URLSearchParams({ period: mode });
  for (const key of ["from", "to", "cohort", "term", "prior", "a", "b", "preset"])
    if (get(key)) query.set(key, get(key));
  const url = "/essoft/trends?" + query;
  useEffect(() => {
    const c = new AbortController();
    setError("");
    setData(undefined);
    setReport("");
    open(undefined);
    apiFetch<Trend>(url, { signal: c.signal, cache: "no-store" })
      .then((x) => {
        if (!c.signal.aborted) setData(x);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(
            e instanceof ApiError && e.status === 400
              ? "Kiểm tra thứ tự mốc A, B và khoảng thời gian (tối đa 93 kỳ)."
              : "Không tải được lịch sử. Kiểm tra phiên và quyền truy cập.",
          );
      });
    return () => c.abort();
  }, [url]);
  const today = day(data?.generated || new Date().toISOString());
  const shortcuts: Record<string, Record<string, string>> = {
    "Tuần này so với tuần trước": {
      period: "WEEKLY",
      preset: "THIS_WEEK",
    },
    "Tuần vừa kết thúc so với tuần liền trước": {
      period: "WEEKLY",
      preset: "LAST_COMPLETE_WEEK",
    },
    "Tháng này so với tháng trước": {
      period: "MONTHLY",
      preset: "THIS_MONTH",
    },
    "Tháng vừa kết thúc so với tháng liền trước": {
      period: "MONTHLY",
      preset: "LAST_COMPLETE_MONTH",
    },
    "Đầu tháng đến hiện tại": { period: "CUSTOM_RANGE", preset: "MONTH_TO_DATE" },
    ...(data?.calendar.some((entry) => entry.verified)
      ? {
          "Đầu học kỳ đến hiện tại": { period: "SEMESTER", preset: "SEMESTER_TO_DATE" },
          "Học kỳ trước": { period: "SEMESTER", preset: "PRIOR_SEMESTER" },
        }
      : {}),
    "Hai snapshot tùy chọn": { period: "SNAPSHOT_COMPARE" },
  };
  function period(p: Record<string, string>) {
    change({ from: "", to: "", term: "", prior: "", a: "", b: "", preset: "", ...p });
  }
  function overridePeriod(p: Record<string, string>) {
    change({ preset: "", ...p });
  }
  function overrideDate(key: "from" | "to", value: string) {
    const displayedFrom = get("from") || data?.points[0]?.start || "";
    const displayedTo = get("to") || data?.points.at(-1)?.end || "";
    change({
      preset: "",
      from: key === "from" ? value : displayedFrom,
      to: key === "to" ? value : displayedTo > today ? today : displayedTo,
    });
  }
  const toolbar = (
    <div className="ac-tools at-controls">
      <label>
        Chu kỳ
        <select
          name="period"
          value={mode}
          onChange={(e) => period({ period: e.target.value })}
        >
          {Object.entries(modes).map(([code, text]) => (
            <option key={code} value={code}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <label>
        Chọn nhanh
        <select
          name="quick"
          value=""
          onChange={(e) => period(shortcuts[e.target.value] || {})}
        >
          <option disabled value="">
            Chọn khoảng…
          </option>
          {Object.keys(shortcuts).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {term && (
        <label>
          Lịch đào tạo
          <select
            name="term"
            value={get("term")}
            onChange={(e) => overridePeriod({ term: e.target.value, prior: "" })}
          >
            <option value="">Tự chọn, chưa xác minh</option>
            {data?.calendar.map((c) => (
              <option key={c.year + c.code} value={c.year + "/" + c.code}>
                {c.name}, {c.year} {c.verified ? "✓" : "chưa xác minh"}
              </option>
            ))}
          </select>
        </label>
      )}
      {term && get("term") ? (
        <button
          disabled={
            !get("prior") &&
            (!data ||
              data.calendar.findIndex(
                (c) => c.year + "/" + c.code === get("term"),
              ) < 1)
          }
          aria-pressed={!!get("prior")}
          onClick={() => overridePeriod({ prior: get("prior") ? "" : "1" })}
        >
          So với cuối kỳ trước
        </button>
      ) : pair ? (
        ["a", "b"].map((key, i) => (
          <label key={key}>
            Bản {key.toUpperCase()}
            <select
              name={key}
              value={get(key)}
              onChange={(e) => overridePeriod({ [key]: e.target.value })}
            >
              <option value="">{i ? "Mới nhất" : "Liền trước B"}</option>
              {data?.catalog.map((o) => (
                <option key={o.id} value={o.id}>
                  {stamp(o.at)}, {o.id.slice(0, 7)}
                </option>
              ))}
            </select>
          </label>
        ))
      ) : (
        ["from", "to"].map((key, i) => (
          <label key={key}>
            {i ? "Đến ngày" : "Từ ngày"}
            <input
              name={key}
              type="date"
              max={today}
              value={
                get(key) ||
                (i ? data?.points.at(-1)?.end : data?.points[0]?.start) ||
                ""
              }
              onChange={(e) => overrideDate(key as "from" | "to", e.target.value)}
            />
          </label>
        ))
      )}
      <label>
        Chỉ số
        <select
          name="metric"
          value={k}
          onChange={(e) => change({ metric: e.target.value, second: "" })}
        >
          {keys.map((key) => (
            <option key={key} value={key}>
              {label(key)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
  if (!data)
    return (
      <>
        {toolbar}
        {error ? (
          <p role="alert">
            {error}{" "}
            <button onClick={() => period({ period: "MONTHLY" })}>
              Về sáu tháng gần nhất
            </button>
          </p>
        ) : (
          <p role="status">Đang đọc lịch sử…</p>
        )}
      </>
    );
  // Match once across the range so a rename cannot silently drop one side.
  const match = normalize(get("q"));
  const selectedIds = new Set(
    data.points.flatMap((p) =>
      p.rows.filter((r) => normalize(r.name).includes(match)).map((r) => r.id),
    ),
  );
  const points = scoped(
    data.points,
    (r) =>
      (!get("cohort") || r.cohort === Number(get("cohort"))) &&
      (!get("class") || r.id === Number(get("class"))) &&
      selectedIds.has(r.id),
  );
  const classes = members(points),
    groups = [...new Set(classes.map((r) => r.cohort))];
  const a = reference(points, mode) || missing,
    b = points.at(-1)!;
  const cmp = (accept: (r: Row) => boolean) =>
    comparison(...(scoped([a, b], accept) as [Point, Point]), k);
  const summary = comparison(a, b, k);
  const items = classes.map((r) => ({ r, c: cmp((x) => x.id === r.id) }));
  const ranked = items
    .filter(({ c }) => c.delta != null && c.delta !== 0)
    .sort((a, b) => b.c.delta! - a.c.delta!);
  const largest = Math.max(...ranked.map((v) => Math.abs(v.c.delta!)), 1);
  const scale = Math.max(
    ...points.flatMap((p) => p.rows.map((r) => value([r], k) ?? 0)),
    1,
  );
  async function download() {
    if (!data) return;
    setBusy(true);
    setReport("");
    try {
      const { historicalExcel } = await import("@/lib/historical-excel");
      const meta = await apiFetch<{ id: string; generated: string }>(url, {
        method: "POST",
        headers: { "X-Academic-Report": "1" },
        body: JSON.stringify({
          metric: k,
          ids: points.map((p) => p.obs?.id ?? null),
          classes: classes.map((r) => r.id),
        }),
      });
      await historicalExcel(points, k, meta, mode);
      setReport("Đã tạo báo cáo " + meta.id);
    } catch {
      setReport(
        "Không tạo được báo cáo. Tải lại lịch sử để đối chiếu bản mới nhất.",
      );
    } finally {
      setBusy(false);
    }
  }

  function compareArchive(aId: string, bId: string, cohort: string) {
    change({
      period: "SNAPSHOT_COMPARE",
      from: "",
      to: "",
      term: "",
      prior: "",
      preset: "",
      class: "",
      q: "",
      a: aId,
      b: bId,
      cohort,
    });
  }

  function line(
    title: string,
    rs: Point[],
    c: ReturnType<typeof comparison>,
    group?: number,
    r?: Row,
  ) {
    const on = group && expanded.includes(group);
    return (
      <tr key={r?.id ?? title} className={group ? "ac-sub" : ""}>
        <th>
          {r ? (
            <button onClick={() => open(r)}>{title}</button>
          ) : group ? (
            <button
              aria-expanded={!!on}
              onClick={() =>
                expand(
                  on
                    ? expanded.filter((x) => x !== group)
                    : [...expanded, group],
                )
              }
            >
              {on ? "−" : "+"} {title}
            </button>
          ) : (
            title
          )}
        </th>
        <td>{fmt(c.previous)}</td>
        <td>{fmt(c.current)}</td>
        <td>
          {fmt(c.delta, true)}
          {c.delta != null && (
            <i
              style={{
                width: Math.min(100, (100 * Math.abs(c.delta)) / largest) + "%",
                background: "var(--ink)",
              }}
            />
          )}
        </td>
        <td>
          {c.previous === 0 && c.delta != null && c.delta > 0
            ? "Mới xuất hiện"
            : c.relative == null
              ? "N/A"
              : fmt(c.relative, true) + "%"}
        </td>
        <td>{c.coverage}</td>
        <td>
          {c.reason ||
            (rs.some((p) => p.rows.some((row) => row.mismatch || row.missing))
              ? "Cần đối soát"
              : "Đủ")}
        </td>
        <td>
          <Line k={k} points={rs} mini />
        </td>
      </tr>
    );
  }
  return (
    <>
      {toolbar}
      <div className="ac-box at-summary">
        <header>
          <h2>
            {a.label} đến {b.label}
          </h2>
          <Button disabled={!classes.length || busy} onClick={download}>
            {busy ? "Đang tạo…" : "Xuất Excel biến động"}
          </Button>
        </header>
        <p>
          {stamp(a.obs?.at)} so với {stamp(b.obs?.at)} (VN), {classes.length} lớp
          {b.open ? ", kỳ đang diễn ra" : ""}
        </p>
        {term && (
          <div className="ac-note at-calendar-boundaries" aria-label="Độ lệch biên kỳ theo lịch">
            {data.calendarBoundaries.length ? data.calendarBoundaries.map((boundary) => {
              const source = data.calendar.find(
                (entry) => entry.year === boundary.year && entry.code === boundary.code && entry.cohort === boundary.cohort,
              );
              return (
                <p key={`${boundary.year}/${boundary.code}/${boundary.cohort ?? "all"}`}>
                  {boundary.year} · {boundary.code} · kỳ theo lịch {boundary.scheduledStart} – {boundary.scheduledEnd}.
                  {" "}Snapshot đầu thực tế {boundary.actualFirstSnapshot ?? "N/A"} (lệch {offsetDays(boundary.startOffsetDays)}),
                  {" "}snapshot cuối thực tế {boundary.actualLastSnapshot ?? "N/A"} (lệch {offsetDays(boundary.endOffsetDays)}).
                  {" "}{boundary.verified ? "Đã xác minh" : "Chưa xác minh"} · {source?.source ?? "Chưa có nguồn lịch"}.
                  {" "}Số quan sát đầu và cuối không phải sự kiện phát sinh.
                </p>
              );
            }) : (
              <p>
                {b.start} đến {b.end}.{" "}
                {(() => {
                  const source = data.calendar.find((c) => c.year + "/" + c.code === get("term"));
                  return `${source?.verified ? "Đã xác minh" : "Chưa xác minh"} · ${source?.source ?? "Chưa có nguồn lịch"}`;
                })()}
                . Số quan sát đầu và cuối trong kỳ không phải sự kiện phát sinh.
              </p>
            )}
          </div>
        )}
        {summary.reason && (
          <p role="status">
            {summary.reason}. Không tính biến động khi chưa đủ dữ liệu đối
            chiếu.
          </p>
        )}
        {report && <p role="status">{report}</p>}
        {data.attempts.length > 0 && (
          <p>
            Lần thu thập thiếu hoặc lỗi gần nhất: {" "}
            {stamp(data.attempts[0].endedAt)}. Đã loại khỏi chuỗi.
          </p>
        )}
      </div>
      <div className="ac-kpis at-kpis">
        {Array.from(
          new Set<Key>([
            k,
            "total",
            "active",
            "leave",
            "withdrawn",
            "graduated",
            "debt",
          ]),
        )
          .slice(0, 5)
          .map((key) => {
            const c = comparison(a, b, key);
            return (
              <button
                key={key}
                aria-pressed={key === k}
                onClick={() => change({ metric: key, second: "" })}
              >
                {label(key)}
                <strong>
                  {fmt(c.current)}
                  {rate(key) && c.current != null ? "%" : ""}
                </strong>
                <small>
                  Trước {fmt(c.previous)}; Δ {fmt(c.delta, true)}
                  {rate(key) ? " đpt" : ""}
                  <br />
                  Tương đối{" "}
                  {c.relative == null ? "N/A" : fmt(c.relative, true) + "%"}
                </small>
              </button>
            );
          })}
      </div>
      <section className="ac-box">
        <header>
          <h2>
            Diễn biến: {label(k)} ({unit(k)})
          </h2>
          <select
            name="second"
            aria-label="Đường đối chiếu"
            value={second || ""}
            onChange={(e) => change({ second: e.target.value })}
          >
            <option value="">Thêm chuỗi cùng đơn vị</option>
            {keys
              .filter((x) => x !== k && unit(x) === unit(k))
              .map((x) => (
                <option key={x} value={x}>
                  Nét đứt: {label(x)}
                </option>
              ))}
          </select>
        </header>
        <Timeline points={points} k={k} second={second} />
        <p className="ac-note">
          N/A là thiếu dữ liệu. Chênh lệch ròng không cho biết số sự kiện mới.
          Tín chỉ nợ và ngưỡng đều tạm tính.
        </p>
      </section>
      {classes.length === 0 ? (
        <p role="status">Không có lớp phù hợp trong các kỳ này.</p>
      ) : (
        <>
          <section className="ac-box">
            <header>
              <h2>Biến động theo khóa và lớp ({unit(k)})</h2>
              <div className="ac-tools">
                <button onClick={() => expand(expanded.length ? [] : groups)}>
                  {expanded.length ? "Thu tất cả" : "Mở tất cả"}
                </button>
                <button
                  onClick={() => {
                    order(sort === 1 ? -1 : 1);
                    expand(groups);
                  }}
                >
                  Sắp theo chênh lệch{" "}
                  {sort === 1 ? "giảm dần" : sort === -1 ? "tăng dần" : ""}
                </button>
              </div>
            </header>
            <div
              className="ac-scroll"
              tabIndex={0}
              role="region"
              aria-label="Ma trận biến động"
            >
              <table className="compact">
                <thead>
                  <tr>
                    <th rowSpan={2}>Khóa / lớp</th>
                    <th colSpan={2}>{label(k)}</th>
                    <th colSpan={2}>Thay đổi ròng</th>
                    <th colSpan={2}>Đối soát</th>
                    <th rowSpan={2}>Xu hướng</th>
                  </tr>
                  <tr>
                    <th>Kỳ đối chiếu</th>
                    <th>Kỳ hiện tại</th>
                    <th>{rate(k) ? "Điểm %" : "Chênh lệch"}</th>
                    <th>Tương đối</th>
                    <th>Độ phủ lớp</th>
                    <th>Chất lượng</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.flatMap((g) => {
                    const belongs = (r: Row) => r.cohort === g;
                    const children = items
                      .filter((x) => belongs(x.r))
                      .sort((x, y) =>
                        !sort
                          ? 0
                          : x.c.delta == null || y.c.delta == null
                            ? Number(x.c.delta == null) -
                              Number(y.c.delta == null)
                            : sort * (y.c.delta - x.c.delta),
                      );
                    return [
                      line("K" + g, scoped(points, belongs), cmp(belongs), g),
                      ...(expanded.includes(g)
                        ? children.map(({ r, c }) =>
                            line(
                              r.name,
                              scoped(points, (x) => x.id === r.id),
                              c,
                              undefined,
                              r,
                            ),
                          )
                        : []),
                    ];
                  })}
                </tbody>
                <tfoot>{line("Tổng", points, summary)}</tfoot>
              </table>
            </div>
            <p className="ac-note">
              Độ phủ tính theo số lớp có chỉ số trên tổng lớp mỗi mốc. Tổng học
              vụ chỉ cộng lớp có dữ liệu. Đường nhỏ dùng thang riêng từng hàng.
            </p>
          </section>
          {ranked.length > 0 && (
            <section className="ac-box">
              <header>
                <h2>Biến động lớn nhất ({rate(k) ? "điểm %" : unit(k)})</h2>
              </header>
              {[
                ...ranked.filter((x) => x.c.delta! > 0).slice(0, 5),
                ...ranked.filter((x) => x.c.delta! < 0).slice(-5),
              ].map(({ r, c }) => (
                <button
                  key={r.id}
                  className="ac-plot at-rank"
                  onClick={() => open(r)}
                >
                  <span>{r.name}</span>
                  <span>
                    <i
                      style={{
                        left: 50 + Math.min(0, (50 * c.delta!) / largest) + "%",
                        width: (50 * Math.abs(c.delta!)) / largest + "%",
                      }}
                    />
                  </span>
                  <b>
                    {fmt(c.delta, true)},{" "}
                    {c.relative == null ? "N/A" : fmt(c.relative, true) + "%"}
                  </b>
                </button>
              ))}
            </section>
          )}
          {["MONTHLY", "WEEKLY"].includes(mode) && (
            <section className="ac-box">
              <header>
                <h2>
                  Lớp theo {modes[mode].toLowerCase()}: {label(k)}
                </h2>
                <small>
                  Đậm dần từ 0 đến {fmt(scale)} {unit(k)}. N/A là thiếu dữ liệu.
                </small>
              </header>
              <div
                className="ac-scroll"
                role="region"
                tabIndex={0}
                aria-label="Bảng nhiệt"
              >
                <table className="compact">
                  <thead>
                    <tr>
                      <th>Lớp</th>
                      {points.map((p, i) => (
                        <th key={i}>{p.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {classes.map((r) => (
                      <tr key={r.id}>
                        <th>
                          <button onClick={() => open(r)}>{r.name}</button>
                        </th>
                        {points.map((p, i) => {
                          const v = value(
                            p.rows.filter((x) => x.id === r.id),
                            k,
                          );
                          return (
                            <td
                              key={i}
                              title={stamp(p.obs?.at)}
                              style={{
                                background:
                                  v == null
                                    ? "var(--at-empty)"
                                    : "rgba(35,61,139," +
                                      (v / scale) * 0.28 +
                                      ")",
                              }}
                            >
                              {fmt(v)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
      <ReportArchive params={params} change={change} onCompare={compareArchive} />
      <Sheet
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) open(undefined);
        }}
      >
        <SheetContent className="ac ac-sheet overflow-y-auto sm:max-w-2xl">
          <SheetTitle>
            {panel?.name}: {label(k)}
          </SheetTitle>
          {panel && (
            <Timeline k={k} points={scoped(points, (r) => r.id === panel.id)} />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
