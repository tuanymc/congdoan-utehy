import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { buildDossierPdf, type DossierInput } from "./emulation-dossier-pdf";
import { pdfFonts } from "./emulation-reports";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

async function samplePdf(pages: number): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) doc.addPage([595, 842]);
  return Buffer.from(await doc.save());
}

function loadFonts() {
  try {
    return pdfFonts();
  } catch {
    return null;
  }
}

const fonts = loadFonts();
const describeWithFonts = fonts ? describe : describe.skip;

describeWithFonts("buildDossierPdf", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "dossier-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function input(overrides: Partial<DossierInput>): DossierInput {
    return {
      campaignName: "Thi đua năm 2026",
      year: 2026,
      departmentName: "CĐBP Khoa Khoa học Cơ bản",
      statusLabel: "Đã nộp",
      selfTotal: 90,
      boardTotal: null,
      classificationLabel: null,
      generatedAt: new Date("2026-12-28T03:00:00Z"),
      forms: [],
      signed: [],
      evidence: [],
      ...overrides
    };
  }

  it("ghép biểu mẫu, tệp ký số và minh chứng; tệp lỗi thành trang báo", async () => {
    const signedPdf = join(root, "bien-ban.pdf");
    writeFileSync(signedPdf, await samplePdf(2));
    const corruptPdf = join(root, "hong.pdf");
    writeFileSync(corruptPdf, "không phải PDF");
    const png = join(root, "anh.png");
    writeFileSync(png, PNG_1PX);
    const webp = join(root, "anh.webp");
    writeFileSync(webp, "RIFF0000WEBPVP8 ");

    const result = await buildDossierPdf(
      input({
        forms: [
          { title: "Biên bản họp", pdf: await samplePdf(1) },
          { title: "Bảng chấm điểm", pdf: await samplePdf(1) }
        ],
        signed: [
          { label: "Biên bản họp đã ký số", files: [{ fileName: "bien-ban.pdf", path: signedPdf, kind: "PDF" }] },
          { label: "Danh sách khen thưởng đã ký số", files: [] },
          {
            label: "Báo cáo thành tích đã ký số",
            files: [
              { fileName: "mat.pdf", path: join(root, "mat.pdf"), kind: "PDF" },
              { fileName: "hong.pdf", path: corruptPdf, kind: "PDF" }
            ]
          }
        ],
        evidence: [
          {
            code: "1.1",
            title: "Tổ chức hoạt động",
            files: [
              { fileName: "anh.png", path: png, kind: "IMAGE" },
              { fileName: "anh.webp", path: webp, kind: "IMAGE" },
              { fileName: "ngoai.pdf", path: null, kind: "PDF" }
            ]
          },
          { code: "1.2", title: "Không có minh chứng", files: [] }
        ]
      }),
      fonts!
    );

    const doc = await PDFDocument.load(result);
    // Bìa 1 + biểu mẫu 2 + ký số (2 + báo thiếu 1 + mất 1 + hỏng 1) + minh chứng (phân cách 1 + ảnh 1 + webp 1 + đường dẫn sai 1)
    expect(doc.getPageCount()).toBe(12);
    expect(doc.getTitle()).toBe("Hồ sơ thi đua CĐBP Khoa Khoa học Cơ bản năm 2026");
  });

  it("vẫn xuất được khi đơn vị chưa có tệp nào", async () => {
    const result = await buildDossierPdf(input({ forms: [{ title: "Biên bản họp", pdf: await samplePdf(1) }] }), fonts!);
    const doc = await PDFDocument.load(result);
    // Bìa 1 + biểu mẫu 1 + trang báo chưa có minh chứng 1
    expect(doc.getPageCount()).toBe(3);
  });
});
