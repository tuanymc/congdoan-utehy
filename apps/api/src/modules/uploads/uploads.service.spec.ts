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
});
