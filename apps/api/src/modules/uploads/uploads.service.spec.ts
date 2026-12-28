import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UploadsService } from "./uploads.service";

describe("UploadsService.removeEmulationFile", () => {
  let root: string;
  let service: UploadsService;
  const previous = process.env.UPLOAD_IMAGES_DIR;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "uploads-"));
    mkdirSync(join(root, "images", "emulation"), { recursive: true });
    mkdirSync(join(root, "emulation"), { recursive: true });
    process.env.UPLOAD_IMAGES_DIR = join(root, "images");
    service = new UploadsService();
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.UPLOAD_IMAGES_DIR;
    else process.env.UPLOAD_IMAGES_DIR = previous;
    rmSync(root, { recursive: true, force: true });
  });

  it("xóa ảnh minh chứng thi đua", () => {
    const file = join(root, "images", "emulation", "a.jpg");
    writeFileSync(file, "x");
    expect(service.removeEmulationFile("/upload/images/emulation/a.jpg")).toBe(true);
    expect(existsSync(file)).toBe(false);
  });

  it("xóa PDF minh chứng thi đua", () => {
    const file = join(root, "emulation", "b.pdf");
    writeFileSync(file, "x");
    expect(service.removeEmulationFile("/upload/emulation/b.pdf")).toBe(true);
    expect(existsSync(file)).toBe(false);
  });

  it("không xóa tệp ngoài thư mục thi đua", () => {
    const outside = join(root, "images", "keep.jpg");
    writeFileSync(outside, "x");
    expect(service.removeEmulationFile("/upload/images/keep.jpg")).toBe(false);
    expect(service.removeEmulationFile("/upload/images/emulation/../keep.jpg")).toBe(false);
    expect(service.removeEmulationFile("/upload/emulation/..\\images\\keep.jpg")).toBe(false);
    expect(existsSync(outside)).toBe(true);
  });

  it("bỏ qua tệp không còn trên ổ đĩa", () => {
    expect(service.removeEmulationFile("/upload/emulation/missing.pdf")).toBe(true);
  });

  it("trả đường dẫn ổ đĩa cho tệp thi đua hợp lệ", () => {
    expect(service.resolveEmulationFilePath("/upload/images/emulation/a.jpg")).toBe(join(root, "images", "emulation", "a.jpg"));
    expect(service.resolveEmulationFilePath("/upload/emulation/b.pdf")).toBe(join(root, "emulation", "b.pdf"));
  });

  it("từ chối đường dẫn ngoài thư mục thi đua", () => {
    expect(service.resolveEmulationFilePath(null)).toBeNull();
    expect(service.resolveEmulationFilePath("/upload/images/keep.jpg")).toBeNull();
    expect(service.resolveEmulationFilePath("/upload/emulation/../keep.pdf")).toBeNull();
    expect(service.resolveEmulationFilePath("https://example.com/upload/emulation/b.pdf")).toBeNull();
  });
});
