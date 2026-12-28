import { existsSync } from "fs";
import { BadRequestException } from "@nestjs/common";
import { AlignmentType, Document, Packer, PageOrientation, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

export const EMULATION_REPORT_FORMS = ["bang-cham", "bien-ban", "danh-sach", "bao-cao"] as const;
export const EMULATION_REPORT_FORMATS = ["docx", "xlsx", "pdf"] as const;

export type EmulationReportForm = (typeof EMULATION_REPORT_FORMS)[number];
export type EmulationReportFormat = (typeof EMULATION_REPORT_FORMATS)[number];

export interface EmulationReportSource {
  year: number;
  campaignName: string;
  departmentName: string;
  meetingDate: string | null;
  attendeesCount: number | null;
  rosterCount: number | null;
  quorumMet: boolean;
  summaryText: string | null;
  limitationText: string | null;
  directionText: string | null;
  selfTotal: number | null;
  boardTotal: number | null;
  classification: string | null;
  rows: Array<{
    code: string;
    title: string;
    maxPoints: number;
    selfScore: number | null;
    boardScore: number | null;
    boardNote: string | null;
    imageCount: number;
    pdfCount: number;
  }>;
  nominations: Array<{
    subjectName: string;
    awardName: string;
    summary: string;
    status: string;
    quotaExempt: boolean;
  }>;
}

export interface EmulationReportDocument {
  fileBase: string;
  title: string;
  lines: string[];
  headers: string[];
  rows: string[][];
}

const CLASS_LABEL: Record<string, string> = {
  TOT: "Hoàn thành tốt nhiệm vụ",
  HOAN_THANH: "Hoàn thành nhiệm vụ",
  KHONG: "Không hoàn thành nhiệm vụ"
};

const NOMINATION_STATUS: Record<string, string> = {
  DRAFT: "Nháp",
  SUBMITTED: "Đã nộp",
  RETURNED: "Bị trả",
  ELIGIBLE: "Đủ điều kiện",
  INELIGIBLE: "Chưa đủ điều kiện",
  COUNCIL_PROPOSED: "Hội đồng đề nghị",
  APPROVED: "Đã quyết định",
  REJECTED: "Không tặng",
  SUBMITTED_UPPER: "Đã trình cấp trên",
  UPPER_AWARDED: "Cấp trên đã tặng",
  REVOKED: "Đã thu hồi"
};

const CONTENT_TYPE: Record<EmulationReportFormat, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf"
};

export function isReportForm(value: string): value is EmulationReportForm {
  return (EMULATION_REPORT_FORMS as readonly string[]).includes(value);
}

export function isReportFormat(value: string): value is EmulationReportFormat {
  return (EMULATION_REPORT_FORMATS as readonly string[]).includes(value);
}

export function reportContentType(format: EmulationReportFormat): string {
  return CONTENT_TYPE[format];
}

export function buildEmulationReport(form: EmulationReportForm, source: EmulationReportSource): EmulationReportDocument {
  const unit = `${source.departmentName} — ${source.campaignName}`;
  if (form === "bang-cham") {
    return {
      fileBase: fileBase("bang-cham", source),
      title: `Bảng chấm điểm công đoàn bộ phận năm ${source.year}`,
      lines: [
        unit,
        `Tổng điểm công đoàn bộ phận: ${showNumber(source.selfTotal)}. Tổng điểm ban chấm: ${showNumber(source.boardTotal)}.`,
        `Xếp loại: ${source.classification ? CLASS_LABEL[source.classification] ?? source.classification : "Chưa đủ điểm ban chấm"}.`
      ],
      headers: ["STT", "Mã", "Tiêu chí", "Tối đa", "Điểm CĐBP", "Điểm ban chấm", "Minh chứng", "Ghi chú ban chấm"],
      rows: source.rows.map((row, index) => [
        String(index + 1),
        row.code,
        row.title,
        String(row.maxPoints),
        showNumber(row.selfScore),
        showNumber(row.boardScore),
        `${row.imageCount} ảnh, ${row.pdfCount} PDF`,
        row.boardNote ?? ""
      ])
    };
  }
  if (form === "bien-ban") {
    return {
      fileBase: fileBase("bien-ban", source),
      title: `Biên bản hội nghị tổng kết hoạt động công đoàn năm ${source.year}`,
      lines: [
        unit,
        `Thời gian họp: ${formatDate(source.meetingDate)}.`,
        `Thành phần: ${showNumber(source.attendeesCount)} có mặt / sĩ số ${showNumber(source.rosterCount)}. ${source.quorumMet ? "Đủ tỉ lệ 2/3." : "Chưa đủ tỉ lệ 2/3."}`,
        "1. Kết quả đạt được",
        source.summaryText?.trim() || "Chưa nhập.",
        "2. Tồn tại, hạn chế",
        source.limitationText?.trim() || "Chưa nhập.",
        "3. Phương hướng, nhiệm vụ năm sau",
        source.directionText?.trim() || "Chưa nhập."
      ],
      headers: [],
      rows: []
    };
  }
  if (form === "danh-sach") {
    return {
      fileBase: fileBase("danh-sach-khen-thuong", source),
      title: `Danh sách đề nghị khen thưởng năm ${source.year}`,
      lines: [unit, `Số đề xuất của đơn vị: ${source.nominations.length}.`],
      headers: ["STT", "Đối tượng", "Hình thức khen thưởng", "Tóm tắt thành tích", "Ghi chú", "Trạng thái"],
      rows: source.nominations.map((row, index) => [
        String(index + 1),
        row.subjectName,
        row.awardName,
        row.summary,
        row.quotaExempt ? "Ngoài chỉ tiêu đơn vị" : "",
        NOMINATION_STATUS[row.status] ?? row.status
      ])
    };
  }
  return {
    fileBase: fileBase("bao-cao-thanh-tich", source),
    title: `Báo cáo thành tích hoạt động công đoàn năm ${source.year}`,
    lines: [
      unit,
      "I. Kết quả đạt được",
      source.summaryText?.trim() || "Chưa nhập.",
      "II. Tồn tại, hạn chế và nguyên nhân",
      source.limitationText?.trim() || "Chưa nhập.",
      "III. Phương hướng, nhiệm vụ năm sau",
      source.directionText?.trim() || "Chưa nhập.",
      `Điểm tự chấm: ${showNumber(source.selfTotal)}. Điểm ban chấm: ${showNumber(source.boardTotal)}.`
    ],
    headers: [],
    rows: []
  };
}

export async function renderEmulationReport(report: EmulationReportDocument, format: EmulationReportFormat): Promise<Buffer> {
  if (format === "xlsx") return renderXlsx(report);
  if (format === "docx") return renderDocx(report);
  return renderPdf(report);
}

function fileBase(kind: string, source: EmulationReportSource): string {
  return `${kind}-${slug(source.departmentName)}-${source.year}`;
}

function showNumber(value: number | null): string {
  return value == null ? "" : String(value);
}

function formatDate(value: string | null): string {
  if (!value) return "chưa ghi";
  return new Date(value).toLocaleDateString("vi-VN");
}

function slug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "don-vi";
}

async function renderXlsx(report: EmulationReportDocument): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Bieu mau");
  const width = Math.max(report.headers.length, 1);
  sheet.mergeCells(1, 1, 1, width);
  sheet.getCell(1, 1).value = report.title;
  sheet.getCell(1, 1).font = { bold: true, size: 14 };
  report.lines.forEach((line) => {
    const row = sheet.addRow([line]);
    if (width > 1) sheet.mergeCells(row.number, 1, row.number, width);
  });
  if (report.headers.length) {
    const header = sheet.addRow(report.headers);
    header.font = { bold: true };
    for (const row of report.rows) sheet.addRow(row);
    sheet.views = [{ state: "frozen", ySplit: header.number }];
  }
  sheet.columns.forEach((column) => {
    column.width = 28;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function renderDocx(report: EmulationReportDocument): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: report.title, bold: true, size: 28 })]
    }),
    ...report.lines.map((line) => new Paragraph({ spacing: { after: 120 }, children: [new TextRun(line)] }))
  ];
  if (report.headers.length) {
    children.push(
      new Table({
        rows: [
          new TableRow({
            tableHeader: true,
            children: report.headers.map((header) => cell(header, true))
          }),
          ...report.rows.map((row) => new TableRow({ children: row.map((value) => cell(value, false)) }))
        ]
      })
    );
  }
  const document = new Document({
    title: report.title,
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE, width: 16838, height: 11906 },
            margin: { top: 720, bottom: 720, left: 720, right: 720 }
          }
        },
        children
      }
    ]
  });
  return Packer.toBuffer(document);
}

function cell(text: string, bold: boolean): TableCell {
  return new TableCell({
    children: [new Paragraph({ children: [new TextRun({ text, bold })] })]
  });
}

export function pdfFonts(): { regular: string; bold: string } {
  const regular = firstExistingFont(["C:\\Windows\\Fonts\\times.ttf", "C:\\Windows\\Fonts\\arial.ttf"]);
  const bold = firstExistingFont([
    "C:\\Windows\\Fonts\\timesbd.ttf",
    "C:\\Windows\\Fonts\\arialbd.ttf",
    ...(regular ? [regular] : [])
  ]);
  if (!regular || !bold) {
    throw new BadRequestException("Máy chủ chưa có font Times New Roman hoặc Arial để xuất PDF tiếng Việt.");
  }
  return { regular, bold };
}

function renderPdf(report: EmulationReportDocument): Promise<Buffer> {
  const { regular, bold } = pdfFonts();
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.font(bold).fontSize(14).text(report.title, { align: "center" });
  doc.moveDown(0.4);
  doc.font(regular).fontSize(11);
  for (const line of report.lines) doc.text(line, { width: contentWidth(doc) });
  if (report.headers.length) {
    doc.moveDown(0.6);
    drawPdfTable(doc, report.headers, report.rows, regular, bold);
  }
  doc.end();
  return done;
}

function drawPdfTable(doc: PDFKit.PDFDocument, headers: string[], rows: string[][], regular: string, bold: string): void {
  const widths = columnWidths(doc, headers, rows, contentWidth(doc), regular, bold);
  paintRow(doc, headers, widths, bold, true);
  for (const row of rows) paintRow(doc, row, widths, regular, false);
}

function paintRow(doc: PDFKit.PDFDocument, cells: string[], widths: number[], font: string, header: boolean): void {
  doc.font(font).fontSize(9);
  const height = Math.max(
    16,
    ...cells.map((text, index) => doc.heightOfString(text || " ", { width: widths[index] - 6 }) + 6)
  );
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
  const top = doc.y;
  let x = doc.page.margins.left;
  cells.forEach((text, index) => {
    doc.rect(x, top, widths[index], height).stroke();
    doc.font(font).fontSize(9).text(text || "", x + 3, top + 3, { width: widths[index] - 6, height: height - 4 });
    x += widths[index];
  });
  doc.y = top + height;
  doc.x = doc.page.margins.left;
  if (header) doc.fillColor("black");
}

function columnWidths(
  doc: PDFKit.PDFDocument,
  headers: string[],
  rows: string[][],
  total: number,
  regular: string,
  bold: string
): number[] {
  if (headers.length <= 1) return [total];
  const pad = 12;
  const measured = headers.map((header, index) => {
    doc.font(bold).fontSize(9);
    let width = doc.widthOfString(header || " ") + pad;
    doc.font(regular).fontSize(9);
    for (const row of rows) {
      const text = row[index] ?? "";
      if (text.length > 80) continue;
      width = Math.max(width, doc.widthOfString(text || " ") + pad);
    }
    const hasLongText = rows.some((row) => (row[index] ?? "").length > 40);
    return hasLongText ? 0 : width;
  });
  const flexCount = measured.filter((width) => width === 0).length;
  const used = measured.reduce((sum, width) => sum + width, 0);
  const leftover = Math.max(0, total - used);
  const flexWidth = flexCount > 0 ? Math.max(120, leftover / flexCount) : 0;
  const widths = measured.map((width) => (width === 0 ? flexWidth : width));
  const sum = widths.reduce((item, width) => item + width, 0);
  return widths.map((width) => (width * total) / sum);
}

function contentWidth(doc: PDFKit.PDFDocument): number {
  return doc.page.width - doc.page.margins.left - doc.page.margins.right;
}

function firstExistingFont(paths: string[]): string | null {
  return paths.find((path) => existsSync(path)) ?? null;
}
