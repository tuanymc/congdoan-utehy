import { BadRequestException, Injectable } from "@nestjs/common";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { envDirOrProduction } from "../../common/utils/env-dir";
import { decodeUploadFileName } from "../../common/utils/upload-file-name";
import { randomUUID } from "node:crypto";
import type { UploadFileResponseDto, UploadImageResponseDto } from "@congdoan/types";

/** Tối thiểu những field cần đọc từ file multer — cùng khuôn UploadedAttachmentFile (không cần @types/multer). */
export interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export type UploadedDocumentFile = UploadedImageFile;

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024;
/** PDF minh chứng và hồ sơ ký số thi đua. Phải khớp giới hạn multer ở controller và IIS requestLimits. */
export const MAX_EMULATION_DOCUMENT_SIZE_BYTES = 100 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]);

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp"
};

const DOCUMENT_MIME_TO_EXT: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx"
};

const ALLOWED_DOCUMENT_EXTS = new Set([".pdf", ".doc", ".docx"]);

/** Thư mục con dưới UPLOAD_IMAGES_DIR — tách ảnh upload mới khỏi cây ảnh nhập từ web cũ. */
const ADMIN_UPLOADS_SUBDIR = "admin-uploads";
const MEMBER_UPLOADS_SUBDIR = "member-uploads";
const LEGAL_FILES_SUBDIR = "legal-education";
const EMULATION_FILES_SUBDIR = "emulation";

function sanitizeFileNameForDisk(name: string): string {
  const cleaned = name.replace(/[\\/]/g, "_").replace(/[^\w.-]+/g, "_");
  return cleaned.slice(-120) || "file";
}

/**
 * Upload ảnh công khai cho bài viết / ảnh bìa — ghi vào thư mục IIS phục vụ tĩnh tại
 * "/upload/images/..." (xem deploy guide robocopy upload/images vào web/).
 */
@Injectable()
export class UploadsService {
  /// Trên production: inetpub nếu .env thiếu hoặc còn "./upload/images" (cùng path IIS /upload/images).
  private readonly uploadImagesDir = envDirOrProduction("UPLOAD_IMAGES_DIR", join(process.cwd(), "upload", "images"));
  /// File PDF/Word phổ biến pháp luật — IIS phục vụ /upload/legal-education/...
  private readonly uploadLegalFilesDir = envDirOrProduction(
    "UPLOAD_LEGAL_FILES_DIR",
    join(this.uploadImagesDir, "..", LEGAL_FILES_SUBDIR)
  );

  saveImage(file: UploadedImageFile | undefined, subdir: string = ADMIN_UPLOADS_SUBDIR): UploadImageResponseDto {
    if (!file) {
      throw new BadRequestException("Chưa chọn ảnh để tải lên.");
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException("Chỉ chấp nhận ảnh JPEG, PNG, GIF hoặc WebP.");
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      throw new BadRequestException(`Ảnh vượt quá giới hạn ${MAX_IMAGE_SIZE_BYTES / (1024 * 1024)}MB.`);
    }

    const extFromMime = MIME_TO_EXT[file.mimetype] ?? ".jpg";
    const originalExt = extname(file.originalname).toLowerCase();
    const ext = originalExt && [".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(originalExt) ? originalExt : extFromMime;
    const baseName = sanitizeFileNameForDisk(file.originalname.replace(/\.[^.]+$/, ""));
    const diskName = `${randomUUID()}-${baseName}${ext === ".jpeg" ? ".jpg" : ext}`;

    const targetDir = join(this.uploadImagesDir, subdir);
    mkdirSync(targetDir, { recursive: true });
    writeFileSync(join(targetDir, diskName), file.buffer);

    return {
      url: `/upload/images/${subdir}/${diskName}`,
      fileName: decodeUploadFileName(file.originalname)
    };
  }

  /** Ảnh đoàn viên tự tải trên cổng /cong-doan-vien — thư mục riêng, chưa ghi vào danh bạ cho tới khi admin duyệt. */
  saveMemberImage(file: UploadedImageFile | undefined): UploadImageResponseDto {
    return this.saveImage(file, MEMBER_UPLOADS_SUBDIR);
  }

  /** Ảnh minh chứng thi đua — cùng cây /upload/images để IIS phục vụ tĩnh. */
  saveEmulationImage(file: UploadedImageFile | undefined): UploadImageResponseDto {
    return this.saveImage(file, EMULATION_FILES_SUBDIR);
  }

  /** PDF minh chứng hoặc hồ sơ ký số của thi đua khen thưởng. */
  saveEmulationDocument(file: UploadedDocumentFile | undefined): UploadFileResponseDto {
    if (!file) throw new BadRequestException("Chưa chọn file để tải lên.");
    const originalExt = extname(file.originalname).toLowerCase();
    if (file.mimetype !== "application/pdf" && originalExt !== ".pdf") {
      throw new BadRequestException("Hồ sơ thi đua chỉ nhận file PDF.");
    }
    if (file.size > MAX_EMULATION_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException(`File vượt quá giới hạn ${MAX_EMULATION_DOCUMENT_SIZE_BYTES / (1024 * 1024)}MB.`);
    }
    const baseName = sanitizeFileNameForDisk(file.originalname.replace(/\.[^.]+$/, ""));
    const diskName = `${randomUUID()}-${baseName}.pdf`;
    const targetDir = join(this.uploadImagesDir, "..", EMULATION_FILES_SUBDIR);
    mkdirSync(targetDir, { recursive: true });
    writeFileSync(join(targetDir, diskName), file.buffer);
    return { url: `/upload/${EMULATION_FILES_SUBDIR}/${diskName}`, fileName: decodeUploadFileName(file.originalname) };
  }

  /**
   * Đường dẫn trên ổ đĩa của tệp thi đua. Chỉ nhận URL do chính phân hệ này tạo ra
   * (/upload/images/emulation/... hoặc /upload/emulation/...), tên tệp không chứa ký tự đường dẫn.
   */
  resolveEmulationFilePath(url: string | null | undefined): string | null {
    if (!url) return null;
    const imagePrefix = `/upload/images/${EMULATION_FILES_SUBDIR}/`;
    const filePrefix = `/upload/${EMULATION_FILES_SUBDIR}/`;
    let dir: string;
    let name: string;
    if (url.startsWith(imagePrefix)) {
      dir = join(this.uploadImagesDir, EMULATION_FILES_SUBDIR);
      name = url.slice(imagePrefix.length);
    } else if (url.startsWith(filePrefix)) {
      dir = join(this.uploadImagesDir, "..", EMULATION_FILES_SUBDIR);
      name = url.slice(filePrefix.length);
    } else {
      return null;
    }
    if (!name || name !== basename(name) || name.includes("..")) return null;
    return join(dir, name);
  }

  /** Lỗi ổ đĩa không làm hỏng thao tác của người dùng nên chỉ ghi nhận, không ném ra. */
  removeEmulationFile(url: string | null | undefined): boolean {
    const path = this.resolveEmulationFilePath(url);
    if (!path) return false;
    try {
      rmSync(path, { force: true });
      return true;
    } catch {
      return false;
    }
  }

  saveDocument(file: UploadedDocumentFile | undefined): UploadFileResponseDto {
    if (!file) {
      throw new BadRequestException("Chưa chọn file để tải lên.");
    }
    const originalExt = extname(file.originalname).toLowerCase();
    const mimeOk = ALLOWED_DOCUMENT_MIME_TYPES.has(file.mimetype);
    const extOk = ALLOWED_DOCUMENT_EXTS.has(originalExt);
    if (!mimeOk && !extOk) {
      throw new BadRequestException("Chỉ chấp nhận file PDF, DOC hoặc DOCX.");
    }
    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new BadRequestException(`File vượt quá giới hạn ${MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024)}MB.`);
    }

    const ext = extOk ? originalExt : (DOCUMENT_MIME_TO_EXT[file.mimetype] ?? ".pdf");
    const baseName = sanitizeFileNameForDisk(file.originalname.replace(/\.[^.]+$/, ""));
    const diskName = `${randomUUID()}-${baseName}${ext}`;

    mkdirSync(this.uploadLegalFilesDir, { recursive: true });
    writeFileSync(join(this.uploadLegalFilesDir, diskName), file.buffer);

    return {
      url: `/upload/${LEGAL_FILES_SUBDIR}/${diskName}`,
      fileName: decodeUploadFileName(file.originalname)
    };
  }
}
