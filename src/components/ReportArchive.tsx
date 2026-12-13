"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownUp,
  Download,
  FileSearch,
  GitCompareArrows,
  RefreshCw,
  Search,
} from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import "./report-archive.css";

type ReportType = "WEEKLY" | "MONTHLY" | "SEMESTER" | "ACADEMIC_YEAR" | "CUSTOM";
type ReportStatus = "DRAFT" | "FINALIZED" | "INCOMPLETE" | "SUPERSEDED";
type Metadata = Record<string, unknown>;
type ArchiveRow = {
  id: string;
  generatedAt: string;
  metadata: Metadata;
  type: ReportType;
  periodStart: string;
  periodEnd: string;
  status: ReportStatus;
  revision: number;
  supersedesReportId: string | null;
  snapshotIds?: string[];
  checksum: string | null;
};
type Detail = ArchiveRow & {
  scope: string;
  scopeVersion: string;
  sizeBytes: number | null;
  cohort: number | null;
  newerFinalizedRevision: { id: string; revision: number } | null;
};
type Props = { params: URLSearchParams; change: (value: Record<string, string>) => void; onCompare: (a: string, b: string, cohort: string) => void };
type SortKey = "periodStart" | "generatedAt" | "type" | "status" | "studentCount";

const groupTabs: { key: "ALL" | ReportType; title: string }[] = [
  { key: "ALL", title: "Tất cả" },
  { key: "WEEKLY", title: "Tuần" },
  { key: "MONTHLY", title: "Tháng" },
  { key: "SEMESTER", title: "Học kỳ" },
  { key: "ACADEMIC_YEAR", title: "Năm học" },
];
const typeNames: Record<ReportType, string> = {
  WEEKLY: "Tuần",
  MONTHLY: "Tháng",
  SEMESTER: "Học kỳ",
  ACADEMIC_YEAR: "Năm học",
  CUSTOM: "Khoảng tùy chọn",
};
const statusNames: Record<ReportStatus, string> = {
  DRAFT: "Bản nháp",
  FINALIZED: "Đã chốt",
  INCOMPLETE: "Chưa đủ dữ liệu",
  SUPERSEDED: "Đã có bản mới",
};
const record = (value: unknown): Metadata =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Metadata
    : {};
const text = (value: unknown) => typeof value === "string" ? value : "";
const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const idsOf = (item: ArchiveRow | Detail) =>
  Array.isArray(item.metadata.snapshotIds)
    ? item.metadata.snapshotIds.filter((id): id is string => typeof id === "string" && /^[0-9a-f]{64}$/.test(id))
    : Array.isArray(item.snapshotIds)
      ? item.snapshotIds.filter((id): id is string => typeof id === "string" && /^[0-9a-f]{64}$/.test(id))
      : [];
const dateLabel = (date: string) => {
  if (!date) return "N/A";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "N/A" : new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(parsed);
};
const localDateTime = (date: string) => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "N/A" : new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
  }).format(parsed);
};
const displayPeriod = (item: ArchiveRow) =>
  item.periodStart === item.periodEnd
    ? dateLabel(item.periodStart)
    : `${dateLabel(item.periodStart)} – ${dateLabel(item.periodEnd)}`;
const searchable = (value: string) => value.toLocaleLowerCase("vi-VN").normalize("NFD").replace(/[\u0300-\u036f\s_-]/g, "").replaceAll("đ", "d");
const num = (value: number | null) => value == null ? "N/A" : value.toLocaleString("vi-VN");
const actualDates = (item: ArchiveRow) => {
  const periods = Array.isArray(item.metadata.periods) ? item.metadata.periods.map(record) : [];
  const stamps = periods.flatMap((period) => {
    const obs = record(period.obs);
    return text(obs.at) ? [text(obs.at)] : [];
  });
  if (!stamps.length) return "Chưa có snapshot";
  const first = dateLabel(stamps[0]);
  const last = dateLabel(stamps.at(-1) ?? "");
  return stamps.length > 1 && first !== last ? `${first} – ${last}` : first;
};
const metadataNumber = (item: ArchiveRow, key: string) => count(item.metadata[key]);
const academicYearOf = (item: ArchiveRow) => text(record(item.metadata.calendar).year).trim();
function todayInVietnam() {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function validCreateRange(type: "WEEKLY" | "MONTHLY" | "CUSTOM", start: string, end: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start || end >= today) return false;
  if (type === "WEEKLY") {
    const date = new Date(`${start}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 6);
    return date.getUTCDay() === 0 && date.toISOString().slice(0, 10) === end && new Date(`${start}T00:00:00Z`).getUTCDay() === 1;
  }
  if (type === "MONTHLY") {
    const next = new Date(`${start.slice(0, 7)}-01T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    next.setUTCDate(0);
    return start.endsWith("-01") && next.toISOString().slice(0, 10) === end;
  }
  return true;
}

export default function ReportArchive({ params, change, onCompare }: Props) {
  const type = params.get("archiveType") || "ALL";
  const year = params.get("archiveYear") || "";
  const academicYearParam = params.get("archiveAcademicYear") || "";
  const search = params.get("archiveQ") || "";
  const sort = (params.get("archiveSort") || "generatedAt") as SortKey;
  const direction = params.get("archiveDir") === "asc" ? 1 : -1;
  const cursor = params.get("archiveCursor") || "";
  const [items, setItems] = useState<ArchiveRow[]>([]);
  const [nextCursor, setNextCursor] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Detail>();
  const [detailError, setDetailError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createMessage, setCreateMessage] = useState("");
  const [createError, setCreateError] = useState("");
  const [createType, setCreateType] = useState<"WEEKLY" | "MONTHLY" | "CUSTOM">("MONTHLY");
  const now = todayInVietnam();
  const monthStart = `${now.slice(0, 7)}-01`;
  const yesterdayDate = new Date(`${now}T00:00:00.000Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);
  const previousMonthEndDate = new Date(`${monthStart}T00:00:00.000Z`);
  previousMonthEndDate.setUTCDate(0);
  const previousMonthEnd = previousMonthEndDate.toISOString().slice(0, 10);
  const [createStart, setCreateStart] = useState(`${previousMonthEnd.slice(0, 7)}-01`);
  const [createEnd, setCreateEnd] = useState(previousMonthEnd);

  const listUrl = useMemo(() => {
    const query = new URLSearchParams({ limit: "50" });
    if (type !== "ALL") query.set("type", type);
    if (year) query.set("year", year);
    if (cursor) query.set("cursor", cursor);
    return `/essoft/reports?${query}`;
  }, [type, year, cursor]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    if (!cursor) setItems([]);
    apiFetch<{ reports: ArchiveRow[]; nextCursor: string | null }>(listUrl, {
      signal: controller.signal,
      cache: "no-store",
    }).then((result) => {
      if (controller.signal.aborted) return;
      setItems((existing) => {
        if (!cursor) return result.reports;
        const known = new Set(existing.map((item) => item.id));
        return [...existing, ...result.reports.filter((item) => !known.has(item.id))];
      });
      setNextCursor(result.nextCursor || "");
    }).catch((cause) => {
      if (controller.signal.aborted) return;
      setError(cause instanceof ApiError && cause.status === 403
        ? "Không có quyền xem kho báo cáo trong phiên này."
        : "Không tải được kho báo cáo. Hãy thử lại sau khi kiểm tra phiên.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [listUrl, cursor, reload]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(undefined);
      return;
    }
    const controller = new AbortController();
    setDetail(undefined);
    setDetailError("");
    setDetailLoading(true);
    apiFetch<{ report: Detail }>(`/essoft/reports/${encodeURIComponent(selectedId)}`, {
      signal: controller.signal,
      cache: "no-store",
    }).then((result) => {
      if (!controller.signal.aborted) setDetail(result.report);
    }).catch(() => {
      if (!controller.signal.aborted) setDetailError("Không mở được báo cáo. Hãy tải lại danh sách và thử lại.");
    }).finally(() => {
      if (!controller.signal.aborted) setDetailLoading(false);
    });
    return () => controller.abort();
  }, [selectedId]);

  const yearOptions = useMemo(() => {
    const years = new Set(items.map((item) => item.periodStart.slice(0, 4)).filter((value) => /^\d{4}$/.test(value)));
    if (year) years.add(year);
    return [...years].sort((a, b) => b.localeCompare(a));
  }, [items, year]);
  const academicYearOptions = useMemo(() => [...new Set(items.map(academicYearOf).filter(Boolean))]
    .sort((a, b) => b.localeCompare(a, "vi", { numeric: true })), [items]);
  const academicYear = academicYearOptions.includes(academicYearParam) ? academicYearParam : "";

  useEffect(() => {
    if (!loading && !error && academicYearParam && !academicYearOptions.includes(academicYearParam)) {
      change({ archiveAcademicYear: "" });
    }
  }, [academicYearOptions, academicYearParam, change, error, loading]);

  const visible = useMemo(() => {
    const query = searchable(search.trim());
    const filtered = items.filter((item) => (!academicYear || academicYearOf(item) === academicYear) && (!query || searchable([
      typeNames[item.type], displayPeriod(item), item.id, String(item.revision),
      text(item.metadata.reportName), text(item.metadata.calendarName), academicYearOf(item),
    ].join(" ")).includes(query)));
    return filtered.sort((a, b) => {
      let value = 0;
      if (sort === "periodStart" || sort === "generatedAt") value = String(a[sort]).localeCompare(String(b[sort]));
      else if (sort === "type") value = typeNames[a.type].localeCompare(typeNames[b.type], "vi");
      else if (sort === "status") value = statusNames[a.status].localeCompare(statusNames[b.status], "vi");
      else value = (metadataNumber(a, "studentCount") ?? -1) - (metadataNumber(b, "studentCount") ?? -1);
      return direction * value;
    });
  }, [items, search, sort, direction, academicYear]);

  function filterChange(values: Record<string, string>) {
    change({ archiveCursor: "", ...values });
  }
  function retry() {
    setReload((value) => value + 1);
    change({ archiveCursor: "" });
    if (cursor) setItems([]);
  }
  function sortBy(key: SortKey) {
    change({
      archiveSort: key,
      archiveDir: sort === key && direction === -1 ? "asc" : "desc",
    });
  }
  async function createReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setCreateError("");
    setCreateMessage("");
    try {
      const result = await apiFetch<{ id: string; revision: number; status: ReportStatus; qualityNotes?: string[] }>("/essoft/reports", {
        method: "POST",
        headers: { "X-Academic-Report": "1" },
        body: JSON.stringify({ type: createType, periodStart: createStart, periodEnd: createEnd }),
      });
      setCreateMessage(`${statusNames[result.status]} · phiên bản ${result.revision}. Báo cáo được tạo từ snapshot đã lưu.`);
      setCreateOpen(false);
      setSelectedId(result.id);
      change({ archiveType: createType === "CUSTOM" ? "ALL" : createType, archiveCursor: "", archiveYear: "", archiveAcademicYear: "", archiveQ: "" });
      if (result.qualityNotes?.length) setCreateMessage(`${statusNames[result.status]} · ${result.qualityNotes.join("; ")}`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "REPORT_INPUT_SUPERSEDED") {
        setCreateError("Báo cáo này đã được thay thế bằng phiên bản mới hơn. Hãy tạo lại từ dữ liệu hiện hành.");
      } else {
        setCreateError(cause instanceof ApiError && cause.status === 403
          ? "Phiên hiện tại không được phép tạo báo cáo."
          : "Không tạo được báo cáo từ dữ liệu hiện có. Chưa có tệp nào được chốt.");
      }
    } finally {
      setCreating(false);
    }
  }

  const details = detail?.metadata ?? {};
  const replacement = detail?.newerFinalizedRevision;
  const snapshotIds = detail ? idsOf(detail) : [];
  const classCount = detail ? metadataNumber(detail, "classCount") : null;
  const studentCount = detail ? metadataNumber(detail, "studentCount") : null;
  const notes = Array.isArray(details.dataQualityNotes) ? details.dataQualityNotes.filter((note): note is string => typeof note === "string") : [];
  const sourceHashes = Array.isArray(details.snapshotContentHashes) ? details.snapshotContentHashes.filter((hash): hash is string => typeof hash === "string") : [];
  function compareSnapshots(a: string, b: string, cohort: string) {
    setSelectedId("");
    onCompare(a, b, cohort);
  }

  return (
    <section className="ac-box at-archive" aria-labelledby="at-archive-title">
      <header className="at-archive-heading">
        <div>
          <h2 id="at-archive-title">Kho báo cáo</h2>
          <p>Bản báo cáo và tệp Excel được gắn với các snapshot đã lưu; dữ liệu hiện tại không thay đổi nội dung đã chốt.</p>
        </div>
        <Button variant="outline" onClick={() => { setCreateOpen((open) => !open); setCreateError(""); }} aria-expanded={createOpen}>
          {createOpen ? "Đóng lập báo cáo" : "Lập báo cáo"}
        </Button>
      </header>

      {createOpen && (
        <form className="at-archive-create" onSubmit={createReport}>
          <label>Loại báo cáo
            <select value={createType} onChange={(event) => setCreateType(event.target.value as typeof createType)}>
              <option value="WEEKLY">Tuần</option>
              <option value="MONTHLY">Tháng</option>
              <option value="CUSTOM">Khoảng tùy chọn</option>
            </select>
          </label>
          <label>Từ ngày
            <Input type="date" required value={createStart} max={yesterday} onChange={(event) => setCreateStart(event.target.value)} />
          </label>
          <label>Đến ngày
            <Input type="date" required value={createEnd} max={yesterday} min={createStart} onChange={(event) => setCreateEnd(event.target.value)} />
          </label>
          <Button type="submit" disabled={creating || !validCreateRange(createType, createStart, createEnd, now)}>
            {creating ? "Đang tạo…" : "Tạo từ lịch sử đã lưu"}
          </Button>
          <p className="at-archive-help">Chọn kỳ đã kết thúc. Tuần cần đủ thứ Hai–Chủ nhật; tháng cần đủ tháng. Học kỳ/năm học chỉ lập khi lịch chính thức đã xác minh.</p>
          {createError && <p role="alert" className="at-archive-error">{createError}</p>}
        </form>
      )}
      {createMessage && <p className="at-archive-feedback" role="status">{createMessage}</p>}

      <nav className="at-archive-groups" role="tablist" aria-label="Nhóm báo cáo">
        {groupTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            aria-pressed={type === tab.key}
            onClick={() => filterChange({ archiveType: tab.key === "ALL" ? "" : tab.key })}
          >{tab.title}</button>
        ))}
      </nav>

      <div className="at-archive-filters">
        <label className="at-archive-search">
          <span>Tìm trong báo cáo đã tải</span>
          <span className="at-archive-search-input"><Search aria-hidden="true" /><Input type="search" value={search} placeholder="Tên kỳ, mã báo cáo…" onChange={(event) => change({ archiveQ: event.target.value })} /></span>
        </label>
        <label>Năm bắt đầu kỳ
          <select value={year} onChange={(event) => filterChange({ archiveYear: event.target.value })}>
            <option value="">Tất cả năm bắt đầu kỳ</option>
            {yearOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        <label>Năm học trong báo cáo đã tải
          <select value={academicYear} disabled={academicYearOptions.length === 0} onChange={(event) => change({ archiveAcademicYear: event.target.value })}>
            <option value="">Tất cả năm học đã tải</option>
            {academicYearOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        <span className="at-archive-result-count" aria-live="polite">{loading ? "Đang tải danh mục…" : `${visible.length.toLocaleString("vi-VN")} báo cáo đã tải`}</span>
      </div>

      {error ? (
        <div className="at-archive-state" role="alert">
          <p>{error}</p>
          <Button variant="outline" onClick={retry}><RefreshCw aria-hidden="true" data-icon="inline-start" />Thử tải lại</Button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className="at-archive-loading" role="status" aria-label="Đang tải kho báo cáo">
          <span>Đang tải báo cáo…</span>
          {[1, 2, 3].map((row) => <Skeleton key={row} className="at-archive-skeleton" />)}
        </div>
      ) : visible.length === 0 ? (
        <div className="at-archive-state" role="status">
          <FileSearch aria-hidden="true" />
          <strong>{search ? "Không tìm thấy báo cáo phù hợp" : "Chưa có báo cáo trong nhóm này"}</strong>
          <p>{search ? "Thử mã báo cáo khác hoặc xóa nội dung tìm kiếm." : "Kho không tạo dữ liệu mẫu. Báo cáo sẽ xuất hiện khi kỳ có dữ liệu đạt điều kiện lưu."}</p>
          {search && <Button variant="outline" onClick={() => change({ archiveQ: "" })}>Xóa tìm kiếm</Button>}
        </div>
      ) : (
        <>
          <div className="at-archive-table-scroll" role="region" aria-label="Danh sách báo cáo" tabIndex={0}>
            <Table className="compact at-archive-table">
              <TableHeader>
                <TableRow>
                  <TableHead aria-sort={sort === "type" ? (direction === 1 ? "ascending" : "descending") : "none"}><button type="button" onClick={() => sortBy("type")} aria-label="Sắp xếp theo tên báo cáo">Tên báo cáo <ArrowDownUp aria-hidden="true" /></button></TableHead>
                  <TableHead aria-sort={sort === "periodStart" ? (direction === 1 ? "ascending" : "descending") : "none"}><button type="button" onClick={() => sortBy("periodStart")}>Kỳ báo cáo <ArrowDownUp aria-hidden="true" /></button></TableHead>
                  <TableHead>Ngày dữ liệu thực tế</TableHead>
                  <TableHead>Số lớp</TableHead>
                  <TableHead aria-sort={sort === "studentCount" ? (direction === 1 ? "ascending" : "descending") : "none"}><button type="button" onClick={() => sortBy("studentCount")}>Tổng hồ sơ <ArrowDownUp aria-hidden="true" /></button></TableHead>
                  <TableHead aria-sort={sort === "status" ? (direction === 1 ? "ascending" : "descending") : "none"}><button type="button" onClick={() => sortBy("status")}>Trạng thái dữ liệu <ArrowDownUp aria-hidden="true" /></button></TableHead>
                  <TableHead aria-sort={sort === "generatedAt" ? (direction === 1 ? "ascending" : "descending") : "none"}><button type="button" onClick={() => sortBy("generatedAt")}>Ngày tạo <ArrowDownUp aria-hidden="true" /></button></TableHead>
                  <TableHead>Phiên bản</TableHead>
                  <TableHead>Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((item) => {
                  const ids = idsOf(item);
                  const downloadable = item.status === "FINALIZED" || item.status === "SUPERSEDED";
                  return (
                    <TableRow key={item.id}>
                      <TableHead scope="row">
                        <button type="button" className="at-archive-report-name" onClick={() => setSelectedId(item.id)}>
                          {text(item.metadata.reportName) || `${typeNames[item.type]} · ${displayPeriod(item)}`}
                        </button>
                        <small>{item.id.slice(0, 8)}…</small>
                      </TableHead>
                      <TableCell>{displayPeriod(item)}</TableCell>
                      <TableCell>{actualDates(item)}</TableCell>
                      <TableCell>{num(metadataNumber(item, "classCount"))}</TableCell>
                      <TableCell>{num(metadataNumber(item, "studentCount"))}</TableCell>
                      <TableCell><span className="at-archive-status" data-status={item.status}>{statusNames[item.status] ?? "Chưa xác định"}</span></TableCell>
                      <TableCell>{localDateTime(item.generatedAt)}</TableCell>
                      <TableCell>R{item.revision}</TableCell>
                      <TableCell>
                        <span className="at-archive-actions">
                          <Button variant="outline" size="sm" onClick={() => setSelectedId(item.id)}>Xem</Button>
                          <Button variant="ghost" size="icon-sm" aria-label="Xem biến động theo snapshot đã chốt" title="Xem biến động" disabled={ids.length < 2} onClick={() => compareSnapshots(ids[0], ids.at(-1)!, String(item.metadata.cohort ?? ""))}><GitCompareArrows aria-hidden="true" /></Button>
                          <Button variant="ghost" size="icon-sm" aria-label="Tải tệp Excel đã chốt" title={downloadable ? "Tải Excel" : "Chỉ bản đã chốt mới có tệp"} disabled={!downloadable} onClick={() => { window.location.assign(`/api/v1/essoft/reports/${encodeURIComponent(item.id)}/artifact`); }}><Download aria-hidden="true" /></Button>
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {nextCursor && <div className="at-archive-pagination"><Button variant="outline" disabled={loading} onClick={() => change({ archiveCursor: nextCursor })}>{loading ? "Đang tải…" : "Tải thêm báo cáo"}</Button></div>}
        </>
      )}

      <Sheet open={!!selectedId} onOpenChange={(open) => { if (!open) setSelectedId(""); }}>
        <SheetContent className="ac ac-sheet at-archive-sheet overflow-y-auto sm:max-w-2xl">
          <SheetTitle>{detail ? `${typeNames[detail.type]} · ${displayPeriod(detail)}` : "Chi tiết báo cáo"}</SheetTitle>
          {detailLoading && <div className="at-archive-loading" role="status"><span>Đang tải chi tiết…</span><Skeleton className="at-archive-skeleton" /><Skeleton className="at-archive-skeleton" /></div>}
          {detailError && <p role="alert" className="at-archive-error">{detailError}</p>}
          {detail && (
            <div className="at-archive-detail">
              <p>Phiên bản R{detail.revision} <span className="at-archive-status" data-status={detail.status}>{statusNames[detail.status]}</span></p>
              <dl>
                <div><dt>Kỳ báo cáo</dt><dd>{displayPeriod(detail)}</dd></div>
                <div><dt>Ngày tạo (VN)</dt><dd>{localDateTime(detail.generatedAt)}</dd></div>
                <div><dt>Ngày dữ liệu thực tế</dt><dd>{actualDates(detail)}</dd></div>
                <div><dt>Phạm vi</dt><dd>{detail.scope} · {detail.scopeVersion}{detail.cohort ? ` · K${detail.cohort}` : ""}</dd></div>
                <div><dt>Lớp</dt><dd>{num(classCount)}</dd></div>
                <div><dt>Tổng hồ sơ</dt><dd>{num(studentCount)}</dd></div>
                <div><dt>Snapshot</dt><dd>{snapshotIds.length ? `${snapshotIds.length} mốc đã ghim` : "Chưa có snapshot"}</dd></div>
                <div><dt>Phiên bản công thức</dt><dd>{text(details.metricCalculationVersion) || "N/A"}</dd></div>
                <div><dt>Mẫu Excel</dt><dd>{text(details.templateVersion) || "N/A"}</dd></div>
                <div><dt>SHA-256 tệp</dt><dd className="at-archive-hash">{detail.checksum || "Chưa có tệp đã chốt"}</dd></div>
              </dl>
              {detail.supersedesReportId && <p className="at-archive-feedback">Bản hiệu chỉnh thay thế <button type="button" className="at-archive-link" onClick={() => setSelectedId(detail.supersedesReportId!)}>{detail.supersedesReportId.slice(0, 12)}… · mở phiên bản trước</button></p>}
              {replacement && <p className="at-archive-feedback">Có bản hiệu chỉnh R{replacement.revision}: <button type="button" className="at-archive-link" onClick={() => setSelectedId(replacement.id)}>Mở phiên bản mới hơn</button></p>}
              {notes.length > 0 && <div className="at-archive-quality"><strong>Ghi chú chất lượng dữ liệu</strong><ul>{notes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul></div>}
              <div className="at-archive-source">
                <h3>Nguồn snapshot đã ghim</h3>
                {snapshotIds.length ? snapshotIds.map((id, index) => (
                  <div key={id}>
                    <span>Mốc {index ? "B" : "A"} · {id.slice(0, 12)}…</span>
                    <code>{id}</code>
                    {sourceHashes[index] && <small>SHA-256 nội dung: <code>{sourceHashes[index]}</code></small>}
                  </div>
                )) : <p>Chưa có snapshot nguồn được lưu.</p>}
              </div>
              <div className="at-archive-detail-actions">
                <Button disabled={snapshotIds.length < 2} onClick={() => compareSnapshots(snapshotIds[0], snapshotIds.at(-1)!, String(detail.cohort ?? ""))}><GitCompareArrows aria-hidden="true" data-icon="inline-start" />Xem biến động đã ghim</Button>
                {(detail.status === "FINALIZED" || detail.status === "SUPERSEDED") && <Button variant="outline" onClick={() => window.location.assign(`/api/v1/essoft/reports/${encodeURIComponent(detail.id)}/artifact`)}><Download aria-hidden="true" data-icon="inline-start" />Tải Excel gốc</Button>}
                {detail.supersedesReportId && <Button variant="ghost" onClick={() => setSelectedId(detail.supersedesReportId!)}><FileSearch aria-hidden="true" data-icon="inline-start" />Xem phiên bản trước</Button>}
              </div>
              {detail.status === "DRAFT" && <p className="at-archive-help">Bản nháp chưa chốt; chưa có tệp Excel bất biến để tải.</p>}
              {detail.status === "INCOMPLETE" && <p className="at-archive-help">Thiếu dữ liệu hoặc chất lượng chưa đạt; không tính biến động giả và không chốt tệp.</p>}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
