import ExcelJS from "exceljs";

export const STANDARD_47_HEADERS_R1 = [
  "TT",
  "KHÓA",
  "LỚP",
  "SĨ SỐ",
  "SĨ SỐ DỰ KIẾN",
  "KỲ",
  "NGÀNH",
  "MÃ HỌC PHẦN",
  "TÊN HỌC PHẦN",
  "NHÓM",
  "TÊN LỚP HỌC PHẦN",
  "TỔNG TC",
  "LÝ THUYẾT",
  "THỰC HÀNH",
  "TỔNG SỐ TIẾT",
  "KHOA QUẢN LÝ HỌC PHẦN",
  "LOẠI PHÒNG",
  "GIẢNG ĐƯỜNG",
  "PHÒNG HỌC",
  "ĐỐI TƯỢNG GIẢNG DẠY",
  "TIẾT",
  "BUỔI THỰC TẾ VÀ THỨ",
  "BUỔI THỰC TẾ",
  "THỨ",
  "MÃ GIẢNG VIÊN",
  "TÊN GIẢNG VIÊN DỰ KIẾN",
  "HỌC HÀM/HỌC VỊ",
  "CHUYÊN MÔN TỐT NGHIỆP",
  "CH/TG",
  "SỐ HỢP ĐỒNG",
  "SỐ BẢO HIỂM",
  "CCCD",
  "HÌNH THỨC THI",
  "THỜI GIAN THI",
  "HÌNH THỨC HỌC",
  "LÝ THUYẾT",
  "LÝ THUYẾT",
  "LÝ THUYẾT",
  "LÝ THUYẾT",
  "LÝ THUYẾT",
  "LÝ THUYẾT",
  "THỰC HÀNH",
  "THỰC HÀNH",
  "THỰC HÀNH",
  "THỰC HÀNH",
  "THỰC HÀNH",
  "THỰC HÀNH",
];

export const STANDARD_47_HEADERS_R2 = [
  "TT",
  "KHÓA",
  "LỚP",
  "SĨ SỐ",
  "SĨ SỐ DỰ KIẾN",
  "KỲ",
  "NGÀNH",
  "MÃ HỌC PHẦN",
  "TÊN HỌC PHẦN",
  "NHÓM",
  "TÊN LỚP HỌC PHẦN",
  "TỔNG TC",
  "LÝ THUYẾT",
  "THỰC HÀNH",
  "TỔNG SỐ TIẾT",
  "KHOA QUẢN LÝ HỌC PHẦN",
  "LOẠI PHÒNG",
  "GIẢNG ĐƯỜNG",
  "PHÒNG HỌC",
  "ĐỐI TƯỢNG GIẢNG DẠY",
  "TIẾT",
  "BUỔI THỰC TẾ VÀ THỨ",
  "BUỔI THỰC TẾ",
  "THỨ",
  "MÃ GIẢNG VIÊN",
  "TÊN GIẢNG VIÊN DỰ KIẾN",
  "HỌC HÀM/HỌC VỊ",
  "CHUYÊN MÔN TỐT NGHIỆP",
  "CH/TG",
  "SỐ HỢP ĐỒNG",
  "SỐ BẢO HIỂM",
  "CCCD",
  "HÌNH THỨC THI",
  "THỜI GIAN THI",
  "HÌNH THỨC HỌC",
  "Giai đoạn học",
  "Số tuần học",
  "Tuần đầu",
  "Tuần cuối",
  "Thời gian bắt đầu",
  "Thời gian kết thúc",
  "Giai đoạn học",
  "Số tuần học",
  "Tuần đầu",
  "Tuần cuối",
  "Thời gian bắt đầu",
  "Thời gian kết thúc",
];

export interface SyntheticRowOpts {
  tt?: number;
  cohort?: string;
  classCode?: string;
  courseCode?: string;
  courseName?: string;
  group?: string;
  sectionName?: string;
  credits?: number;
  plannedPeriods?: unknown;
  departmentName?: string;
  building?: string;
  roomCode?: string;
  periodCount?: number;
  sessionOfDay?: string;
  dayOfWeek?: string;
  lecturerCode?: string;
  lecturerName?: string;
  chTg?: string;
  contractNo?: string;
  insuranceNo?: string;
  cccd?: string;
  ltWeeks?: number;
  ltStart?: unknown;
  ltEnd?: unknown;
  thWeeks?: number;
  thStart?: unknown;
  thEnd?: unknown;
  hidden?: boolean;
}

function buildRowCells(o: SyntheticRowOpts): unknown[] {
  const row: unknown[] = new Array(47).fill(null);
  row[0] = o.tt ?? 1;
  row[1] = o.cohort ?? "18";
  row[2] = o.classCode ?? "CNTT 18-01";
  row[3] = 45;
  row[4] = 50;
  row[5] = 2;
  row[6] = "Công nghệ thông tin";
  row[7] = o.courseCode !== undefined ? o.courseCode : "SYN1001";
  row[8] = o.courseName !== undefined ? o.courseName : "Lập trình Hệ thống";
  row[9] = o.group ?? "1";
  row[10] = o.sectionName !== undefined ? o.sectionName : `18-${o.classCode ?? "CNTT 18-01"}-${o.courseCode ?? "SYN1001"}`;
  row[11] = o.credits ?? 3;
  row[12] = 30;
  row[13] = 15;
  row[14] = o.plannedPeriods !== undefined ? o.plannedPeriods : 15;
  row[15] = o.departmentName ?? "Công nghệ thông tin";
  row[16] = "Lý thuyết";
  row[17] = o.building ?? "GD2";
  row[18] = o.roomCode ?? "P.701-GD2";
  row[19] = "Đại học";
  row[20] = o.periodCount ?? 5;
  row[21] = `${o.sessionOfDay ?? "Sáng"} thứ ${o.dayOfWeek ?? "3"}`;
  row[22] = o.sessionOfDay ?? "Sáng";
  row[23] = o.dayOfWeek ?? "3";
  row[24] = o.lecturerCode !== undefined ? o.lecturerCode : "SYN-CNTT-001";
  row[25] = o.lecturerName ?? "Nguyễn Văn An (Synthetic)";
  row[26] = "Thạc sĩ";
  row[27] = "KHMT";
  row[28] = o.chTg ?? "Cơ hữu";
  // Synthetic PII sentinels for leak testing (columns AD-AF)
  row[29] = o.contractNo ?? "SYN_HD_SECRET_777";
  row[30] = o.insuranceNo ?? "SYN_BHXH_SECRET_888";
  row[31] = o.cccd ?? "SYN_CCCD_SECRET_999";
  row[32] = "Tự luận";
  row[33] = "0";
  row[34] = "Offline";
  row[35] = o.ltStart ? "GĐ1" : null;
  row[36] = o.ltWeeks ?? (o.ltStart ? 3 : null);
  row[37] = o.ltStart ? 19 : null;
  row[38] = o.ltStart ? 21 : null;
  row[39] = o.ltStart ?? null;
  row[40] = o.ltEnd ?? null;
  row[41] = o.thStart ? "GĐ2" : null;
  row[42] = o.thWeeks ?? (o.thStart ? 3 : null);
  row[43] = o.thStart ? 22 : null;
  row[44] = o.thStart ? 24 : null;
  row[45] = o.thStart ?? null;
  row[46] = o.thEnd ?? null;
  return row;
}

export async function createSyntheticGoldenWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const tkb = wb.addWorksheet("TKB");
  tkb.addRow(STANDARD_47_HEADERS_R1);
  tkb.addRow(STANDARD_47_HEADERS_R2);
  tkb.addRow(Array.from({ length: 47 }, (_, i) => i + 1)); // numbering row 3
  tkb.autoFilter = "A2:AU15";

  const rows: SyntheticRowOpts[] = [
    // Row 4: Valid matched lecturer (SYN-CNTT-001) + formula with cached result + PII sentinels + text dates
    {
      tt: 1,
      courseCode: "SYN4202",
      courseName: "Phát triển Ứng dụng",
      sectionName: "18-CNTT 18-01-SYN4202",
      plannedPeriods: { formula: "3*5", result: 15 },
      lecturerCode: "SYN-CNTT-001",
      lecturerName: "Nguyễn Văn An (Synthetic)",
      ltStart: "08/12/2026",
      ltEnd: "22/12/2026",
      hidden: false,
    },
    // Row 5: Hidden row + Excel serial date (46364 = 2026-12-08) + leading-zero lecturer code
    {
      tt: 2,
      courseCode: "SYN4112",
      courseName: "Hệ thống Thông minh",
      classCode: "CNTT 18-06",
      sectionName: "18-CNTT 18-06-SYN4112",
      roomCode: "P.705-GD2",
      sessionOfDay: "Chiều",
      dayOfWeek: "4",
      lecturerCode: "00123",
      lecturerName: "Giảng viên Mã 00123 (Synthetic)",
      ltStart: 46364,
      ltEnd: 46378,
      hidden: true,
    },
    // Row 6: Same-name lecturer #1 (SYN-CNTT-003)
    {
      tt: 3,
      courseCode: "SYN3001",
      courseName: "Cấu trúc Dữ liệu",
      classCode: "CNTT 19-01",
      sectionName: "19-CNTT 19-01-SYN3001",
      roomCode: "P.601-GD2",
      sessionOfDay: "Sáng",
      dayOfWeek: "5",
      lecturerCode: "SYN-CNTT-003",
      lecturerName: "Nguyễn Minh Quân",
      ltStart: "10/12/2026",
      ltEnd: "24/12/2026",
    },
    // Row 7: Same-name lecturer #2 (SYN-CNTT-004, different person!)
    {
      tt: 4,
      courseCode: "SYN3002",
      courseName: "Mạng Máy tính",
      classCode: "CNTT 19-02",
      sectionName: "19-CNTT 19-02-SYN3002",
      roomCode: "P.602-GD2",
      sessionOfDay: "Chiều",
      dayOfWeek: "5",
      lecturerCode: "SYN-CNTT-004",
      lecturerName: "Nguyễn Minh Quân",
      ltStart: "10/12/2026",
      ltEnd: "24/12/2026",
    },
    // Row 8: Multi-phase assignment Phase 1 (LT)
    {
      tt: 5,
      courseCode: "SYN4203",
      courseName: "Trí tuệ Nhân tạo",
      classCode: "CNTT 18-02",
      sectionName: "18-CNTT 18-02-SYN4203",
      roomCode: "P.302-GD2",
      sessionOfDay: "Sáng",
      dayOfWeek: "6",
      lecturerCode: "SYN-CNTT-002",
      lecturerName: "Trần Thị Bình (Synthetic)",
      plannedPeriods: 15,
      ltStart: "04/12/2026",
      ltEnd: "18/12/2026",
    },
    // Row 9: Multi-phase assignment Phase 2 (TH, different date range => valid phase, NOT duplicate)
    {
      tt: 6,
      courseCode: "SYN4203",
      courseName: "Trí tuệ Nhân tạo",
      classCode: "CNTT 18-02",
      sectionName: "18-CNTT 18-02-SYN4203",
      roomCode: "P.302-GD2",
      sessionOfDay: "Sáng",
      dayOfWeek: "6",
      lecturerCode: "SYN-CNTT-002",
      lecturerName: "Trần Thị Bình (Synthetic)",
      plannedPeriods: 30,
      thStart: "08/01/2027",
      thEnd: "12/02/2027",
    },
    // Row 10: Exact duplicate of Row 4 (even though TT differs => DUPLICATE)
    {
      tt: 7,
      courseCode: "SYN4202",
      courseName: "Phát triển Ứng dụng",
      sectionName: "18-CNTT 18-01-SYN4202",
      plannedPeriods: 15,
      lecturerCode: "SYN-CNTT-001",
      lecturerName: "Nguyễn Văn An (Synthetic)",
      ltStart: "08/12/2026",
      ltEnd: "22/12/2026",
    },
    // Row 11: Unresolved identity (blank lecturerCode) + formula WITHOUT cached result
    {
      tt: 8,
      courseCode: "SYN2001",
      courseName: "Cơ sở Dữ liệu",
      classCode: "CNTT 19-03",
      sectionName: "19-CNTT 19-03-SYN2001",
      roomCode: "P.604-GD2",
      sessionOfDay: "Chiều",
      dayOfWeek: "6",
      lecturerCode: "",
      lecturerName: "Giảng viên Chưa Có Mã",
      credits: { formula: "2+1" } as unknown as number,
      plannedPeriods: 20,
      ltStart: "11/12/2026",
      ltEnd: "08/01/2027",
    },
    // Row 12: Bad date "@" -> INVALID_DATE -> CONFLICT
    {
      tt: 9,
      courseCode: "SYN2002",
      courseName: "An toàn Thông tin",
      classCode: "CNTT 19-04",
      sectionName: "19-CNTT 19-04-SYN2002",
      roomCode: "P.605-GD2",
      sessionOfDay: "Sáng",
      dayOfWeek: "7",
      lecturerCode: "SYN-CNTT-001",
      lecturerName: "Nguyễn Văn An (Synthetic)",
      plannedPeriods: 15,
      ltStart: "@",
      ltEnd: "31/02/2027",
    },
    // Row 13: CSV formula injection test in lecturer name & missing courseCode -> MISSING_REQUIRED_FIELD
    {
      tt: 10,
      courseCode: "",
      courseName: "Môn Thiếu Mã",
      sectionName: "19-CNTT-ERR",
      lecturerCode: "SYN-ERR",
      lecturerName: "=CMD('calc')",
      plannedPeriods: 15,
    },
  ];

  for (const rOpts of rows) {
    const excelRow = tkb.addRow(buildRowCells(rOpts));
    if (rOpts.hidden) {
      excelRow.hidden = true;
    }
  }

  // K20 sheet (2 header rows, NO numbering row 3 — mirrors real workbook!)
  const k20 = wb.addWorksheet("K20");
  k20.addRow(STANDARD_47_HEADERS_R1);
  k20.addRow(STANDARD_47_HEADERS_R2);
  // 1) Differs in plannedPeriods from TKB Row 4 (20 vs 15 => TKB_K20_DIFF)
  k20.addRow(
    buildRowCells({
      tt: 1,
      cohort: "20",
      courseCode: "SYN4202",
      courseName: "Phát triển Ứng dụng",
      sectionName: "18-CNTT 18-01-SYN4202",
      plannedPeriods: 20,
      lecturerCode: "SYN-CNTT-001",
      lecturerName: "Nguyễn Văn An (Synthetic)",
      ltStart: "08/12/2026",
      ltEnd: "22/12/2026",
    })
  );
  // 2) Only in K20, missing from TKB => K20_ONLY (must NOT auto-append to TKB)
  k20.addRow(
    buildRowCells({
      tt: 2,
      cohort: "20",
      courseCode: "SYN9999",
      courseName: "Giải tích K20 Phụ",
      classCode: "CNTT 20-01",
      sectionName: "20-CNTT 20-01-SYN9999",
      plannedPeriods: 45,
      lecturerCode: "SYN-K20-01",
      lecturerName: "Giảng viên K20",
      ltStart: "30/11/2026",
      ltEnd: "31/01/2027",
    })
  );

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf);
}

export async function createSingleRowCnttWorkbook(courseCode: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const tkb = wb.addWorksheet("TKB");
  tkb.addRow(STANDARD_47_HEADERS_R1);
  tkb.addRow(STANDARD_47_HEADERS_R2);
  tkb.addRow(Array.from({ length: 47 }, (_, i) => i + 1));
  tkb.addRow(
    buildRowCells({
      tt: 1,
      courseCode,
      courseName: "Học phần Bổ sung",
      sectionName: `18-CNTT-${courseCode}`,
      plannedPeriods: 15,
      lecturerCode: "SYN-CNTT-001",
      lecturerName: "Nguyễn Văn An (Synthetic)",
      ltStart: "08/12/2026",
      ltEnd: "22/12/2026",
    })
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function createBadSchemaWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("TKB");
  ws.addRow(["CỘT A", "CỘT B"]);
  ws.addRow(["CỘT A", "CỘT B"]);
  ws.addRow(["1", "2"]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
