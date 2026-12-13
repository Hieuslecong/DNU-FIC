import { execFile } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { promisify } from "util";
import ExcelJS from "exceljs";

const execFileAsync = promisify(execFile);

export interface DetectedCnttLecturerSurvey {
  stt: number;
  employee_code: string;
  full_name: string;
  employment_type: "Cơ hữu" | "Thỉnh giảng";
  m1_status: "VERIFIED_M1" | "VISITING";
  response_count: number;
  average_score: number;
  rating: string;
  student_feedback: string | null;
}

export interface DetectedInstitutionalFeedback {
  strengths: string[];
  proposals: Array<{ stt: number; content: string; note: string | null }>;
}

export interface DetectedPdfSurveyPreview {
  kind: "PDF_SURVEY_REPORT";
  is_cntt_document: true;
  file_name: string;
  detected_title: string;
  detected_semester_label: string | null;
  page_count: number;
  cntt_section_pages: {
    bang2a_start: number | null;
    bang2b_count: number;
    bang2c_start: number | null;
    bang2c_end: number | null;
  };
  appendix1: {
    k15: number;
    k16: number;
    k17: number;
    k18: number;
    k19: number;
    completed_total: number;
    pending_total: number;
    response_rate_percent: number;
  } | null;
  appendix2: {
    total_lecturers: number;
    excellent_count: number;
    excellent_pct: number | null;
    good_count: number;
    good_pct: number | null;
    fair_count: number;
    fair_pct: number | null;
    average_count: number;
    poor_count: number;
  } | null;
  lecturers: DetectedCnttLecturerSurvey[];
  institutional_feedback: DetectedInstitutionalFeedback;
}

export interface DetectedXlsxRowPreview {
  row_no: number;
  sheet_name: string;
  course_code: string | null;
  course_name: string | null;
  section_code: string | null;
  lecturer_code: string | null;
  lecturer_name: string | null;
  department_raw: string | null;
  m1_raw: string | null;
  planned_periods: number | null;
}

export interface DetectedXlsxPreview {
  kind: "XLSX_TKB" | "XLSX_FACULTY_M1";
  is_cntt_document: true;
  file_name: string;
  sheet_names: string[];
  total_rows_scanned: number;
  cntt_rows_count: number;
  skipped_other_dept_count: number;
  detected_semester_label: string | null;
  sample_rows: DetectedXlsxRowPreview[];
  all_cntt_rows: DetectedXlsxRowPreview[];
}

export interface RejectedDocumentPreview {
  is_cntt_document: false;
  code: "NOT_CNTT_DOCUMENT" | "UNSUPPORTED_FORMAT" | "PARSE_ERROR";
  file_name: string;
  reason: string;
  detected_departments?: string[];
}

export type CnttDocumentDetectionResult =
  | DetectedPdfSurveyPreview
  | DetectedXlsxPreview
  | RejectedDocumentPreview;

function normalizeViText(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isCnttDepartmentLabel(text: string): boolean {
  const n = normalizeViText(text).toLowerCase();
  return (
    n.includes("công nghệ thông tin") ||
    n === "cntt" ||
    /\bkhoa\s+cntt\b/i.test(n)
  );
}

interface TsvWord {
  page: number;
  flow: number;
  blk: number;
  line: number;
  left: number;
  top: number;
  width: number;
  height: number;
  text: string;
}

function parseTsvWords(tsvOutput: string): TsvWord[] {
  const words: TsvWord[] = [];
  const lines = tsvOutput.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split("\t");
    if (cols[0] !== "5" || cols.length < 12) continue;
    const text = cols.slice(11).join("\t").trim();
    if (!text) continue;
    words.push({
      page: Number(cols[1]),
      flow: Number(cols[2]),
      blk: Number(cols[3]),
      line: Number(cols[4]),
      left: Number(cols[6]),
      top: Number(cols[7]),
      width: Number(cols[8]),
      height: Number(cols[9]),
      text,
    });
  }
  return words;
}

interface YLineGroup {
  top: number;
  text: string;
  minLeft: number;
}

function groupWordsIntoYLines(words: TsvWord[], yTolerance = 6): YLineGroup[] {
  if (words.length === 0) return [];
  const sorted = [...words].sort((a, b) => a.top - b.top || a.left - b.left);
  const groups: Array<{ top: number; items: TsvWord[] }> = [];

  for (const w of sorted) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(w.top - last.top) <= yTolerance) {
      last.items.push(w);
    } else {
      groups.push({ top: w.top, items: [w] });
    }
  }

  return groups.map((g) => {
    g.items.sort((a, b) => a.left - b.left);
    return {
      top: g.top,
      text: normalizeViText(g.items.map((x) => x.text).join(" ")),
      minLeft: Math.min(...g.items.map((x) => x.left)),
    };
  });
}

function formatFeedbackLines(lines: string[]): string | null {
  const cleaned = lines.map((l) => normalizeViText(l)).filter(Boolean);
  if (cleaned.length === 0) return null;

  const bullets: string[] = [];
  for (const line of cleaned) {
    if (line.startsWith("-") || line.startsWith("•")) {
      bullets.push(line);
    } else if (bullets.length > 0) {
      bullets[bullets.length - 1] = `${bullets[bullets.length - 1]} ${line}`;
    } else {
      bullets.push(line);
    }
  }
  return bullets.join("\n").trim() || null;
}

function parseAppendix1(pageTexts: string[]): DetectedPdfSurveyPreview["appendix1"] {
  const scopeText = pageTexts.slice(0, 4).join("\n");
  const lines = scopeText.split(/\r?\n/);
  for (const line of lines) {
    const n = normalizeViText(line);
    if (/^\d+\.\s*Công nghệ thông tin\b/i.test(n)) {
      const nums = n.match(/\d+/g)?.slice(1).map(Number) ?? [];
      if (nums.length >= 12) {
        const [k15, k16, k17, k18, k19, completed, , , , , , pending] = nums;
        const total = completed + pending;
        return {
          k15,
          k16,
          k17,
          k18,
          k19,
          completed_total: completed,
          pending_total: pending,
          response_rate_percent: total > 0 ? Math.round((completed / total) * 10000) / 100 : 0,
        };
      }
    }
  }
  return null;
}

function parseAppendix2(pageTexts: string[]): DetectedPdfSurveyPreview["appendix2"] {
  const startIdx = pageTexts.findIndex((p) => /PHỤ\s+LỤC\s+2\b/i.test(p));
  const scopeText =
    startIdx >= 0 ? pageTexts.slice(startIdx, startIdx + 3).join("\n") : pageTexts.slice(2, 6).join("\n");
  const lines = scopeText.split(/\r?\n/);
  for (const line of lines) {
    const n = normalizeViText(line);
    if (/^\d+\.\s*(?:Khoa\s+)?Công nghệ thông tin\b/i.test(n)) {
      const tail = n.replace(/^\d+\.\s*(?:Khoa\s+)?Công nghệ thông tin\s*/i, "");
      const tokens = tail.split(/\s+/);
      const ints = tokens.filter((t) => /^\d+$/.test(t)).map(Number);
      const decimals = tokens.filter((t) => /^\d+\.\d+$/.test(t)).map(Number);
      if (ints.length >= 5) {
        return {
          total_lecturers: ints[0] ?? 0,
          excellent_count: ints[1] ?? 0,
          good_count: ints[2] ?? 0,
          fair_count: ints[3] ?? 0,
          average_count: ints[4] ?? 0,
          poor_count: ints[5] ?? 0,
          excellent_pct: decimals[0] ?? null,
          good_pct: decimals[1] ?? null,
          fair_pct: decimals[2] ?? null,
        };
      }
    }
  }
  return null;
}

/**
 * Partitions page feedback lines across sorted lecturer code anchors using exact
 * vertical-centering geometry: in table cells, `code_i.top ≈ (firstLineTop + lastLineTop) / 2`.
 */
function assignPageFeedbackLines(
  lines: YLineGroup[],
  codeTops: Array<{ code: string; top: number }>,
  hasPrevPageSpillCandidate: boolean
): { spillLines: string[]; assigned: Map<string, string[]> } {
  const assigned = new Map<string, string[]>();
  for (const c of codeTops) assigned.set(c.code, []);
  if (lines.length === 0 || codeTops.length === 0) {
    return { spillLines: [], assigned };
  }

  const m = lines.length;
  const k = codeTops.length;
  // Minimum spill lines k0 in [0..m-k] before code 0
  const maxSpill = hasPrevPageSpillCandidate ? Math.max(0, m - k) : 0;

  let bestCost = Number.POSITIVE_INFINITY;
  let bestSpillEnd = 0;
  let bestSplits: number[] = [];

  for (let s0 = 0; s0 <= maxSpill; s0++) {
    // Only consider spill boundary where first line of row 0 starts cleanly or isn't far above code 0
    if (s0 > 0 && lines[s0] && codeTops[0].top - lines[s0].top > 70) continue;

    // DP: dp[i][endIdx] = min cost to assign codes 0..i to lines s0..endIdx-1
    const INF = 1e12;
    const dp: number[][] = Array.from({ length: k }, () => new Array<number>(m + 1).fill(INF));
    const parent: number[][] = Array.from({ length: k }, () => new Array<number>(m + 1).fill(-1));

    for (let end = s0 + 1; end <= m - (k - 1); end++) {
      const firstTop = lines[s0].top;
      const lastTop = lines[end - 1].top;
      if (firstTop > codeTops[0].top + 6 || lastTop < codeTops[0].top - 6) continue;
      const mid = (firstTop + lastTop) / 2;
      const bulletBonus = lines[s0].text.startsWith("-") ? 0 : 8;
      dp[0][end] = Math.abs(codeTops[0].top - mid) + bulletBonus;
      parent[0][end] = s0;
    }

    for (let i = 1; i < k; i++) {
      for (let start = s0 + i; start <= m - (k - i); start++) {
        if (dp[i - 1][start] >= INF) continue;
        // Prefer starting each non-spilled row on a bullet or distinct cell line
        const isBulletOrStart = lines[start].text.startsWith("-") || /^(Không ý kiến|Tốt)$/i.test(lines[start].text);
        const startPenalty = isBulletOrStart ? 0 : 25;

        for (let end = start + 1; end <= m - (k - 1 - i); end++) {
          const firstTop = lines[start].top;
          const lastTop = lines[end - 1].top;
          if (firstTop > codeTops[i].top + 6 || lastTop < codeTops[i].top - 6) continue;
          const mid = (firstTop + lastTop) / 2;
          const cost = dp[i - 1][start] + Math.abs(codeTops[i].top - mid) + startPenalty;
          if (cost < dp[i][end]) {
            dp[i][end] = cost;
            parent[i][end] = start;
          }
        }
      }
    }

    // Also add slight preference for s0 when first line above codeTops[0] is far above its symmetric mirror
    const totalCost = dp[k - 1][m] + (s0 > 0 ? 0.5 : 0);
    if (totalCost < bestCost) {
      bestCost = totalCost;
      bestSpillEnd = s0;
      const splits = new Array<number>(k + 1);
      splits[k] = m;
      let curEnd = m;
      for (let i = k - 1; i >= 0; i--) {
        const st = parent[i][curEnd];
        splits[i] = st;
        curEnd = st;
      }
      bestSplits = splits;
    }
  }

  if (bestCost >= 1e11 || bestSplits.length !== k + 1) {
    // Nearest-code fallback
    for (const fl of lines) {
      let best = codeTops[0];
      let bestD = Math.abs(fl.top - best.top);
      for (const c of codeTops) {
        const d = Math.abs(fl.top - c.top);
        if (d < bestD) {
          best = c;
          bestD = d;
        }
      }
      assigned.get(best.code)?.push(fl.text);
    }
    return { spillLines: [], assigned };
  }

  const spillLines = lines.slice(0, bestSpillEnd).map((l) => l.text);
  for (let i = 0; i < k; i++) {
    assigned.set(
      codeTops[i].code,
      lines.slice(bestSplits[i], bestSplits[i + 1]).map((l) => l.text)
    );
  }
  return { spillLines, assigned };
}

function parseBang2ASection(
  pageTexts: string[]
): { lecturers: DetectedCnttLecturerSurvey[]; startPage: number | null; bang2bCount: number } {
  const lecturers: DetectedCnttLecturerSurvey[] = [];
  let startPage: number | null = null;
  let bang2bCount = 0;
  let inCntt = false;
  let inBang2A = false;
  let inBang2B = false;

  for (let pIdx = 0; pIdx < pageTexts.length; pIdx++) {
    const pageText = pageTexts[pIdx] ?? "";
    const lines = pageText.split(/\r?\n/);

    for (const rawLine of lines) {
      const line = normalizeViText(rawLine);
      if (!line) continue;

      if (/^(?:\d+\.\s*)?KHOA\s+CÔNG\s+NGHỆ\s+THÔNG\s+TIN\b/i.test(line)) {
        inCntt = true;
        if (startPage === null) startPage = pIdx + 1;
        continue;
      }

      if (inCntt && /^(?:\d+\.\s*)?KHOA\s+/i.test(line) && !isCnttDepartmentLabel(line)) {
        inCntt = false;
        inBang2A = false;
        inBang2B = false;
        break;
      }

      if (inCntt && /VIỆN\s+/i.test(line) && /^\d+\./.test(line)) {
        inCntt = false;
        inBang2A = false;
        inBang2B = false;
        break;
      }

      if (!inCntt) continue;

      if (/BẢNG\s+2A\b/i.test(line)) {
        inBang2A = true;
        inBang2B = false;
        continue;
      }
      if (/BẢNG\s+2B\b/i.test(line)) {
        inBang2A = false;
        inBang2B = true;
        continue;
      }
      if (/BẢNG\s+2C\b/i.test(line)) {
        inBang2A = false;
        inBang2B = false;
        continue;
      }

      if (inBang2A) {
        // Format: 1. 88802174 Đỗ Quang Thơ Cơ hữu 391 4.70 Xuất sắc
        const m = line.match(
          /^(\d+)\.\s+(888\d{5})\s+(.+?)\s+(Cơ hữu|Thỉnh giảng)\s+(\d+)\s+(\d+(?:[.,]\d+)?)\s+(Xuất sắc|Giỏi|Khá|Trung bình|Yếu)$/i
        );
        if (m) {
          const empType = m[4].toLowerCase().includes("thỉnh") ? "Thỉnh giảng" : "Cơ hữu";
          lecturers.push({
            stt: Number(m[1]),
            employee_code: m[2],
            full_name: normalizeViText(m[3]),
            employment_type: empType,
            m1_status: empType === "Thỉnh giảng" ? "VISITING" : "VERIFIED_M1",
            response_count: Number(m[5]),
            average_score: Number(m[6].replace(",", ".")),
            rating: normalizeViText(m[7]),
            student_feedback: null,
          });
        }
      } else if (inBang2B) {
        if (/^\d+\.\s+/.test(line)) {
          bang2bCount += 1;
        }
      }
    }
  }

  return { lecturers, startPage, bang2bCount };
}

function parseBang2CInstitutionalFeedback(pageTexts: string[], startPageIdx: number, endPageIdx: number): DetectedInstitutionalFeedback {
  const strengths: string[] = [];
  const proposals: Array<{ stt: number; content: string; note: string | null }> = [];
  const scope = pageTexts.slice(startPageIdx, endPageIdx + 1).join("\n");
  const idx = scope.search(/b\)\s*Góp ý về nhà trường/i);
  if (idx === -1) return { strengths, proposals };

  const section = scope.slice(idx);
  const lines = section.split(/\r?\n/);
  let mode: "NONE" | "STRENGTHS" | "PROPOSALS" = "NONE";
  let currentProposal: { stt: number; lines: string[]; note: string | null } | null = null;

  const flushProposal = () => {
    if (currentProposal) {
      proposals.push({
        stt: currentProposal.stt,
        content: normalizeViText(currentProposal.lines.join(" ")),
        note: currentProposal.note,
      });
      currentProposal = null;
    }
  };

  for (const raw of lines) {
    const n = normalizeViText(raw);
    if (!n || /^STT\s+/i.test(n) || /^\d{1,3}$/.test(n)) continue;
    if (/^\d+\.\s*KHOA\s+/i.test(n) && !isCnttDepartmentLabel(n)) break;
    if (/^Ưu điểm$/i.test(n)) {
      flushProposal();
      mode = "STRENGTHS";
      continue;
    }
    if (/^Ý kiến đề xuất$/i.test(n)) {
      mode = "PROPOSALS";
      continue;
    }

    if (mode === "STRENGTHS") {
      const m = n.match(/^\d+\.\s+(.+)$/);
      if (m) strengths.push(normalizeViText(m[1]));
      else if (strengths.length > 0) strengths[strengths.length - 1] += ` ${n}`;
    } else if (mode === "PROPOSALS") {
      // Split out trailing department note column when separated by wide spacing
      const cols = raw.trim().split(/\s{4,}/);
      const sttMatch = n.match(/^(\d+)\.\s+(.+)$/);
      if (sttMatch) {
        flushProposal();
        let textPart = sttMatch[2];
        let note: string | null = null;
        if (cols.length >= 2) {
          const lastCol = normalizeViText(cols[cols.length - 1]);
          if (/^(Trung tâm|Phòng|Khoa|Ban|Viện)\b/i.test(lastCol)) {
            note = lastCol;
            textPart = normalizeViText(cols.slice(0, -1).join(" ")).replace(/^\d+\.\s*/, "");
          }
        }
        currentProposal = { stt: Number(sttMatch[1]), lines: [textPart], note };
      } else if (currentProposal) {
        let linePart = n;
        if (cols.length >= 2) {
          const lastCol = normalizeViText(cols[cols.length - 1]);
          if (/^(Trung tâm|Phòng|Khoa|Ban|Viện)\b/i.test(lastCol)) {
            currentProposal.note = lastCol;
            linePart = normalizeViText(cols.slice(0, -1).join(" "));
          }
        }
        if (linePart) currentProposal.lines.push(linePart);
      }
    }
  }
  flushProposal();
  return { strengths, proposals };
}

export async function detectCnttDocumentFromBuffer(
  buffer: Buffer,
  fileName: string
): Promise<CnttDocumentDetectionResult> {
  const lowerName = fileName.toLowerCase();

  if (lowerName.endsWith(".pdf")) {
    const tmpFile = path.join(os.tmpdir(), `dnu-detect-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
    try {
      await fs.writeFile(tmpFile, buffer);
      const { stdout: layoutOut } = await execFileAsync("pdftotext", ["-layout", tmpFile, "-"], {
        maxBuffer: 40 * 1024 * 1024,
      });

      const pageTexts = layoutOut.split("\f");
      const firstPageText = normalizeViText(pageTexts.slice(0, 3).join(" "));
      const titleMatch = firstPageText.match(/(PHỤ LỤC[\s\S]{0,120}?(?:NH\s*\d{4}\s*[-–]\s*\d{4}|HỌC KỲ[^\s]{0,30}))/i);
      const detectedTitle = titleMatch ? normalizeViText(titleMatch[1]) : "Báo cáo khảo sát hoạt động giảng dạy (PDF)";
      const semMatch = layoutOut.slice(0, 8000).match(/(HK\s*\d\s*[-–]?\s*NH\s*\d{4}\s*[-–]\s*\d{4})/i);

      const { lecturers, startPage, bang2bCount } = parseBang2ASection(pageTexts);
      if (lecturers.length === 0) {
        const foundDepts: string[] = [];
        for (const pg of pageTexts.slice(0, 45)) {
          const matches = pg.match(/\d+\.\s*KHOA\s+[^\n\r]{3,60}/gi);
          if (matches) {
            for (const m of matches) {
              const nm = normalizeViText(m);
              if (!foundDepts.includes(nm)) foundDepts.push(nm);
            }
          }
        }
        return {
          is_cntt_document: false,
          code: "NOT_CNTT_DOCUMENT",
          file_name: fileName,
          reason:
            "Không tìm thấy mục dữ liệu 'KHOA CÔNG NGHỆ THÔNG TIN' (Bảng 2A/2C) trong tài liệu PDF này.",
          detected_departments: foundDepts.slice(0, 8),
        };
      }

      // Locate Bảng 2C page span for CNTT
      let bang2cStartIdx = -1;
      let bang2cEndIdx = -1;
      const searchFrom = Math.max(0, (startPage ?? 1) - 1);
      for (let i = searchFrom; i < pageTexts.length; i++) {
        const txt = pageTexts[i] ?? "";
        if (bang2cStartIdx === -1 && /BẢNG\s+2C\b/i.test(txt)) {
          bang2cStartIdx = i;
        }
        if (bang2cStartIdx !== -1) {
          if (i > bang2cStartIdx && /\n\s*(?:\d+\.\s*)?KHOA\s+(?!CÔNG\s+NGHỆ\s+THÔNG\s+TIN)/i.test(txt)) {
            bang2cEndIdx = i - 1;
            break;
          }
          if (/b\)\s*Góp ý về nhà trường/i.test(txt)) {
            bang2cEndIdx = i;
            break;
          }
          bang2cEndIdx = i;
        }
      }

      if (bang2cStartIdx !== -1 && bang2cEndIdx >= bang2cStartIdx) {
        // Parse Bảng 2C exact coordinates using TSV only for those few CNTT pages
        const { stdout: tsvOut } = await execFileAsync(
          "pdftotext",
          ["-f", String(bang2cStartIdx + 1), "-l", String(bang2cEndIdx + 1), "-tsv", tmpFile, "-"],
          { maxBuffer: 20 * 1024 * 1024 }
        );
        const tsvWords = parseTsvWords(tsvOut);
        const lecturerCodesSet = new Set(lecturers.map((l) => l.employee_code));
        const feedbackBuckets = new Map<string, string[]>();
        for (const c of lecturerCodesSet) feedbackBuckets.set(c, []);

        let lastCodeOnPrevPage: string | null = null;
        for (let pg = bang2cStartIdx + 1; pg <= bang2cEndIdx + 1; pg++) {
          const pw = tsvWords.filter((w) => w.page === pg);
          const sttHeader = pw.find((w) => w.text === "STT" && w.left < 75);
          const minTopBelowHeader = sttHeader ? sttHeader.top + 12 : 78;

          const codeWords = pw
            .filter((w) => lecturerCodesSet.has(w.text) && w.left >= 65 && w.left <= 150)
            .sort((a, b) => a.top - b.top)
            .map((w) => ({ code: w.text, top: w.top }));

          // Stop feedback capture before b) Góp ý về nhà trường if on the same page
          const partBWord = pw.find((w) => w.text === "b)" && w.left < 80);
          const maxTopForTableA = partBWord ? partBWord.top - 5 : 9999;

          const feedbackWords = pw.filter(
            (w) => w.left >= 335 && w.left <= 725 && w.top > minTopBelowHeader && w.top < maxTopForTableA
          );
          const feedbackLines = groupWordsIntoYLines(feedbackWords, 6);

          if (codeWords.length === 0) continue;

          const { spillLines, assigned } = assignPageFeedbackLines(
            feedbackLines,
            codeWords,
            Boolean(lastCodeOnPrevPage)
          );

          if (lastCodeOnPrevPage && spillLines.length > 0) {
            feedbackBuckets.get(lastCodeOnPrevPage)?.push(...spillLines);
          }
          for (const [code, lines] of assigned.entries()) {
            feedbackBuckets.get(code)?.push(...lines);
          }

          lastCodeOnPrevPage = codeWords[codeWords.length - 1].code;
        }

        for (const lec of lecturers) {
          const lines = feedbackBuckets.get(lec.employee_code) ?? [];
          lec.student_feedback = formatFeedbackLines(lines);
        }
      }

      const institutionalFeedback =
        bang2cStartIdx !== -1
          ? parseBang2CInstitutionalFeedback(
              pageTexts,
              bang2cEndIdx >= 0 ? bang2cEndIdx : bang2cStartIdx,
              Math.min(pageTexts.length - 1, (bang2cEndIdx >= 0 ? bang2cEndIdx : bang2cStartIdx) + 2)
            )
          : { strengths: [], proposals: [] };

      return {
        kind: "PDF_SURVEY_REPORT",
        is_cntt_document: true,
        file_name: fileName,
        detected_title: detectedTitle,
        detected_semester_label: semMatch ? normalizeViText(semMatch[1]) : null,
        page_count: pageTexts.length,
        cntt_section_pages: {
          bang2a_start: startPage,
          bang2b_count: bang2bCount,
          bang2c_start: bang2cStartIdx !== -1 ? bang2cStartIdx + 1 : null,
          bang2c_end: bang2cEndIdx !== -1 ? bang2cEndIdx + 1 : null,
        },
        appendix1: parseAppendix1(pageTexts),
        appendix2: parseAppendix2(pageTexts),
        lecturers,
        institutional_feedback: institutionalFeedback,
      };
    } catch (err) {
      return {
        is_cntt_document: false,
        code: "PARSE_ERROR",
        file_name: fileName,
        reason: err instanceof Error ? err.message : "Không thể đọc nội dung PDF.",
      };
    } finally {
      await fs.unlink(tmpFile).catch(() => {});
    }
  }

  if (lowerName.endsWith(".xlsx")) {
    try {
      const wb = new ExcelJS.Workbook();
      const uint8 = new Uint8Array(buffer);
      await wb.xlsx.load(uint8 as unknown as Parameters<typeof wb.xlsx.load>[0]);
      const sheetNames = wb.worksheets.map((ws) => ws.name);
      const cnttRows: DetectedXlsxRowPreview[] = [];
      const otherDepts = new Set<string>();
      let totalScanned = 0;
      let detectedKind: "XLSX_TKB" | "XLSX_FACULTY_M1" = "XLSX_TKB";

      for (const ws of wb.worksheets) {
        let headerRowIdx = -1;
        const colMap: Record<string, number> = {};

        for (let r = 1; r <= Math.min(20, ws.rowCount); r++) {
          const row = ws.getRow(r);
          const vals: string[] = [];
          row.eachCell((cell, colNumber) => {
            const v = normalizeViText(String(cell.text ?? cell.value ?? ""));
            if (!v) return;
            vals.push(v);
            const lv = v.toLowerCase();
            if (lv.includes("mã học phần") || lv === "mã hp") colMap.courseCode = colNumber;
            else if (lv.includes("tên học phần") || lv.includes("tên môn")) colMap.courseName = colNumber;
            else if (lv.includes("lớp học phần") || lv.includes("mã lớp")) colMap.sectionCode = colNumber;
            else if (lv.includes("mã gv") || lv.includes("mã giảng viên") || lv.includes("mã cán bộ"))
              colMap.lecturerCode = colNumber;
            else if (lv.includes("giảng viên") || lv.includes("họ và tên")) colMap.lecturerName = colNumber;
            else if (lv.includes("khoa") || lv.includes("bộ môn") || lv.includes("đơn vị"))
              colMap.department = colNumber;
            else if (lv.includes("loại") || lv.includes("m1") || lv.includes("hợp đồng") || lv.includes("ch/tg"))
              colMap.m1 = colNumber;
            else if (lv.includes("số tiết") || lv.includes("tiết")) colMap.periods = colNumber;
          });
          if (Object.keys(colMap).length >= 2 && (colMap.lecturerName || colMap.lecturerCode || colMap.courseCode)) {
            headerRowIdx = r;
            if (!colMap.courseCode && colMap.m1) detectedKind = "XLSX_FACULTY_M1";
            break;
          }
        }

        if (headerRowIdx === -1) continue;

        for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
          const row = ws.getRow(r);
          const getCol = (idx?: number) => {
            if (!idx) return null;
            const raw = row.getCell(idx).text ?? row.getCell(idx).value ?? "";
            const norm = normalizeViText(String(raw));
            return norm || null;
          };

          const lecturerName = getCol(colMap.lecturerName);
          const lecturerCode = getCol(colMap.lecturerCode);
          const courseCode = getCol(colMap.courseCode);
          if (!lecturerName && !lecturerCode && !courseCode) continue;

          totalScanned += 1;
          const deptRaw = getCol(colMap.department);
          const rowCombined = [deptRaw, getCol(colMap.sectionCode), courseCode].filter(Boolean).join(" ");
          if (deptRaw ? isCnttDepartmentLabel(deptRaw) : isCnttDepartmentLabel(rowCombined)) {
            const pRaw = getCol(colMap.periods);
            const pNum = pRaw && Number.isFinite(Number(pRaw)) ? Number(pRaw) : null;
            cnttRows.push({
              row_no: r,
              sheet_name: ws.name,
              course_code: courseCode,
              course_name: getCol(colMap.courseName),
              section_code: getCol(colMap.sectionCode),
              lecturer_code: lecturerCode,
              lecturer_name: lecturerName,
              department_raw: deptRaw,
              m1_raw: getCol(colMap.m1),
              planned_periods: pNum,
            });
          } else if (deptRaw) {
            otherDepts.add(deptRaw);
          }
        }
      }

      if (cnttRows.length === 0) {
        return {
          is_cntt_document: false,
          code: "NOT_CNTT_DOCUMENT",
          file_name: fileName,
          reason:
            "Không tìm thấy dòng dữ liệu nào thuộc Khoa Công nghệ thông tin (CNTT) trong file Excel này.",
          detected_departments: Array.from(otherDepts).slice(0, 8),
        };
      }

      return {
        kind: detectedKind,
        is_cntt_document: true,
        file_name: fileName,
        sheet_names: sheetNames,
        total_rows_scanned: totalScanned,
        cntt_rows_count: cnttRows.length,
        skipped_other_dept_count: Math.max(0, totalScanned - cnttRows.length),
        detected_semester_label: null,
        sample_rows: cnttRows.slice(0, 25),
        all_cntt_rows: cnttRows,
      };
    } catch (err) {
      return {
        is_cntt_document: false,
        code: "PARSE_ERROR",
        file_name: fileName,
        reason: err instanceof Error ? err.message : "Không thể đọc file Excel.",
      };
    }
  }

  return {
    is_cntt_document: false,
    code: "UNSUPPORTED_FORMAT",
    file_name: fileName,
    reason: "Chỉ hỗ trợ định dạng tài liệu .pdf hoặc .xlsx.",
  };
}
