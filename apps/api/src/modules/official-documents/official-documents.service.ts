import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { findAttachmentPhysicalPath, resolveAttachmentPhysicalPath } from "../../common/utils/attachment-path";
import { envDirOrProduction, PRODUCTION_DIRS } from "../../common/utils/env-dir";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import type {
  DocumentDirection,
  DocumentStatus,
  DocumentTypeDto,
  OfficialDocumentDetailDto,
  OfficialDocumentListItemDto,
  PaginatedResult,
  PaginationQuery,
  PublicOfficialDocumentDetailDto,
  PublicOfficialDocumentListItemDto
} from "@congdoan/types";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditLogService } from "../../common/audit-log.service";
import { CreateOfficialDocumentDto } from "./dto/create-official-document.dto";
import { UpdateOfficialDocumentDto } from "./dto/update-official-document.dto";

/** Tối thiểu những field cần đọc từ file multer — tự khai báo thay vì phụ thuộc gói @types/multer
 * (chưa cài trong repo) để không phải thêm dependency mới chỉ vì 1 type. Khớp đúng shape multer trả
 * về khi dùng memory storage (mặc định của FilesInterceptor khi không truyền `storage`) — xem
 * admin-official-documents.controller.ts. */
export interface UploadedAttachmentFile {
  originalname: string;
  buffer: Buffer;
  size: number;
  mimetype: string;
}

/** Giới hạn dung lượng mỗi file đính kèm mới upload qua admin — công văn/biểu mẫu thường là PDF/Word/
 * Excel scan, 25MB đủ rộng rãi cho các trường hợp thường gặp mà vẫn chặn được upload nhầm file quá khổ. */
const MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024;

/** Bỏ dấu phân cách thư mục và ký tự khác chữ/số/dấu chấm/gạch ngang khỏi tên file gốc trước khi ghép
 * vào tên file lưu trên đĩa — tên file gốc do người dùng chọn, KHÔNG được tin tưởng tuyệt đối (chặn
 * path traversal kiểu "../../x" hoặc ký tự đặc biệt gây lỗi trên NTFS). Tên hiển thị cho người dùng
 * (DocumentAttachment.fileName) vẫn giữ nguyên bản gốc, chỉ tên VẬT LÝ trên đĩa mới bị làm sạch. */
function sanitizeFileNameForDisk(name: string): string {
  const cleaned = name.replace(/[\\/]/g, "_").replace(/[^\w.-]+/g, "_");
  return cleaned.slice(-150) || "file";
}


const documentWithRelations = Prisma.validator<Prisma.OfficialDocumentDefaultArgs>()({
  include: { documentType: true, attachments: true }
});
type DocumentWithRelations = Prisma.OfficialDocumentGetPayload<typeof documentWithRelations>;

/**
 * Cột danh sách — KHÔNG lấy content/summary/processedByNames/sentToRaw (NVARCHAR(MAX)) và KHÔNG
 * kèm attachments. SELECT những cột đó rồi ORDER BY issuedAt, documentNumber, createdAt khiến
 * SQL Server xin memory grant rất lớn cho Sort (hay chờ RESOURCE_SEMAPHORE) dù UI chỉ cần 20 dòng.
 * Chi tiết công văn vẫn dùng documentWithRelations ở findOne.
 */
const listItemSelect = Prisma.validator<Prisma.OfficialDocumentSelect>()({
  id: true,
  title: true,
  documentNumber: true,
  direction: true,
  status: true,
  issuingOfficeName: true,
  isPublic: true,
  coverImageUrl: true,
  issuedAt: true,
  createdAt: true,
  documentType: { select: { id: true, name: true, description: true, parentId: true } }
});
type DocumentListRow = Prisma.OfficialDocumentGetPayload<{ select: typeof listItemSelect }>;

/** Khớp orderBy của list() quản trị — index (direction, issuedAt, documentNumber, createdAt). */
const adminListOrderBy: Prisma.OfficialDocumentOrderByWithRelationInput[] = [
  { issuedAt: "desc" },
  { documentNumber: "desc" },
  { createdAt: "desc" }
];

function toListItem(d: DocumentListRow): OfficialDocumentListItemDto {
  return {
    id: d.id,
    title: d.title,
    documentNumber: d.documentNumber,
    direction: d.direction as DocumentDirection,
    status: d.status as DocumentStatus,
    documentType: {
      id: d.documentType.id,
      name: d.documentType.name,
      description: d.documentType.description,
      parentId: d.documentType.parentId
    },
    issuingOfficeName: d.issuingOfficeName,
    isPublic: d.isPublic,
    coverImageUrl: d.coverImageUrl,
    issuedAt: d.issuedAt ? d.issuedAt.toISOString() : null,
    createdAt: d.createdAt.toISOString()
  };
}

/** Biến thể công khai — CỐ Ý bỏ status/priority/createdByName/processedByNames/sentToRaw (xem
 * PublicOfficialDocumentListItemDto trong packages/types/src/official-document.ts). */
function toPublicListItem(d: DocumentListRow): PublicOfficialDocumentListItemDto {
  return {
    id: d.id,
    title: d.title,
    documentNumber: d.documentNumber,
    direction: d.direction as DocumentDirection,
    documentType: {
      id: d.documentType.id,
      name: d.documentType.name,
      description: d.documentType.description,
      parentId: d.documentType.parentId
    },
    issuingOfficeName: d.issuingOfficeName,
    coverImageUrl: d.coverImageUrl,
    issuedAt: d.issuedAt ? d.issuedAt.toISOString() : null
  };
}

function toPublicDetail(d: DocumentWithRelations): PublicOfficialDocumentDetailDto {
  return {
    ...toPublicListItem(d),
    content: d.content,
    summary: d.summary,
    attachments: d.attachments.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      description: a.description,
      path: a.path,
      uploadedAt: a.uploadedAt ? a.uploadedAt.toISOString() : null
    }))
  };
}

const DIRECTION_LABEL: Record<DocumentDirection, string> = {
  DRAFT: "Dự thảo",
  OUTGOING: "Công văn đi",
  INCOMING: "Công văn đến"
};

const STATUS_LABEL: Record<DocumentStatus, string> = {
  SAVE_DRAFT: "Lưu nháp",
  SEND_DRAFT: "Nháp đã gửi",
  WAIT_PUBLISH: "Chờ phát hành",
  PUBLISHED: "Đã phát hành",
  PROCESSED: "Đã xử lý",
  PROCESSING: "Đang xử lý",
  SEND_AGAIN: "Gửi lại"
};

function formatViDate(value: Date | null): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh"
  }).format(value);
}

function issuedAtRange(issuedFrom?: string, issuedTo?: string): Prisma.DateTimeFilter | undefined {
  if (!issuedFrom && !issuedTo) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (issuedFrom) filter.gte = new Date(`${issuedFrom}T00:00:00.000`);
  if (issuedTo) filter.lte = new Date(`${issuedTo}T23:59:59.999`);
  return filter;
}

function toDetail(d: DocumentWithRelations): OfficialDocumentDetailDto {
  return {
    ...toListItem(d),
    content: d.content,
    summary: d.summary,
    priority: d.priority,
    sentAt: d.sentAt ? d.sentAt.toISOString() : null,
    receivedAt: d.receivedAt ? d.receivedAt.toISOString() : null,
    processStartAt: d.processStartAt ? d.processStartAt.toISOString() : null,
    processEndAt: d.processEndAt ? d.processEndAt.toISOString() : null,
    createdByName: d.createdByName,
    processedByNames: d.processedByNames,
    sentToRaw: d.sentToRaw,
    updatedAt: d.updatedAt.toISOString(),
    attachments: d.attachments.map((a) => ({
      id: a.id,
      fileName: a.fileName,
      description: a.description,
      path: a.path,
      uploadedAt: a.uploadedAt ? a.uploadedAt.toISOString() : null
    }))
  };
}

/**
 * CRUD "Công văn" — các method không có hậu tố "Public" chỉ dùng ở trang quản trị (yêu cầu JWT +
 * permission "document:*"). Các method *Public() phục vụ PublicOfficialDocumentsController (route
 * công khai /official-documents, không JWT) — CHỈ trả công văn isPublic=true và lược bỏ field nội bộ,
 * xem PublicOfficialDocumentListItemDto/DetailDto trong packages/types/src/official-document.ts.
 * Xem đầu domain block OFFICIALDOCUMENT trong prisma/schema.prisma để biết vì sao field được đặt
 * tên/map như vậy (đối chiếu trực tiếp từ code web cũ CV2/Document/*.cs).
 */
@Injectable()
export class OfficialDocumentsService {
  /// Thư mục gốc chứa file đính kèm công văn đã gộp trên server (xem deploy guide Bước 6.5 mục 3).
  /// Dev: "<cwd>/document-files". Production: inetpub nếu .env thiếu hoặc còn "./document-files".
  private readonly documentFilesDir = envDirOrProduction("DOCUMENT_FILES_DIR", join(process.cwd(), "document-files"));
  /// Trên production PHẢI trùng physical path IIS phục vụ /upload/images.
  private readonly uploadImagesDir = envDirOrProduction("UPLOAD_IMAGES_DIR", join(process.cwd(), "upload", "images"));
  /// Thư mục gốc site công khai (chứa upload/) — file biểu mẫu chuyển từ bài viết tin tức thường nằm
  /// "/upload/..." chứ không nằm trong document-files.
  private readonly publicWebDir = envDirOrProduction("PUBLIC_WEB_DIR", join(this.uploadImagesDir, "..", ".."));

  /** Thư mục khác cần dò khi DOCUMENT_FILES_DIR không khớp chỗ file thật sự được ghi (PM2 cwd=
   * apps/api nên "./document-files" nằm cạnh API, trong khi file cũ nằm ở inetpub). */
  private extraAttachmentBases(): string[] {
    return [
      this.publicWebDir,
      PRODUCTION_DIRS.DOCUMENT_FILES_DIR,
      PRODUCTION_DIRS.PUBLIC_WEB_DIR,
      join(process.cwd(), "document-files"),
      join(process.cwd(), "..", "..", "document-files")
    ];
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService
  ) {}

  async list(
    query: PaginationQuery & { documentTypeId?: string; direction?: DocumentDirection; status?: DocumentStatus }
  ): Promise<PaginatedResult<OfficialDocumentListItemDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where = this.adminListWhere(query);

    const [total, documents] = await Promise.all([
      this.prisma.officialDocument.count({ where }),
      this.prisma.officialDocument.findMany({
        where,
        select: listItemSelect,
        // Quản trị: ngày ban hành giảm dần, rồi số công văn giảm dần (cùng ngày).
        orderBy: adminListOrderBy,
        skip: (page - 1) * pageSize,
        take: pageSize
      })
    ]);

    return { items: documents.map(toListItem), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  /** Xuất toàn bộ công văn khớp bộ lọc màn quản trị (không phân trang) ra .xlsx. */
  async exportToXlsx(
    query: PaginationQuery & { documentTypeId?: string; direction?: DocumentDirection; status?: DocumentStatus }
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const documents = await this.prisma.officialDocument.findMany({
      where: this.adminListWhere(query),
      select: listItemSelect,
      orderBy: adminListOrderBy
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Hệ thống quản trị Công đoàn HYUTE";
    workbook.created = new Date();

    const sheetName = query.direction ? DIRECTION_LABEL[query.direction] : "Công văn";
    const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
    sheet.columns = [
      { header: "STT", key: "stt", width: 6 },
      { header: "Ngày ban hành", key: "issuedAt", width: 16 },
      { header: "Loại công văn", key: "documentType", width: 28 },
      { header: "Số công văn", key: "documentNumber", width: 22 },
      { header: "Tiêu đề", key: "title", width: 50 },
      { header: "Hướng", key: "direction", width: 16 },
      { header: "Trạng thái", key: "status", width: 18 },
      { header: "Đơn vị phát hành", key: "issuingOfficeName", width: 28 },
      { header: "Hiển thị", key: "isPublic", width: 12 },
      { header: "Ngày tạo", key: "createdAt", width: 16 }
    ];

    documents.forEach((doc, index) => {
      sheet.addRow({
        stt: index + 1,
        issuedAt: formatViDate(doc.issuedAt),
        documentType: doc.documentType.name,
        documentNumber: doc.documentNumber ?? "",
        title: doc.title,
        direction: DIRECTION_LABEL[doc.direction as DocumentDirection] ?? doc.direction,
        status: STATUS_LABEL[doc.status as DocumentStatus] ?? doc.status,
        issuingOfficeName: doc.issuingOfficeName ?? "",
        isPublic: doc.isPublic ? "Công khai" : "Nội bộ",
        createdAt: formatViDate(doc.createdAt)
      });
    });

    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    const suffix = query.direction === "INCOMING" ? "den" : query.direction === "OUTGOING" ? "di" : "tat-ca";
    return {
      buffer: Buffer.from(arrayBuffer),
      fileName: `cong-van-${suffix}-${new Date().toISOString().slice(0, 10)}.xlsx`
    };
  }

  private adminListWhere(
    query: PaginationQuery & { documentTypeId?: string; direction?: DocumentDirection; status?: DocumentStatus }
  ): Prisma.OfficialDocumentWhereInput {
    const search = query.search?.trim();
    return {
      ...(query.documentTypeId ? { documentTypeId: query.documentTypeId } : {}),
      ...(query.direction ? { direction: query.direction } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search } },
              { documentNumber: { contains: search } },
              { content: { contains: search } }
            ]
          }
        : {})
    };
  }

  async findOne(id: string): Promise<OfficialDocumentDetailDto> {
    const document = await this.prisma.officialDocument.findUnique({ where: { id }, ...documentWithRelations });
    if (!document) throw new NotFoundException("Không tìm thấy công văn.");
    return toDetail(document);
  }

  /** Công khai — CHỈ trả công văn isPublic=true (khớp ShowWeb=1 web cũ), dùng cho trang "Văn bản". */
  async listPublic(
    query: PaginationQuery & {
      documentTypeId?: string;
      direction?: DocumentDirection;
      issuedFrom?: string;
      issuedTo?: string;
    }
  ): Promise<PaginatedResult<PublicOfficialDocumentListItemDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const search = query.search?.trim();
    const issuedAtFilter = issuedAtRange(query.issuedFrom, query.issuedTo);
    const where: Prisma.OfficialDocumentWhereInput = {
      isPublic: true,
      ...(query.documentTypeId ? { documentTypeId: query.documentTypeId } : {}),
      ...(query.direction ? { direction: query.direction } : {}),
      ...(issuedAtFilter ? { issuedAt: issuedAtFilter } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search } },
              { documentNumber: { contains: search } },
              { summary: { contains: search } },
              { content: { contains: search } },
              { issuingOfficeName: { contains: search } }
            ]
          }
        : {})
    };

    const [total, documents] = await Promise.all([
      this.prisma.officialDocument.count({ where }),
      this.prisma.officialDocument.findMany({
        where,
        select: listItemSelect,
        orderBy: { issuedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize
      })
    ]);

    return { items: documents.map(toPublicListItem), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  /** Loại công văn đang có ít nhất 1 văn bản công khai — phục vụ bộ lọc tra cứu trang /van-ban. */
  async listPublicDocumentTypes(): Promise<DocumentTypeDto[]> {
    const types = await this.prisma.documentType.findMany({
      where: { documents: { some: { isPublic: true } } },
      orderBy: { name: "asc" }
    });
    return types.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      parentId: t.parentId
    }));
  }

  /** Công khai — danh sách "Kho biểu mẫu" (Tiện ích số, Phase 4a): mọi công văn isPublic=true thuộc
   * DocumentType "Biểu mẫu Công đoàn" (xem seed.ts). Tra theo TÊN thay vì hard-code id vì DocumentType
   * này được tạo lúc seed với id sinh tự động, không có legacyCode cố định để tham chiếu — cùng cách
   * làm với mục menu "Thông báo" ở seed.ts. orderBy createdAt (không phải issuedAt như listPublic())
   * vì biểu mẫu thường không có ngày ban hành, sắp theo issuedAt sẽ khiến hầu hết mục (issuedAt=null)
   * xếp lộn xộn. */
  async listPublicForms(
    query: PaginationQuery & { search?: string }
  ): Promise<PaginatedResult<PublicOfficialDocumentListItemDto>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const formsType = await this.prisma.documentType.findFirst({ where: { name: "Biểu mẫu Công đoàn" } });
    if (!formsType) {
      return { items: [], total: 0, page, pageSize, totalPages: 0 };
    }

    const where: Prisma.OfficialDocumentWhereInput = {
      isPublic: true,
      documentTypeId: formsType.id,
      ...(query.search ? { OR: [{ title: { contains: query.search } }, { summary: { contains: query.search } }] } : {})
    };

    const [total, documents] = await Promise.all([
      this.prisma.officialDocument.count({ where }),
      this.prisma.officialDocument.findMany({
        where,
        select: listItemSelect,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize
      })
    ]);

    return { items: documents.map(toPublicListItem), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async findOnePublic(id: string): Promise<PublicOfficialDocumentDetailDto> {
    const document = await this.prisma.officialDocument.findFirst({
      where: { id, isPublic: true },
      ...documentWithRelations
    });
    if (!document) throw new NotFoundException("Không tìm thấy công văn.");
    return toPublicDetail(document);
  }

  async create(dto: CreateOfficialDocumentDto, actorUserId: string): Promise<OfficialDocumentDetailDto> {
    const document = await this.prisma.officialDocument.create({
      data: {
        title: dto.title,
        documentNumber: dto.documentNumber,
        content: dto.content,
        summary: dto.summary,
        direction: dto.direction ?? "DRAFT",
        status: dto.status ?? "SAVE_DRAFT",
        priority: dto.priority,
        isPublic: dto.isPublic ?? false,
        coverImageUrl: dto.coverImageUrl,
        documentTypeId: dto.documentTypeId,
        issuingOfficeName: dto.issuingOfficeName,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        sentAt: dto.sentAt ? new Date(dto.sentAt) : undefined,
        receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : undefined,
        createdByName: null
      },
      ...documentWithRelations
    });
    await this.auditLog.record({ actorUserId, action: "create", entityType: "OfficialDocument", entityId: document.id });
    return toDetail(document);
  }

  async update(id: string, dto: UpdateOfficialDocumentDto, actorUserId: string): Promise<OfficialDocumentDetailDto> {
    await this.findOne(id);
    const document = await this.prisma.officialDocument.update({
      where: { id },
      data: {
        title: dto.title,
        documentNumber: dto.documentNumber,
        content: dto.content,
        summary: dto.summary,
        direction: dto.direction,
        status: dto.status,
        priority: dto.priority,
        isPublic: dto.isPublic,
        coverImageUrl: dto.coverImageUrl === undefined ? undefined : dto.coverImageUrl || null,
        documentTypeId: dto.documentTypeId,
        issuingOfficeName: dto.issuingOfficeName,
        issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
        sentAt: dto.sentAt ? new Date(dto.sentAt) : undefined,
        receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : undefined
      },
      ...documentWithRelations
    });
    await this.auditLog.record({ actorUserId, action: "update", entityType: "OfficialDocument", entityId: id });
    return toDetail(document);
  }

  async remove(id: string, actorUserId: string): Promise<void> {
    await this.findOne(id);
    await this.prisma.officialDocument.delete({ where: { id } });
    await this.auditLog.record({ actorUserId, action: "delete", entityType: "OfficialDocument", entityId: id });
  }

  /** Xác định file vật lý của 1 file đính kèm để controller stream về cho client tải xuống. */
  async getAttachmentForDownload(
    documentId: string,
    attachmentId: string
  ): Promise<{ fileName: string; physicalPath: string }> {
    const attachment = await this.prisma.documentAttachment.findFirst({
      where: { id: attachmentId, documentId }
    });
    if (!attachment) throw new NotFoundException("Không tìm thấy file đính kèm.");

    const physicalPath = findAttachmentPhysicalPath(
      this.documentFilesDir,
      attachment.path,
      this.extraAttachmentBases()
    );
    if (!physicalPath) {
      throw new NotFoundException(
        attachment.path.startsWith("admin-uploads/")
          ? "File đính kèm vừa tải lên không tìm thấy trên đĩa. Kiểm tra DOCUMENT_FILES_DIR trong .env (PM2 cwd là apps/api) và thư mục document-files/admin-uploads."
          : "File đính kèm không tồn tại trên server — có thể chưa copy đủ thư mục DocumentFiles từ web cũ (xem deploy guide Bước 6.5 mục 3)."
      );
    }
    return { fileName: attachment.fileName, physicalPath };
  }

  /** Giống getAttachmentForDownload() ở trên, nhưng thêm điều kiện document.isPublic=true — chặn tải
   * file đính kèm của công văn nội bộ qua route công khai (route công khai KHÔNG có JWT/permission
   * guard bảo vệ, nên phải tự kiểm tra isPublic ngay trong service thay vì dựa vào guard). */
  async getPublicAttachmentForDownload(
    documentId: string,
    attachmentId: string
  ): Promise<{ fileName: string; physicalPath: string }> {
    const document = await this.prisma.officialDocument.findFirst({ where: { id: documentId, isPublic: true } });
    if (!document) throw new NotFoundException("Không tìm thấy công văn.");
    return this.getAttachmentForDownload(documentId, attachmentId);
  }

  /** Upload 1 hoặc nhiều file đính kèm mới cho 1 công văn/biểu mẫu đã tồn tại — ghi file vào
   * "<documentFilesDir>/admin-uploads/<documentId>/<uuid>-<tên gốc đã làm sạch>" (KHÔNG đụng vào cây
   * thư mục DocumentFiles gộp từ web cũ) rồi tạo bản ghi DocumentAttachment tương ứng. path lưu dạng
   * tương đối "admin-uploads/..." nên getAttachmentForDownload() dùng lại được nguyên vẹn, không cần
   * sửa logic tải xuống đã có. */
  async addAttachments(
    documentId: string,
    files: UploadedAttachmentFile[],
    actorUserId: string
  ): Promise<OfficialDocumentDetailDto> {
    await this.findOne(documentId);
    if (!files.length) {
      throw new BadRequestException("Chưa chọn file nào để tải lên.");
    }
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
        throw new BadRequestException(
          `File "${file.originalname}" vượt quá giới hạn ${MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024)}MB.`
        );
      }
    }

    for (const file of files) {
      const diskName = `${randomUUID()}-${sanitizeFileNameForDisk(file.originalname)}`;
      const relPath = `admin-uploads/${documentId}/${diskName}`;
      const physicalPath = resolve(join(resolve(this.documentFilesDir), relPath));
      mkdirSync(dirname(physicalPath), { recursive: true });
      writeFileSync(physicalPath, file.buffer);

      await this.prisma.documentAttachment.create({
        data: {
          documentId,
          fileName: file.originalname,
          path: relPath,
          uploadedAt: new Date()
        }
      });
    }

    await this.auditLog.record({ actorUserId, action: "update", entityType: "OfficialDocument", entityId: documentId });
    return this.findOne(documentId);
  }

  /** Xoá 1 file đính kèm khỏi công văn. Luôn xoá bản ghi CSDL; CHỈ xoá file vật lý trên đĩa nếu path
   * nằm trong "admin-uploads/" (tức do chính endpoint upload ở trên tạo ra) — file đính kèm nhập từ
   * ETL web cũ nằm trong cây DocumentFiles dùng chung, KHÔNG được đụng tới dù admin xoá nhầm bản ghi. */
  async removeAttachment(documentId: string, attachmentId: string, actorUserId: string): Promise<void> {
    const attachment = await this.prisma.documentAttachment.findFirst({ where: { id: attachmentId, documentId } });
    if (!attachment) throw new NotFoundException("Không tìm thấy file đính kèm.");

    await this.prisma.documentAttachment.delete({ where: { id: attachmentId } });

    if (attachment.path.startsWith("admin-uploads/")) {
      try {
        const physicalPath = resolveAttachmentPhysicalPath(this.documentFilesDir, attachment.path);
        if (existsSync(physicalPath)) unlinkSync(physicalPath);
      } catch {
        // Best-effort — bản ghi CSDL đã xoá xong là quan trọng nhất; lỡ không xoá được file vật lý
        // (vd quyền NTFS) thì chỉ để lại rác trên đĩa, không chặn thao tác của admin.
      }
    }

    await this.auditLog.record({ actorUserId, action: "update", entityType: "OfficialDocument", entityId: documentId });
  }
}
