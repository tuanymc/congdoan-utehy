import { readFile } from "fs/promises";
import PDFKitDocument from "pdfkit";
import { PDFDocument as PdfLibDocument, StandardFonts, rgb } from "pdf-lib";
import { pdfFonts } from "./emulation-reports";

export interface DossierAttachment {
  fileName: string;
  /** Đường dẫn trên ổ đĩa; null khi URL không thuộc thư mục thi đua. */
  path: string | null;
  kind: "PDF" | "IMAGE";
}

export interface DossierInput {
  campaignName: string;
  year: number;
  departmentName: string;
  statusLabel: string;
  selfTotal: number | null;
  boardTotal: number | null;
  classificationLabel: string | null;
  generatedAt: Date;
  forms: Array<{ title: string; pdf: Buffer }>;
  signed: Array<{ label: string; files: DossierAttachment[] }>;
  evidence: Array<{ code: string; title: string; files: DossierAttachment[] }>;
}

interface Fonts {
  regular: string;
  bold: string;
}

interface TocEntry {
  label: string;
  level: 0 | 1;
  page: number;
}

const COVER_PASSES = 3;

/**
 * Ghép trọn hồ sơ một công đoàn bộ phận thành một PDF: bìa và mục lục, các biểu mẫu hệ thống lập,
 * tệp ký số và minh chứng theo tiêu chí. Tệp không đọc được được thay bằng trang báo lỗi.
 */
export async function buildDossierPdf(input: DossierInput, fonts: Fonts = pdfFonts()): Promise<Buffer> {
  const body = await PdfLibDocument.create();
  const toc: TocEntry[] = [];

  const mark = (label: string, level: 0 | 1) => toc.push({ label, level, page: body.getPageCount() + 1 });

  mark("Phần I. Biểu mẫu do hệ thống lập", 0);
  for (const form of input.forms) {
    mark(form.title, 1);
    await appendPdf(body, form.pdf);
  }

  mark("Phần II. Hồ sơ ký số đơn vị tải lên", 0);
  for (const group of input.signed) {
    mark(group.label, 1);
    if (group.files.length === 0) {
      await appendPdf(body, await noticePage(fonts, group.label, "Đơn vị chưa tải tệp này."));
      continue;
    }
    for (const file of group.files) await appendAttachment(body, fonts, file);
  }

  mark("Phần III. Minh chứng theo tiêu chí", 0);
  const withFiles = input.evidence.filter((group) => group.files.length > 0);
  if (withFiles.length === 0) {
    await appendPdf(body, await noticePage(fonts, "Minh chứng", "Đơn vị chưa tải minh chứng nào."));
  }
  for (const group of withFiles) {
    mark(`${group.code}. ${group.title}`, 1);
    await appendPdf(body, await dividerPage(fonts, group.code, group.title, group.files));
    for (const file of group.files) await appendAttachment(body, fonts, file);
  }

  let cover = await coverPages(fonts, input, toc, 1);
  for (let pass = 0; pass < COVER_PASSES; pass += 1) {
    const offset = (await PdfLibDocument.load(cover)).getPageCount();
    const next = await coverPages(fonts, input, toc, offset);
    const nextCount = (await PdfLibDocument.load(next)).getPageCount();
    cover = next;
    if (nextCount === offset) break;
  }

  const out = await PdfLibDocument.create();
  out.setTitle(`Hồ sơ thi đua ${input.departmentName} năm ${input.year}`);
  await appendPdf(out, cover);
  const bodyPages = await out.copyPages(body, body.getPageIndices());
  for (const page of bodyPages) out.addPage(page);
  await stampPageNumbers(out);
  return Buffer.from(await out.save());
}

async function appendPdf(target: PdfLibDocument, bytes: Uint8Array): Promise<void> {
  const source = await PdfLibDocument.load(bytes);
  const pages = await target.copyPages(source, source.getPageIndices());
  for (const page of pages) target.addPage(page);
}

async function appendAttachment(target: PdfLibDocument, fonts: Fonts, file: DossierAttachment): Promise<void> {
  if (!file.path) {
    await appendPdf(target, await noticePage(fonts, file.fileName, "Đường dẫn tệp không hợp lệ."));
    return;
  }
  let bytes: Buffer;
  try {
    bytes = await readFile(file.path);
  } catch {
    await appendPdf(target, await noticePage(fonts, file.fileName, "Không tìm thấy tệp trên máy chủ."));
    return;
  }
  if (file.kind === "IMAGE") {
    if (!isJpeg(bytes) && !isPng(bytes)) {
      await appendPdf(target, await noticePage(fonts, file.fileName, "Ảnh không phải JPG hoặc PNG nên không ghép được vào PDF."));
      return;
    }
    await appendPdf(target, await imagePage(fonts, file.fileName, bytes));
    return;
  }
  try {
    await appendPdf(target, bytes);
  } catch (error) {
    const reason =
      error instanceof Error && /encrypt/i.test(error.message)
        ? "PDF có mật khẩu nên không ghép được."
        : "PDF bị lỗi hoặc không đọc được.";
    await appendPdf(target, await noticePage(fonts, file.fileName, reason));
  }
}

function isJpeg(bytes: Buffer): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isPng(bytes: Buffer): boolean {
  return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
}

function renderPages(draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  const doc = new PDFKitDocument({ size: "A4", margin: 56 });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  draw(doc);
  doc.end();
  return done;
}

function contentWidth(doc: PDFKit.PDFDocument): number {
  return doc.page.width - doc.page.margins.left - doc.page.margins.right;
}

function coverPages(fonts: Fonts, input: DossierInput, toc: TocEntry[], offset: number): Promise<Buffer> {
  return renderPages((doc) => {
    const width = contentWidth(doc);
    doc.font(fonts.bold).fontSize(12).text("CÔNG ĐOÀN TRƯỜNG ĐẠI HỌC CÔNG NGHỆ KỸ THUẬT HƯNG YÊN", { align: "center", width });
    doc.moveDown(3);
    doc.font(fonts.bold).fontSize(20).fillColor("#C0272D").text("HỒ SƠ THI ĐUA", { align: "center", width });
    doc.fillColor("black").moveDown(0.4);
    doc.font(fonts.bold).fontSize(16).text(input.departmentName, { align: "center", width });
    doc.moveDown(0.3);
    doc.font(fonts.regular).fontSize(13).text(input.campaignName, { align: "center", width });
    doc.moveDown(2);

    const facts: Array<[string, string]> = [
      ["Trạng thái hồ sơ", input.statusLabel],
      ["Điểm tự chấm", showNumber(input.selfTotal)],
      ["Điểm ban chấm", showNumber(input.boardTotal)],
      ["Xếp loại", input.classificationLabel ?? "Chưa xếp loại"],
      ["Ngày xuất", formatDateTime(input.generatedAt)]
    ];
    for (const [label, value] of facts) {
      doc.font(fonts.bold).fontSize(12).text(`${label}: `, { continued: true, width });
      doc.font(fonts.regular).text(value);
    }

    doc.moveDown(2);
    doc.font(fonts.bold).fontSize(14).text("MỤC LỤC", { align: "center", width });
    doc.moveDown(0.6);
    for (const entry of toc) {
      const indent = entry.level === 0 ? 0 : 18;
      const pageLabel = String(entry.page + offset);
      doc.font(entry.level === 0 ? fonts.bold : fonts.regular).fontSize(11);
      const pageWidth = doc.widthOfString(pageLabel) + 4;
      if (doc.y + doc.currentLineHeight(true) > doc.page.height - doc.page.margins.bottom) doc.addPage();
      const top = doc.y;
      const left = doc.page.margins.left + indent;
      doc.text(entry.label, left, top, { width: width - indent - pageWidth - 12 });
      const bottom = doc.y;
      doc.text(pageLabel, doc.page.margins.left + width - pageWidth, top, { width: pageWidth, align: "right" });
      doc.x = doc.page.margins.left;
      doc.y = Math.max(bottom, top + doc.currentLineHeight(true)) + 2;
    }
  });
}

function dividerPage(fonts: Fonts, code: string, title: string, files: DossierAttachment[]): Promise<Buffer> {
  return renderPages((doc) => {
    const width = contentWidth(doc);
    doc.moveDown(8);
    doc.font(fonts.bold).fontSize(13).fillColor("#00824A").text("MINH CHỨNG TIÊU CHÍ", { align: "center", width });
    doc.fillColor("black").moveDown(0.5);
    doc.font(fonts.bold).fontSize(16).text(`${code}. ${title}`, { align: "center", width });
    doc.moveDown(1);
    doc.font(fonts.regular).fontSize(12).text(`${files.length} tệp:`, { width });
    for (const file of files) doc.text(`• ${file.fileName} (${file.kind === "IMAGE" ? "ảnh" : "PDF"})`, { width });
  });
}

function imagePage(fonts: Fonts, fileName: string, bytes: Buffer): Promise<Buffer> {
  return renderPages((doc) => {
    const width = contentWidth(doc);
    const captionHeight = 24;
    const height = doc.page.height - doc.page.margins.top - doc.page.margins.bottom - captionHeight;
    doc.image(bytes, doc.page.margins.left, doc.page.margins.top, { fit: [width, height], align: "center", valign: "center" });
    doc.font(fonts.regular).fontSize(10).text(fileName, doc.page.margins.left, doc.page.margins.top + height + 8, {
      width,
      align: "center"
    });
  });
}

function noticePage(fonts: Fonts, title: string, message: string): Promise<Buffer> {
  return renderPages((doc) => {
    const width = contentWidth(doc);
    doc.moveDown(10);
    doc.font(fonts.bold).fontSize(14).text(title, { align: "center", width });
    doc.moveDown(0.6);
    doc.font(fonts.regular).fontSize(12).fillColor("#B91C1C").text(message, { align: "center", width });
    doc.fillColor("black");
  });
}

async function stampPageNumbers(doc: PdfLibDocument): Promise<void> {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  pages.forEach((page, index) => {
    const label = `${index + 1} / ${pages.length}`;
    const size = 8;
    const { width } = page.getSize();
    page.drawText(label, {
      x: width - font.widthOfTextAtSize(label, size) - 20,
      y: 12,
      size,
      font,
      color: rgb(0.4, 0.4, 0.4)
    });
  });
}

function showNumber(value: number | null): string {
  return value == null ? "Chưa có" : String(value);
}

function formatDateTime(value: Date): string {
  return value.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}
