import { decodeUploadFileName } from "./upload-file-name";

describe("decodeUploadFileName", () => {
  it("giải mã tên tiếng Việt bị multer đọc theo latin1", () => {
    const original = "Mau 04_Trưởng Thành Hiển.pdf";
    const garbled = Buffer.from(original, "utf8").toString("latin1");
    expect(decodeUploadFileName(garbled)).toBe(original);
  });

  it("giữ nguyên tên đã đúng UTF-8", () => {
    expect(decodeUploadFileName("Báo cáo thành tích.pdf")).toBe("Báo cáo thành tích.pdf");
    expect(decodeUploadFileName("Bao_cao_2026.pdf")).toBe("Bao_cao_2026.pdf");
  });

  it("giữ nguyên tên latin1 không phải UTF-8 hợp lệ", () => {
    expect(decodeUploadFileName("Báo.pdf")).toBe("Báo.pdf");
  });
});
