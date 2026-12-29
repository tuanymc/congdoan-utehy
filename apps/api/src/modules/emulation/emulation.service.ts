import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type {
  EmulationAssessmentDto,
  EmulationAssessmentListItemDto,
  EmulationAwardRules,
  EmulationAwardTypeDto,
  EmulationCampaignDetailDto,
  EmulationCampaignDto,
  EmulationCampaignKind,
  EmulationCouncilDto,
  EmulationDecisionDto,
  EmulationDossierFileDto,
  EmulationMyAwardDto,
  EmulationNominationDto,
  EmulationPriorAwardDto,
  EmulationQuotaReportDto,
  EmulationRubricItemDto,
  EmulationSubmitResultDto,
  EmulationUpperSubmissionDto,
  JwtAccessPayload
} from "@congdoan/types";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { decodeUploadFileName } from "../../common/utils/upload-file-name";
import { DepartmentMembersService } from "../union-directory/department-members.service";
import { UploadsService } from "../uploads/uploads.service";
import {
  classifyBoardTotal,
  evaluateQuotas,
  missingRequiredEvidence,
  nominationEligibility,
  quorumMet,
  sameLevelConflict,
  scoreWithinMax,
  type QuotaCounts
} from "./emulation-quota";
import {
  buildEmulationReport,
  isReportForm,
  isReportFormat,
  renderEmulationReport,
  reportContentType,
  type EmulationReportForm,
  type EmulationReportSource
} from "./emulation-reports";
import { buildDossierPdf, type DossierAttachment } from "./emulation-dossier-pdf";
import archiver from "archiver";
import type {
  AssignEmulationReviewerDto,
  CreateEmulationAwardBlockDto,
  CreateEmulationCampaignDto,
  CreateEmulationCouncilSessionDto,
  CreateEmulationDecisionDto,
  CreateEmulationNominationDto,
  CreateEmulationPriorAwardDto,
  CreateEmulationRubricItemDto,
  CreateEmulationUpperSubmissionDto,
  ReopenEmulationAssessmentDto,
  ReturnEmulationAssessmentDto,
  RevokeEmulationDecisionDto,
  SaveEmulationCouncilDto,
  UpdateEmulationBoardScoreDto,
  UpdateEmulationCampaignDto,
  UpdateEmulationMeetingDto,
  UpdateEmulationRubricItemDto,
  UpdateEmulationSelfScoreDto,
  UpdateEmulationUpperStatusDto
} from "./dto/emulation.dto";

const DOSSIER_FORMS: EmulationReportForm[] = ["bien-ban", "bang-cham", "danh-sach", "bao-cao"];

const SIGNED_DOSSIER_KINDS = [
  { kind: "MEETING_MINUTES", label: "Biên bản họp đã ký số" },
  { kind: "AWARD_LIST", label: "Danh sách khen thưởng đã ký số" },
  { kind: "ACHIEVEMENT_REPORT", label: "Báo cáo thành tích đã ký số" }
] as const;

const ASSESSMENT_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Chưa nộp",
  SUBMITTED: "Đã nộp",
  RETURNED: "Bị trả",
  SCORED: "Đã chấm",
  ACCEPTED: "Đã khóa"
};

const CLASSIFICATION_LABEL: Record<string, string> = {
  TOT: "Hoàn thành tốt nhiệm vụ",
  HOAN_THANH: "Hoàn thành nhiệm vụ",
  KHONG: "Không hoàn thành nhiệm vụ"
};

function fileSlug(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "don-vi"
  );
}

const COUNTING = ["SUBMITTED", "RETURNED", "ELIGIBLE", "COUNCIL_PROPOSED", "APPROVED", "SUBMITTED_UPPER", "UPPER_AWARDED"];
const nominationInclude = {
  department: true,
  member: { include: { profile: { select: { gender: true } } } },
  subjectDepartment: true,
  awardType: true,
  facts: true
} satisfies Prisma.EmulationNominationInclude;

type NominationRow = Prisma.EmulationNominationGetPayload<{ include: typeof nominationInclude }>;

function num(value: { toString(): string } | number | null | undefined): number | null {
  if (value == null) return null;
  return Number(value.toString());
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function parseRules(json: string | null): EmulationAwardRules | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as EmulationAwardRules;
  } catch {
    return null;
  }
}

function leavesOf<T extends { id: string; parentId: string | null }>(items: T[]): T[] {
  const parentIds = new Set(items.map((item) => item.parentId).filter((id): id is string => Boolean(id)));
  return items.filter((item) => !parentIds.has(item.id) && items.some((other) => other.id === item.id));
}

function requireRubricText(value: string, message: string): string {
  const text = value.trim();
  if (!text) throw new BadRequestException(message);
  return text;
}

function rethrowDuplicateRubricCode(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new BadRequestException("Mã tiêu chí đã tồn tại trong đợt này.");
  }
  throw error;
}

function scoreLocksRubricItem(score: {
  selfScore: { toString(): string } | number | null;
  boardScore: { toString(): string } | number | null;
  boardNote: string | null;
  evidence: unknown[];
}): boolean {
  return num(score.selfScore) != null || num(score.boardScore) != null || Boolean(score.boardNote?.trim()) || score.evidence.length > 0;
}

@Injectable()
export class EmulationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly departmentMembers: DepartmentMembersService,
    private readonly uploads: UploadsService
  ) {}

  async listCampaigns(): Promise<EmulationCampaignDto[]> {
    const rows = await this.prisma.emulationCampaign.findMany({
      orderBy: [{ year: "desc" }, { kind: "asc" }],
      include: { _count: { select: { assessments: true } } }
    });
    return rows.map((row) => this.toCampaign(row, row._count.assessments));
  }

  async createCampaign(dto: CreateEmulationCampaignDto): Promise<EmulationCampaignDto> {
    const row = await this.prisma.emulationCampaign.create({
      data: {
        year: dto.year,
        name: dto.name.trim(),
        kind: dto.kind,
        status: "DRAFT",
        departmentDeadline: dto.departmentDeadline ? new Date(dto.departmentDeadline) : null,
        upperLevelDeadline: dto.upperLevelDeadline ? new Date(dto.upperLevelDeadline) : null,
        creativeLaborDeadline: dto.creativeLaborDeadline ? new Date(dto.creativeLaborDeadline) : null,
        rubric: { create: {} }
      },
      include: { _count: { select: { assessments: true } } }
    });
    return this.toCampaign(row, row._count.assessments);
  }

  async updateCampaign(id: string, dto: UpdateEmulationCampaignDto): Promise<EmulationCampaignDto> {
    await this.requireCampaign(id);
    const row = await this.prisma.emulationCampaign.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        status: dto.status,
        departmentDeadline: dto.departmentDeadline === undefined ? undefined : dto.departmentDeadline ? new Date(dto.departmentDeadline) : null,
        upperLevelDeadline: dto.upperLevelDeadline === undefined ? undefined : dto.upperLevelDeadline ? new Date(dto.upperLevelDeadline) : null,
        creativeLaborDeadline:
          dto.creativeLaborDeadline === undefined ? undefined : dto.creativeLaborDeadline ? new Date(dto.creativeLaborDeadline) : null
      },
      include: { _count: { select: { assessments: true } } }
    });
    return this.toCampaign(row, row._count.assessments);
  }

  async removeCampaign(id: string): Promise<void> {
    const campaign = await this.requireCampaign(id);
    if (campaign.status !== "DRAFT") {
      throw new BadRequestException("Chỉ xóa được đợt đang ở trạng thái nháp.");
    }
    const rubric = await this.prisma.emulationRubric.findUnique({ where: { campaignId: id } });
    if (rubric) {
      await this.prisma.emulationRubricItem.deleteMany({ where: { rubricId: rubric.id } });
      await this.prisma.emulationRubric.delete({ where: { id: rubric.id } });
    }
    await this.prisma.emulationCampaign.delete({ where: { id } });
  }

  async addRubricItem(campaignId: string, dto: CreateEmulationRubricItemDto): Promise<EmulationRubricItemDto> {
    const rubric = await this.requireRubric(campaignId);
    const code = requireRubricText(dto.code, "Cần nhập mã tiêu chí.");
    const title = requireRubricText(dto.title, "Cần nhập tên tiêu chí.");
    if (dto.parentId) await this.assertRubricParent(campaignId, null, dto.parentId);
    try {
      const row = await this.prisma.emulationRubricItem.create({
        data: {
          rubricId: rubric.id,
          parentId: dto.parentId || null,
          code,
          title,
          guidance: dto.guidance?.trim() || null,
          maxPoints: dto.maxPoints,
          evidenceRequired: dto.evidenceRequired ?? "NONE",
          sortOrder: dto.sortOrder ?? 0
        }
      });
      return this.toRubricItem(row);
    } catch (error) {
      rethrowDuplicateRubricCode(error);
    }
  }

  async updateRubricItem(campaignId: string, itemId: string, dto: UpdateEmulationRubricItemDto): Promise<EmulationRubricItemDto> {
    const item = await this.requireRubricItem(campaignId, itemId);
    if (dto.parentId) await this.assertRubricParent(campaignId, item.id, dto.parentId);
    if (dto.maxPoints != null) await this.assertMaxCoversSavedScores(item.id, dto.maxPoints);
    try {
      const row = await this.prisma.emulationRubricItem.update({
        where: { id: item.id },
        data: {
          parentId: dto.parentId === undefined ? undefined : dto.parentId || null,
          code: dto.code === undefined ? undefined : requireRubricText(dto.code, "Cần nhập mã tiêu chí."),
          title: dto.title === undefined ? undefined : requireRubricText(dto.title, "Cần nhập tên tiêu chí."),
          guidance: dto.guidance === undefined ? undefined : dto.guidance?.trim() || null,
          maxPoints: dto.maxPoints,
          evidenceRequired: dto.evidenceRequired,
          sortOrder: dto.sortOrder
        }
      });
      return this.toRubricItem(row);
    } catch (error) {
      rethrowDuplicateRubricCode(error);
    }
  }

  async removeRubricItem(campaignId: string, itemId: string): Promise<void> {
    const item = await this.requireRubricItem(campaignId, itemId);
    const child = await this.prisma.emulationRubricItem.findFirst({ where: { parentId: item.id } });
    if (child) throw new BadRequestException("Nhóm còn tiêu chí con. Hãy bỏ các tiêu chí con trước.");
    const scores = await this.prisma.emulationAssessmentScore.findMany({
      where: { rubricItemId: item.id },
      include: { evidence: { select: { id: true } } }
    });
    if (scores.some((score) => scoreLocksRubricItem(score))) {
      throw new BadRequestException("Tiêu chí đã có điểm hoặc minh chứng đã lưu. Không xóa được.");
    }
    const assessmentIds = [...new Set(scores.map((score) => score.assessmentId))];
    await this.prisma.$transaction([
      this.prisma.emulationReviewerAssignment.deleteMany({ where: { rubricItemId: item.id } }),
      this.prisma.emulationAssessmentScore.deleteMany({ where: { rubricItemId: item.id } }),
      this.prisma.emulationRubricItem.delete({ where: { id: item.id } })
    ]);
    for (const assessmentId of assessmentIds) await this.refreshTotals(assessmentId);
  }

  async getDetail(campaignId: string): Promise<EmulationCampaignDetailDto> {
    const campaign = await this.requireCampaign(campaignId);
    const [rubricItems, departments, nominations, council, decisions, uppers, priors, blocks, reviewers, members, awardTypes] =
      await Promise.all([
        this.rubricItems(campaignId),
        this.prisma.unionDepartment.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
        this.prisma.emulationNomination.findMany({
          where: { campaignId },
          include: nominationInclude,
          orderBy: { createdAt: "asc" }
        }),
        this.loadCouncil(campaignId),
        this.loadDecisions(campaignId),
        this.loadUppers(campaignId),
        this.prisma.emulationPriorAward.findMany({ include: { awardType: true }, orderBy: [{ year: "desc" }, { subjectName: "asc" }] }),
        this.prisma.emulationAwardBlock.findMany({ include: { member: true, department: true }, orderBy: { createdAt: "desc" } }),
        this.prisma.emulationReviewerAssignment.findMany({
          where: { campaignId },
          include: { user: true, rubricItem: true }
        }),
        this.prisma.unionMember.findMany({
          select: { id: true, fullName: true, departmentId: true, profile: { select: { gender: true } } },
          orderBy: { fullName: "asc" }
        }),
        this.awardTypes()
      ]);
    const assessments = await this.listAssessments(campaignId, rubricItems, departments);
    const quota = await this.quotaReport(campaignId, null);
    return {
      campaign: this.toCampaign(campaign, assessments.filter((row) => row.id).length),
      rubric: rubricItems.map((item) => this.toRubricItem(item)),
      assessments,
      nominations: nominations.map((row) => this.toNomination(row)),
      quota,
      council,
      decisions,
      upperSubmissions: uppers,
      priorAwards: priors.map((row) => ({
        id: row.id,
        year: row.year,
        subjectName: row.subjectName,
        awardCode: row.awardType.code,
        awardName: row.awardType.name,
        decisionNumber: row.decisionNumber,
        memberId: row.memberId,
        departmentId: row.departmentId
      })),
      blocks: blocks.map((row) => ({
        id: row.id,
        memberId: row.memberId,
        memberName: row.member?.fullName ?? null,
        departmentId: row.departmentId,
        departmentName: row.department?.name ?? null,
        reason: row.reason,
        active: row.active,
        blockedUntil: iso(row.blockedUntil)
      })),
      reviewers: reviewers.map((row) => ({
        id: row.id,
        email: row.user.email,
        fullName: row.user.fullName,
        rubricItemId: row.rubricItemId,
        rubricCode: row.rubricItem.code
      })),
      awardTypes,
      departments: departments.map((row) => ({ id: row.id, name: row.name })),
      members: members.map((row) => ({
        id: row.id,
        fullName: row.fullName,
        departmentId: row.departmentId,
        gender: row.profile?.gender ?? null
      }))
    };
  }

  async listAssessments(
    campaignId: string,
    rubricItems?: Array<{ id: string; parentId: string | null; evidenceRequired: string }>,
    departments?: Array<{ id: string; name: string; sortOrder: number }>
  ): Promise<EmulationAssessmentListItemDto[]> {
    const items = rubricItems ?? (await this.rubricItems(campaignId));
    const leaves = leavesOf(items);
    const depts =
      departments ??
      (await this.prisma.unionDepartment.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }));
    const rows = await this.prisma.emulationDepartmentAssessment.findMany({
      where: { campaignId },
      include: { scores: { include: { evidence: true } }, department: true }
    });
    const byDept = new Map(rows.map((row) => [row.departmentId, row]));
    return depts.map((department) => {
      const row = byDept.get(department.id);
      if (!row) {
        return {
          id: null,
          departmentId: department.id,
          departmentName: department.name,
          status: null,
          selfTotal: null,
          boardTotal: null,
          classification: null,
          missingEvidenceCount: leaves.length
        };
      }
      const missingEvidenceCount = missingRequiredEvidence(
        leaves.map((leaf) => {
          const score = row.scores.find((item) => item.rubricItemId === leaf.id);
          const evidence = score?.evidence ?? [];
          return {
            evidenceRequired: leaf.evidenceRequired,
            imageCount: evidence.filter((file) => file.kind === "IMAGE").length,
            pdfCount: evidence.filter((file) => file.kind === "PDF").length,
            isLeaf: true
          };
        })
      );
      return {
        id: row.id,
        departmentId: department.id,
        departmentName: department.name,
        status: row.status as EmulationAssessmentListItemDto["status"],
        selfTotal: num(row.selfTotal),
        boardTotal: num(row.boardTotal),
        classification: row.classification as EmulationAssessmentListItemDto["classification"],
        missingEvidenceCount
      };
    });
  }

  async getAssessment(id: string): Promise<EmulationAssessmentDto> {
    const row = await this.prisma.emulationDepartmentAssessment.findUnique({
      where: { id },
      include: { department: true, scores: { include: { evidence: true } }, dossierFiles: true }
    });
    if (!row) throw new NotFoundException("Không tìm thấy phiếu chấm.");
    const items = await this.rubricItems(row.campaignId);
    return this.toAssessment(row, leavesOf(items).map((item) => item.id));
  }

  async exportAssessmentReport(id: string, form: string, format: string): Promise<{ buffer: Buffer; fileName: string; contentType: string }> {
    if (!isReportForm(form) || !isReportFormat(format)) {
      throw new BadRequestException("Biểu mẫu hoặc định dạng xuất không hợp lệ.");
    }
    const { source } = await this.loadReportSource(id);
    const report = buildEmulationReport(form, source);
    return {
      buffer: await renderEmulationReport(report, format),
      fileName: `${report.fileBase}.${format}`,
      contentType: reportContentType(format)
    };
  }

  async exportDossierPdf(id: string): Promise<{ buffer: Buffer; fileName: string }> {
    const { row, items, source } = await this.loadReportSource(id);
    const forms = [];
    for (const form of DOSSIER_FORMS) {
      const report = buildEmulationReport(form, source);
      forms.push({ title: report.title, pdf: await renderEmulationReport(report, "pdf") });
    }
    const attachment = (file: { fileUrl: string; fileName: string }, kind: "PDF" | "IMAGE"): DossierAttachment => ({
      fileName: decodeUploadFileName(file.fileName),
      path: this.uploads.resolveEmulationFilePath(file.fileUrl),
      kind
    });
    const buffer = await buildDossierPdf({
      campaignName: row.campaign.name,
      year: row.campaign.year,
      departmentName: row.department.name,
      statusLabel: ASSESSMENT_STATUS_LABEL[row.status] ?? row.status,
      selfTotal: source.selfTotal,
      boardTotal: source.boardTotal,
      classificationLabel: row.classification ? CLASSIFICATION_LABEL[row.classification] ?? row.classification : null,
      generatedAt: new Date(),
      forms,
      signed: SIGNED_DOSSIER_KINDS.map(({ kind, label }) => ({
        label,
        files: row.dossierFiles
          .filter((file) => file.kind === kind)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((file) => attachment(file, "PDF"))
      })),
      evidence: items.map((item) => {
        const score = row.scores.find((entry) => entry.rubricItemId === item.id);
        const files = [...(score?.evidence ?? [])].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        return {
          code: item.code,
          title: item.title,
          files: files.map((file) => attachment(file, file.kind === "IMAGE" ? "IMAGE" : "PDF"))
        };
      })
    });
    return { buffer, fileName: `ho-so-thi-dua-${fileSlug(row.department.name)}-${row.campaign.year}.pdf` };
  }

  /** Dựng lần lượt từng đơn vị và đẩy vào ZIP ngay để không giữ cả đợt trong bộ nhớ. */
  async streamCampaignDossiers(campaignId: string, output: NodeJS.WritableStream): Promise<void> {
    const campaign = await this.requireCampaign(campaignId);
    const rows = await this.prisma.emulationDepartmentAssessment.findMany({
      where: { campaignId },
      include: { department: true }
    });
    rows.sort(
      (a, b) => a.department.sortOrder - b.department.sortOrder || a.department.name.localeCompare(b.department.name, "vi")
    );
    const zip = archiver("zip", { zlib: { level: 6 } });
    const finished = new Promise<void>((resolve, reject) => {
      zip.on("error", reject);
      output.on("error", reject);
      output.on("finish", () => resolve());
      output.on("close", () => resolve());
    });
    zip.pipe(output);
    const width = String(rows.length).length;
    for (const [index, row] of rows.entries()) {
      if ((output as { destroyed?: boolean }).destroyed) break;
      const prefix = String(index + 1).padStart(Math.max(2, width), "0");
      const name = `${prefix}-${fileSlug(row.department.name)}.pdf`;
      try {
        const { buffer } = await this.exportDossierPdf(row.id);
        zip.append(buffer, { name });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        zip.append(`Không xuất được hồ sơ ${row.department.name}: ${reason}\n`, { name: `${prefix}-${fileSlug(row.department.name)}-LOI.txt` });
      }
    }
    if (rows.length === 0) zip.append(`Đợt ${campaign.name} chưa có hồ sơ công đoàn bộ phận nào.\n`, { name: "chua-co-ho-so.txt" });
    await zip.finalize();
    await finished;
  }

  async campaignDossiersFileName(campaignId: string): Promise<string> {
    const campaign = await this.requireCampaign(campaignId);
    return `ho-so-thi-dua-${campaign.year}.zip`;
  }

  private async loadReportSource(id: string) {
    const row = await this.prisma.emulationDepartmentAssessment.findUnique({
      where: { id },
      include: { department: true, campaign: true, scores: { include: { evidence: true } }, dossierFiles: true }
    });
    if (!row) throw new NotFoundException("Không tìm thấy phiếu chấm.");
    const items = leavesOf(await this.rubricItems(row.campaignId));
    const nominations = await this.prisma.emulationNomination.findMany({
      where: { campaignId: row.campaignId, departmentId: row.departmentId },
      include: { awardType: true, member: true, subjectDepartment: true },
      orderBy: { createdAt: "asc" }
    });
    const source: EmulationReportSource = {
      year: row.campaign.year,
      campaignName: row.campaign.name,
      departmentName: row.department.name,
      meetingDate: iso(row.meetingDate),
      attendeesCount: row.attendeesCount,
      rosterCount: row.rosterCount,
      quorumMet: row.quorumMet,
      summaryText: row.summaryText,
      limitationText: row.limitationText,
      directionText: row.directionText,
      selfTotal: num(row.selfTotal),
      boardTotal: num(row.boardTotal),
      classification: row.classification,
      rows: items.map((item) => {
        const score = row.scores.find((entry) => entry.rubricItemId === item.id);
        const evidence = score?.evidence ?? [];
        return {
          code: item.code,
          title: item.title,
          maxPoints: num(item.maxPoints) ?? 0,
          selfScore: num(score?.selfScore),
          boardScore: num(score?.boardScore),
          boardNote: score?.boardNote ?? null,
          imageCount: evidence.filter((file) => file.kind === "IMAGE").length,
          pdfCount: evidence.filter((file) => file.kind === "PDF").length
        };
      }),
      nominations: nominations.map((entry) => ({
        subjectName: entry.member?.fullName ?? entry.subjectDepartment?.name ?? row.department.name,
        awardName: entry.awardType.name,
        summary: entry.achievementSummary ?? "",
        status: entry.status,
        quotaExempt: entry.quotaExempt
      }))
    };
    return { row, items, source };
  }

  async workspace(user: JwtAccessPayload, campaignId?: string, departmentId?: string) {
    const campaign = campaignId
      ? await this.requireCampaign(campaignId)
      : await this.prisma.emulationCampaign.findFirst({ where: { status: "OPEN", kind: "ANNUAL" }, orderBy: { year: "desc" } });
    if (!campaign) throw new NotFoundException("Chưa có đợt thi đua đang mở.");
    const scope = await this.departmentMembers.getScope(user);
    const department = departmentId
      ? scope.departments.find((item) => item.id === departmentId)
      : scope.departments[0];
    if (!department) throw new ForbiddenException("Tài khoản chưa được gán công đoàn bộ phận để lập hồ sơ thi đua.");
    const assessment = await this.ensureAssessment(campaign.id, department.id);
    const detail = await this.getAssessment(assessment.id);
    const [awardTypes, nominations, quota, members] = await Promise.all([
      this.awardTypes(),
      this.prisma.emulationNomination.findMany({
        where: { campaignId: campaign.id, departmentId: department.id },
        include: nominationInclude,
        orderBy: { createdAt: "asc" }
      }),
      this.quotaReport(campaign.id, department.id),
      this.prisma.unionMember.findMany({
        where: { departmentId: department.id },
        select: { id: true, fullName: true, profile: { select: { gender: true } } },
        orderBy: { fullName: "asc" }
      })
    ]);
    const rubric = await this.rubricItems(campaign.id);
    return {
      campaign: this.toCampaign(campaign, 0),
      rubric: rubric.map((item) => this.toRubricItem(item)),
      assessment: detail,
      awardTypes,
      nominations: nominations.map((row) => this.toNomination(row)),
      quota,
      members: members.map((row) => ({ id: row.id, fullName: row.fullName, gender: row.profile?.gender ?? null }))
    };
  }

  async updateMeeting(user: JwtAccessPayload, assessmentId: string, dto: UpdateEmulationMeetingDto): Promise<EmulationAssessmentDto> {
    const row = await this.editableAssessment(user, assessmentId);
    const attendees = dto.attendeesCount === undefined ? row.attendeesCount : dto.attendeesCount;
    const roster = dto.rosterCount === undefined ? row.rosterCount : dto.rosterCount;
    await this.prisma.emulationDepartmentAssessment.update({
      where: { id: row.id },
      data: {
        meetingDate: dto.meetingDate === undefined ? undefined : dto.meetingDate ? new Date(dto.meetingDate) : null,
        attendeesCount: dto.attendeesCount === undefined ? undefined : dto.attendeesCount,
        rosterCount: dto.rosterCount === undefined ? undefined : dto.rosterCount,
        quorumMet: attendees != null && roster != null ? quorumMet(attendees, roster) : row.quorumMet,
        summaryText: dto.summaryText === undefined ? undefined : dto.summaryText,
        limitationText: dto.limitationText === undefined ? undefined : dto.limitationText,
        directionText: dto.directionText === undefined ? undefined : dto.directionText
      }
    });
    return this.getAssessment(row.id);
  }

  async updateSelfScore(user: JwtAccessPayload, assessmentId: string, itemId: string, dto: UpdateEmulationSelfScoreDto) {
    const assessment = await this.editableAssessment(user, assessmentId);
    const item = await this.leafItem(assessment.campaignId, itemId);
    if (dto.selfScore != null && !scoreWithinMax(dto.selfScore, num(item.maxPoints) ?? 0)) {
      throw new BadRequestException(`Điểm tự chấm không được vượt ${num(item.maxPoints)} điểm.`);
    }
    await this.prisma.emulationAssessmentScore.update({
      where: { assessmentId_rubricItemId: { assessmentId, rubricItemId: itemId } },
      data: { selfScore: dto.selfScore }
    });
    await this.refreshTotals(assessmentId);
    return this.getAssessment(assessmentId);
  }

  async updateBoardScore(user: JwtAccessPayload, assessmentId: string, itemId: string, dto: UpdateEmulationBoardScoreDto) {
    const assessment = await this.prisma.emulationDepartmentAssessment.findUnique({ where: { id: assessmentId } });
    if (!assessment) throw new NotFoundException("Không tìm thấy phiếu chấm.");
    if (assessment.status === "ACCEPTED") {
      throw new BadRequestException("Hồ sơ đã khóa. Bấm Mở khóa nếu cần sửa điểm.");
    }
    if (!["SUBMITTED", "RETURNED", "SCORED"].includes(assessment.status)) {
      throw new BadRequestException("Chỉ chấm được hồ sơ đã nộp.");
    }
    const item = await this.leafItem(assessment.campaignId, itemId);
    await this.assertReviewer(user, assessment.campaignId, item.parentId ?? item.id);
    if (dto.boardScore != null && !scoreWithinMax(dto.boardScore, num(item.maxPoints) ?? 0)) {
      throw new BadRequestException(`Điểm ban chấm không được vượt ${num(item.maxPoints)} điểm.`);
    }
    await this.prisma.emulationAssessmentScore.update({
      where: { assessmentId_rubricItemId: { assessmentId, rubricItemId: itemId } },
      data: {
        boardScore: dto.boardScore,
        boardNote: dto.boardNote === undefined ? undefined : dto.boardNote,
        boardScoredByUserId: user.sub,
        boardScoredAt: new Date()
      }
    });
    await this.refreshTotals(assessmentId);
    return this.getAssessment(assessmentId);
  }

  async addEvidence(user: JwtAccessPayload, assessmentId: string, itemId: string, kind: "IMAGE" | "PDF", fileUrl: string, fileName: string) {
    const assessment = await this.editableAssessment(user, assessmentId);
    await this.leafItem(assessment.campaignId, itemId);
    const score = await this.prisma.emulationAssessmentScore.findUnique({
      where: { assessmentId_rubricItemId: { assessmentId, rubricItemId: itemId } }
    });
    if (!score) throw new NotFoundException("Không tìm thấy dòng điểm.");
    await this.prisma.emulationAssessmentEvidence.create({
      data: { scoreId: score.id, kind, fileUrl, fileName, uploadedByUserId: user.sub }
    });
    return this.getAssessment(assessmentId);
  }

  async removeEvidence(user: JwtAccessPayload, evidenceId: string) {
    const evidence = await this.prisma.emulationAssessmentEvidence.findUnique({
      where: { id: evidenceId },
      include: { score: true }
    });
    if (!evidence) throw new NotFoundException("Không tìm thấy minh chứng.");
    await this.editableAssessment(user, evidence.score.assessmentId);
    await this.prisma.emulationAssessmentEvidence.delete({ where: { id: evidenceId } });
    this.uploads.removeEmulationFile(evidence.fileUrl);
    return this.getAssessment(evidence.score.assessmentId);
  }

  async removeDossier(user: JwtAccessPayload, fileId: string) {
    const file = await this.prisma.emulationDossierFile.findUnique({ where: { id: fileId } });
    if (!file?.assessmentId) throw new NotFoundException("Không tìm thấy hồ sơ.");
    const assessmentId = file.assessmentId;
    await this.editableAssessment(user, assessmentId);
    await this.prisma.emulationDossierFile.delete({ where: { id: fileId } });
    this.uploads.removeEmulationFile(file.fileUrl);
    return this.getAssessment(assessmentId);
  }

  async addDossier(
    user: JwtAccessPayload | null,
    assessmentId: string,
    kind: string,
    fileUrl: string,
    fileName: string,
    digitallySigned: boolean
  ) {
    if (user) await this.editableAssessment(user, assessmentId);
    await this.prisma.emulationDossierFile.create({
      data: { assessmentId, kind, fileUrl, fileName, digitallySigned, uploadedByUserId: user?.sub }
    });
    return this.getAssessment(assessmentId);
  }

  async submit(user: JwtAccessPayload, assessmentId: string): Promise<EmulationSubmitResultDto> {
    const assessment = await this.editableAssessment(user, assessmentId);
    const campaign = await this.requireCampaign(assessment.campaignId);
    const now = new Date();
    const reopened = assessment.reopenedUntil && assessment.reopenedUntil > now;
    if (campaign.status !== "OPEN") throw new BadRequestException("Đợt thi đua chưa mở hoặc đã đóng.");
    if (campaign.departmentDeadline && now > campaign.departmentDeadline && !reopened) {
      throw new BadRequestException("Đã quá hạn nộp hồ sơ. Liên hệ Văn phòng Công đoàn để được mở lại.");
    }
    if (!assessment.meetingDate || assessment.attendeesCount == null || assessment.rosterCount == null) {
      throw new BadRequestException("Cần nhập ngày họp, số có mặt và sĩ số.");
    }
    if (!quorumMet(assessment.attendeesCount, assessment.rosterCount)) {
      throw new BadRequestException("Cuộc họp chưa đủ hai phần ba đoàn viên có mặt.");
    }
    if (!assessment.summaryText?.trim() || !assessment.limitationText?.trim() || !assessment.directionText?.trim()) {
      throw new BadRequestException("Cần nhập kết quả, hạn chế và phương hướng của hội nghị tổng kết.");
    }
    const full = await this.getAssessment(assessmentId);
    const rubric = await this.rubricItems(campaign.id);
    const leafIds = new Set(leavesOf(rubric).map((item) => item.id));
    const missing = missingRequiredEvidence(
      rubric
        .filter((item) => leafIds.has(item.id))
        .map((item) => {
          const score = full.scores.find((row) => row.rubricItemId === item.id);
          return {
            evidenceRequired: item.evidenceRequired,
            imageCount: score?.evidence.filter((file) => file.kind === "IMAGE").length ?? 0,
            pdfCount: score?.evidence.filter((file) => file.kind === "PDF").length ?? 0,
            isLeaf: true
          };
        })
    );
    if (missing > 0) throw new BadRequestException(`Còn ${missing} tiêu chí thiếu ảnh hoặc PDF minh chứng.`);
    const minutes = full.dossierFiles.some((file) => file.kind === "MEETING_MINUTES" && file.digitallySigned);
    const awardList = full.dossierFiles.some((file) => file.kind === "AWARD_LIST" && file.digitallySigned);
    const report = full.dossierFiles.some((file) => file.kind === "ACHIEVEMENT_REPORT" && file.digitallySigned);
    if (!minutes || !awardList || !report) {
      throw new BadRequestException("Cần biên bản họp, danh sách khen thưởng và báo cáo thành tích đã ký số.");
    }
    const nominations = await this.prisma.emulationNomination.findMany({
      where: { campaignId: campaign.id, departmentId: assessment.departmentId, status: { in: ["DRAFT", "RETURNED", "INELIGIBLE"] } },
      include: nominationInclude
    });
    const warnings: string[] = [];
    for (const nomination of nominations) {
      const reasons = await this.eligibilityReasons(nomination, nominations);
      if (reasons.length) warnings.push(`${this.subjectLabel(nomination)}: ${reasons.join(" ")}`);
      await this.prisma.emulationNomination.update({
        where: { id: nomination.id },
        data: { eligibilityNote: reasons.join(" ") || null, status: reasons.length ? "INELIGIBLE" : "ELIGIBLE" }
      });
    }
    const quota = await this.quotaReport(campaign.id, assessment.departmentId);
    const unit = quota.lines.find((line) => line.code === "UNIT_INDIVIDUAL");
    if (unit?.exceeded) warnings.unshift(`${unit.label}: ${unit.used}/${unit.cap}, vượt chỉ tiêu.`);
    await this.prisma.emulationDepartmentAssessment.update({
      where: { id: assessmentId },
      data: { status: "SUBMITTED", submittedAt: now, returnedReason: null, quorumMet: true }
    });
    await this.refreshTotals(assessmentId);
    return { assessment: await this.getAssessment(assessmentId), warnings };
  }

  async returnAssessment(id: string, dto: ReturnEmulationAssessmentDto) {
    const row = await this.prisma.emulationDepartmentAssessment.findUnique({ where: { id } });
    if (!row || !["SUBMITTED", "SCORED"].includes(row.status)) {
      throw new BadRequestException("Chỉ trả hồ sơ đã nộp hoặc đã chấm.");
    }
    await this.prisma.emulationDepartmentAssessment.update({
      where: { id },
      data: { status: "RETURNED", returnedReason: dto.reason.trim() }
    });
    await this.prisma.emulationNomination.updateMany({
      where: { campaignId: row.campaignId, departmentId: row.departmentId, status: { in: ["ELIGIBLE", "SUBMITTED"] } },
      data: { status: "RETURNED" }
    });
    return this.getAssessment(id);
  }

  async acceptAssessment(id: string) {
    const row = await this.prisma.emulationDepartmentAssessment.findUnique({ where: { id } });
    if (!row || row.status !== "SCORED") throw new BadRequestException("Chỉ khóa được hồ sơ đã được ban chấm chấm đủ.");
    await this.prisma.emulationDepartmentAssessment.update({ where: { id }, data: { status: "ACCEPTED" } });
    return this.getAssessment(id);
  }

  /** Mở khóa để ban chấm sửa lại điểm; điểm đã chấm và hồ sơ đơn vị giữ nguyên. */
  async unlockAssessment(id: string) {
    const row = await this.prisma.emulationDepartmentAssessment.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Không tìm thấy phiếu chấm.");
    if (row.status !== "ACCEPTED") throw new BadRequestException("Hồ sơ chưa khóa.");
    await this.prisma.emulationDepartmentAssessment.update({
      where: { id },
      data: { status: row.boardTotal == null ? "SUBMITTED" : "SCORED" }
    });
    return this.getAssessment(id);
  }

  /**
   * Gia hạn để công đoàn bộ phận sửa và nộp lại đến `until`. Điểm ban chấm giữ nguyên; hồ sơ đã nộp,
   * đã chấm hoặc đã khóa chuyển về nháp để đơn vị sửa được. Đợt đã đóng được mở lại vì hệ thống chỉ
   * nhận hồ sơ khi đợt đang mở.
   */
  async reopenAssessment(id: string, dto: ReopenEmulationAssessmentDto) {
    const row = await this.prisma.emulationDepartmentAssessment.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Không tìm thấy phiếu chấm.");
    const until = this.futureDeadline(dto.reopenedUntil);
    await this.reopenCampaignIfClosed(row.campaignId);
    await this.prisma.emulationDepartmentAssessment.update({ where: { id }, data: this.reopenData(row.status, until) });
    return this.getAssessment(id);
  }

  /** Gia hạn cho mọi công đoàn bộ phận của đợt, kể cả đơn vị chưa mở phiếu. */
  async reopenCampaignAssessments(campaignId: string, dto: ReopenEmulationAssessmentDto) {
    await this.requireCampaign(campaignId);
    const until = this.futureDeadline(dto.reopenedUntil);
    await this.reopenCampaignIfClosed(campaignId);
    const departments = await this.prisma.unionDepartment.findMany({ select: { id: true } });
    const existing = await this.prisma.emulationDepartmentAssessment.findMany({ where: { campaignId } });
    const byDepartment = new Map(existing.map((row) => [row.departmentId, row]));
    for (const department of departments) {
      const row = byDepartment.get(department.id);
      if (row) {
        await this.prisma.emulationDepartmentAssessment.update({ where: { id: row.id }, data: this.reopenData(row.status, until) });
      } else {
        await this.prisma.emulationDepartmentAssessment.create({
          data: { campaignId, departmentId: department.id, reopenedUntil: until }
        });
      }
    }
    return { count: departments.length, reopenedUntil: until.toISOString() };
  }

  private futureDeadline(value: string): Date {
    const until = new Date(value);
    if (!(until.getTime() > Date.now())) throw new BadRequestException("Thời hạn gia hạn phải sau thời điểm hiện tại.");
    return until;
  }

  private async reopenCampaignIfClosed(campaignId: string) {
    const campaign = await this.requireCampaign(campaignId);
    if (campaign.status === "FINALIZED") throw new BadRequestException("Đợt đã chốt, không gia hạn được.");
    if (campaign.status !== "OPEN") {
      await this.prisma.emulationCampaign.update({ where: { id: campaignId }, data: { status: "OPEN" } });
    }
  }

  private reopenData(status: string, until: Date) {
    if (status === "DRAFT" || status === "RETURNED") return { reopenedUntil: until };
    return { status: "DRAFT", reopenedUntil: until, returnedReason: null };
  }

  async createNomination(user: JwtAccessPayload | null, campaignId: string, dto: CreateEmulationNominationDto, departmentId?: string) {
    const award = await this.prisma.emulationAwardType.findUnique({ where: { id: dto.awardTypeId } });
    if (!award) throw new NotFoundException("Không tìm thấy hình thức khen thưởng.");
    if (award.subjectType !== dto.subjectType) {
      throw new BadRequestException("Hình thức khen không khớp đối tượng cá nhân hoặc tập thể.");
    }
    let ownerDepartmentId = departmentId ?? null;
    if (user && dto.proposedBy !== "STANDING_COMMITTEE") {
      const scope = await this.departmentMembers.getScope(user);
      const department = scope.departments.find((item) => item.id === departmentId) ?? scope.departments[0];
      if (!department) throw new ForbiddenException("Tài khoản chưa được gán công đoàn bộ phận.");
      ownerDepartmentId = department.id;
    }
    if (dto.subjectType === "INDIVIDUAL" && !dto.memberId) throw new BadRequestException("Chọn đoàn viên được đề xuất.");
    if (dto.subjectType === "COLLECTIVE" && !dto.subjectDepartmentId && !ownerDepartmentId) {
      throw new BadRequestException("Chọn tập thể được đề xuất.");
    }
    if (dto.quotaExempt && !dto.concurrentPosition?.trim()) {
      throw new BadRequestException("Đề xuất ngoài chỉ tiêu đơn vị phải ghi chức vụ kiêm nhiệm.");
    }
    const member = dto.memberId
      ? await this.prisma.unionMember.findUnique({ where: { id: dto.memberId }, include: { profile: { select: { gender: true } } } })
      : null;
    if (dto.memberId && ownerDepartmentId && member?.departmentId !== ownerDepartmentId && dto.proposedBy !== "STANDING_COMMITTEE") {
      throw new BadRequestException("Đoàn viên không thuộc công đoàn bộ phận đề xuất.");
    }
    const created = await this.prisma.emulationNomination.create({
      data: {
        campaignId,
        departmentId: ownerDepartmentId,
        subjectType: dto.subjectType,
        memberId: dto.memberId || null,
        subjectDepartmentId: dto.subjectType === "COLLECTIVE" ? dto.subjectDepartmentId || ownerDepartmentId : null,
        awardTypeId: award.id,
        proposedBy: dto.proposedBy ?? (user ? "DEPARTMENT" : "STANDING_COMMITTEE"),
        quotaExempt: dto.quotaExempt ?? false,
        concurrentPosition: dto.concurrentPosition?.trim() || null,
        isFemale: dto.isFemale ?? member?.profile?.gender === "Nữ",
        achievementSummary: dto.achievementSummary?.trim() || null,
        status: "DRAFT",
        facts: {
          create: {
            taskCompletionLevel: dto.taskCompletionLevel ?? null,
            innovationCount: dto.innovationCount ?? 0,
            innovationNote: dto.innovationNote ?? null,
            unionSeniorityYears: dto.unionSeniorityYears ?? null,
            disciplineFree: dto.disciplineFree ?? true
          }
        }
      },
      include: nominationInclude
    });
    return this.toNomination(created);
  }

  async removeNomination(user: JwtAccessPayload | null, id: string) {
    const row = await this.prisma.emulationNomination.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Không tìm thấy đề xuất.");
    if (!["DRAFT", "RETURNED", "INELIGIBLE", "ELIGIBLE"].includes(row.status)) {
      throw new BadRequestException("Chỉ xóa được đề xuất chưa được hội đồng xét.");
    }
    if (user && row.departmentId) {
      const scope = await this.departmentMembers.getScope(user);
      if (!scope.departments.some((item) => item.id === row.departmentId)) throw new ForbiddenException("Không đúng công đoàn bộ phận.");
      const assessment = await this.prisma.emulationDepartmentAssessment.findUnique({
        where: { campaignId_departmentId: { campaignId: row.campaignId, departmentId: row.departmentId } }
      });
      if (assessment && !["DRAFT", "RETURNED"].includes(assessment.status)) {
        throw new BadRequestException("Hồ sơ đã nộp, chưa được trả lại để sửa.");
      }
    }
    await this.prisma.emulationNominationFact.deleteMany({ where: { nominationId: id } });
    await this.prisma.emulationDossierFile.deleteMany({ where: { nominationId: id } });
    await this.prisma.emulationNomination.delete({ where: { id } });
  }

  async rejectNomination(id: string, note?: string | null) {
    await this.prisma.emulationNomination.update({
      where: { id },
      data: { status: "REJECTED", eligibilityNote: note ?? null }
    });
  }

  async saveCouncil(campaignId: string, dto: SaveEmulationCouncilDto): Promise<EmulationCouncilDto> {
    if (dto.members.length < 1 || dto.members.length > 9) {
      throw new BadRequestException("Hội đồng có từ 1 đến 9 thành viên.");
    }
    if (dto.members.filter((member) => member.roleTitle === "CHAIR").length !== 1) {
      throw new BadRequestException("Hội đồng cần đúng một chủ tịch.");
    }
    const council = await this.prisma.emulationCouncil.upsert({
      where: { campaignId },
      update: {},
      create: { campaignId }
    });
    await this.prisma.emulationCouncilMember.deleteMany({ where: { councilId: council.id } });
    await this.prisma.emulationCouncilMember.createMany({
      data: dto.members.map((member) => ({
        councilId: council.id,
        userId: member.userId || null,
        fullName: member.fullName.trim(),
        roleTitle: member.roleTitle
      }))
    });
    return (await this.loadCouncil(campaignId))!;
  }

  async createSession(campaignId: string, dto: CreateEmulationCouncilSessionDto) {
    const council = await this.prisma.emulationCouncil.findUnique({ where: { campaignId } });
    if (!council) throw new BadRequestException("Chưa lập hội đồng cho đợt này.");
    const session = await this.prisma.emulationCouncilSession.create({
      data: {
        councilId: council.id,
        heldAt: new Date(dto.heldAt),
        note: dto.note ?? null,
        minutesFileUrl: dto.minutesFileUrl ?? null,
        items: { create: dto.items.map((item) => ({ nominationId: item.nominationId, result: item.result, note: item.note ?? null })) }
      }
    });
    for (const item of dto.items) {
      const status = item.result === "PROPOSE_APPROVE" ? "COUNCIL_PROPOSED" : item.result === "PROPOSE_REJECT" ? "REJECTED" : "ELIGIBLE";
      await this.prisma.emulationNomination.update({ where: { id: item.nominationId }, data: { status, eligibilityNote: item.note ?? undefined } });
    }
    return session.id;
  }

  async createDecision(campaignId: string, dto: CreateEmulationDecisionDto): Promise<EmulationDecisionDto> {
    const nominations = await this.prisma.emulationNomination.findMany({
      where: { id: { in: dto.nominationIds }, campaignId },
      include: nominationInclude
    });
    if (dto.nominationIds.length === 0) throw new BadRequestException("Chọn ít nhất một đề xuất.");
    if (nominations.length !== dto.nominationIds.length) throw new BadRequestException("Danh sách đề xuất không thuộc đợt này.");
    if (dto.issuer === "BCH_TRUONG") {
      const quota = await this.quotaReport(campaignId, null);
      const blocked = quota.lines.filter((line) => ["SCHOOL", "HTXS", "WOMEN"].includes(line.code) && line.exceeded);
      if (blocked.length) throw new BadRequestException(blocked.map((line) => line.label + " đang vượt chỉ tiêu.").join(" "));
    }
    const decision = await this.prisma.emulationDecision.create({
      data: {
        campaignId,
        number: dto.number.trim(),
        signedDate: new Date(dto.signedDate),
        issuer: dto.issuer,
        fileUrl: dto.fileUrl ?? null,
        items: {
          create: nominations.map((row) => ({
            nominationId: row.id,
            memberId: row.memberId,
            departmentId: row.subjectDepartmentId ?? row.departmentId,
            awardTypeId: row.awardTypeId,
            subjectName: this.subjectLabel(row)
          }))
        }
      },
      include: { items: { include: { awardType: true } } }
    });
    const next = dto.issuer === "BCH_TRUONG" ? "APPROVED" : "UPPER_AWARDED";
    await this.prisma.emulationNomination.updateMany({ where: { id: { in: dto.nominationIds } }, data: { status: next } });
    return this.toDecision(decision);
  }

  async revokeDecision(id: string, dto: RevokeEmulationDecisionDto) {
    const decision = await this.prisma.emulationDecision.findUnique({ where: { id }, include: { items: true } });
    if (!decision) throw new NotFoundException("Không tìm thấy quyết định.");
    if (!dto.reason.trim()) throw new BadRequestException("Cần lý do thu hồi.");
    await this.prisma.emulationDecision.update({
      where: { id },
      data: { status: "REVOKED", revocationReason: dto.reason.trim(), revocationFileUrl: dto.fileUrl ?? null, revokedAt: new Date() }
    });
    const nominationIds = decision.items.map((item) => item.nominationId).filter((item): item is string => Boolean(item));
    if (nominationIds.length) {
      await this.prisma.emulationNomination.updateMany({ where: { id: { in: nominationIds } }, data: { status: "REVOKED" } });
    }
  }

  async createUpper(campaignId: string, dto: CreateEmulationUpperSubmissionDto): Promise<EmulationUpperSubmissionDto> {
    if (dto.nominationIds.length === 0) throw new BadRequestException("Chọn đề xuất để trình cấp trên.");
    const quota = await this.quotaReport(campaignId, null);
    const blocked = quota.lines.filter((line) => line.code.startsWith("CERTIFICATE") && line.exceeded);
    if (blocked.length) throw new BadRequestException(blocked.map((line) => line.label + " đang vượt chỉ tiêu.").join(" "));
    const row = await this.prisma.emulationUpperSubmission.create({
      data: {
        campaignId,
        target: dto.target,
        title: dto.title.trim(),
        note: dto.note ?? null,
        nominations: { create: dto.nominationIds.map((nominationId) => ({ nominationId })) }
      },
      include: { nominations: true, files: true }
    });
    await this.prisma.emulationNomination.updateMany({
      where: { id: { in: dto.nominationIds } },
      data: { status: "SUBMITTED_UPPER" }
    });
    return this.toUpper(row);
  }

  async addUpperFile(id: string, fileUrl: string, fileName: string) {
    await this.prisma.emulationDossierFile.create({
      data: { upperSubmissionId: id, kind: "SUBMISSION", fileUrl, fileName, digitallySigned: true }
    });
    const row = await this.prisma.emulationUpperSubmission.findUnique({
      where: { id },
      include: { nominations: true, files: true }
    });
    if (!row) throw new NotFoundException("Không tìm thấy hồ sơ trình cấp trên.");
    return this.toUpper(row);
  }

  async updateUpperStatus(id: string, dto: UpdateEmulationUpperStatusDto) {
    const row = await this.prisma.emulationUpperSubmission.update({
      where: { id },
      data: { status: dto.status },
      include: { nominations: true, files: true }
    });
    return this.toUpper(row);
  }

  async createPrior(dto: CreateEmulationPriorAwardDto): Promise<EmulationPriorAwardDto> {
    const award = await this.prisma.emulationAwardType.findUnique({ where: { id: dto.awardTypeId } });
    if (!award) throw new NotFoundException("Không tìm thấy hình thức khen thưởng.");
    const row = await this.prisma.emulationPriorAward.create({
      data: {
        year: dto.year,
        awardTypeId: award.id,
        subjectName: dto.subjectName.trim(),
        decisionNumber: dto.decisionNumber ?? null,
        memberId: dto.memberId || null,
        departmentId: dto.departmentId || null
      }
    });
    return {
      id: row.id,
      year: row.year,
      subjectName: row.subjectName,
      awardCode: award.code,
      awardName: award.name,
      decisionNumber: row.decisionNumber,
      memberId: row.memberId,
      departmentId: row.departmentId
    };
  }

  async createBlock(dto: CreateEmulationAwardBlockDto) {
    if (!dto.memberId && !dto.departmentId) throw new BadRequestException("Chọn cá nhân hoặc tập thể bị chặn.");
    return this.prisma.emulationAwardBlock.create({
      data: {
        memberId: dto.memberId || null,
        departmentId: dto.departmentId || null,
        reason: dto.reason.trim(),
        blockedUntil: dto.blockedUntil ? new Date(dto.blockedUntil) : null
      }
    });
  }

  async liftBlock(id: string) {
    await this.prisma.emulationAwardBlock.update({ where: { id }, data: { active: false } });
  }

  async assignReviewer(campaignId: string, dto: AssignEmulationReviewerDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.trim().toLowerCase() } });
    if (!user) throw new NotFoundException("Không tìm thấy tài khoản theo email.");
    await this.prisma.emulationReviewerAssignment.upsert({
      where: { campaignId_userId_rubricItemId: { campaignId, userId: user.id, rubricItemId: dto.rubricItemId } },
      update: {},
      create: { campaignId, userId: user.id, rubricItemId: dto.rubricItemId }
    });
  }

  async removeReviewer(id: string) {
    await this.prisma.emulationReviewerAssignment.delete({ where: { id } });
  }

  async myAwards(user: JwtAccessPayload): Promise<EmulationMyAwardDto[]> {
    const member = await this.prisma.unionMember.findFirst({ where: { userId: user.sub } });
    if (!member) return [];
    const [items, priors] = await Promise.all([
      this.prisma.emulationDecisionItem.findMany({
        where: { memberId: member.id },
        include: { awardType: true, decision: { include: { campaign: true } }, nomination: true }
      }),
      this.prisma.emulationPriorAward.findMany({ where: { memberId: member.id }, include: { awardType: true } })
    ]);
    return [
      ...items.map((item) => ({
        year: item.decision.campaign?.year ?? item.decision.signedDate.getFullYear(),
        awardName: item.awardType.name,
        awardCode: item.awardType.code,
        decisionNumber: item.decision.number,
        status: item.decision.status === "REVOKED" ? "REVOKED" : (item.nomination?.status ?? "APPROVED"),
        issuer: item.decision.issuer
      })),
      ...priors.map((item) => ({
        year: item.year,
        awardName: item.awardType.name,
        awardCode: item.awardType.code,
        decisionNumber: item.decisionNumber,
        status: "PRIOR",
        issuer: null
      }))
    ].sort((a, b) => b.year - a.year);
  }

  async quotaReport(campaignId: string, departmentId: string | null): Promise<EmulationQuotaReportDto> {
    const campaign = await this.requireCampaign(campaignId);
    const [schoolMemberCount, departmentMemberCount, nominations, totDepartmentCount] = await Promise.all([
      this.prisma.unionMember.count(),
      departmentId ? this.prisma.unionMember.count({ where: { departmentId } }) : Promise.resolve(0),
      this.prisma.emulationNomination.findMany({ where: { campaignId }, include: { awardType: true } }),
      this.prisma.emulationDepartmentAssessment.count({ where: { campaignId, classification: "TOT" } })
    ]);
    const counting = nominations.filter((row) => COUNTING.includes(row.status) || (departmentId != null && row.departmentId === departmentId && row.status === "DRAFT"));
    const counts: QuotaCounts = {
      departmentMemberCount,
      schoolMemberCount,
      unitIndividualNominations: counting.filter((row) => row.departmentId === departmentId && row.awardType.countsUnitQuota && !row.quotaExempt).length,
      schoolAwardNominations: nominations.filter((row) => COUNTING.includes(row.status) && row.awardType.countsSchoolQuota).length,
      totDepartmentCount,
      htxsNominations: nominations.filter((row) => COUNTING.includes(row.status) && row.awardType.code === "CDBP_HTXS").length,
      womenGvnNominations: nominations.filter((row) => row.awardType.countsWomenQuota && row.isFemale && !["REJECTED", "REVOKED"].includes(row.status)).length,
      womenGvnApproved: nominations.filter((row) => row.awardType.countsWomenQuota && row.isFemale && ["APPROVED", "UPPER_AWARDED", "COUNCIL_PROPOSED"].includes(row.status)).length,
      certificateNominations: nominations.filter((row) => COUNTING.includes(row.status) && row.awardType.countsCertificateQuota).length,
      certificateCollectiveNominations: nominations.filter(
        (row) => COUNTING.includes(row.status) && row.awardType.countsCertificateQuota && row.subjectType === "COLLECTIVE"
      ).length
    };
    void campaign;
    return { lines: evaluateQuotas(counts) };
  }

  private async eligibilityReasons(nomination: NominationRow, batch: NominationRow[]): Promise<string[]> {
    const blocked = await this.isBlocked(nomination.memberId, nomination.subjectDepartmentId ?? nomination.departmentId);
    const years = await this.yearsByCode(nomination.memberId, nomination.subjectDepartmentId);
    const siblings = batch.filter((row) => row.id !== nomination.id && this.sameSubject(row, nomination));
    const campaign = await this.requireCampaign(nomination.campaignId);
    const ownYears = years.get(nomination.awardType.code) ?? new Set<number>();
    ownYears.add(campaign.year);
    years.set(nomination.awardType.code, ownYears);
    for (const sibling of siblings) {
      const set = years.get(sibling.awardType.code) ?? new Set<number>();
      set.add(campaign.year);
      years.set(sibling.awardType.code, set);
    }
    const prior: Record<string, number[]> = {};
    for (const [code, set] of years) prior[code] = [...set];
    const existing = siblings
      .filter((row) => !["REJECTED", "REVOKED", "INELIGIBLE"].includes(row.status))
      .map((row) => ({ level: row.awardType.level, track: row.awardType.track, code: row.awardType.code }));
    return nominationEligibility({
      rules: parseRules(nomination.awardType.rulesJson),
      year: campaign.year,
      priorYearsByCode: prior,
      sameYearAwardCodes: siblings.map((row) => row.awardType.code),
      innovationCount: nomination.facts?.innovationCount ?? 0,
      seniorityYears: nomination.facts?.unionSeniorityYears ?? null,
      disciplineFree: nomination.facts?.disciplineFree ?? true,
      blocked,
      levelConflict: sameLevelConflict(existing, {
        level: nomination.awardType.level,
        track: nomination.awardType.track,
        code: nomination.awardType.code
      })
    });
  }

  private async yearsByCode(memberId: string | null, departmentId: string | null) {
    const map = new Map<string, Set<number>>();
    const add = (code: string, year: number) => {
      const set = map.get(code) ?? new Set<number>();
      set.add(year);
      map.set(code, set);
    };
    const priors = await this.prisma.emulationPriorAward.findMany({
      where: memberId ? { memberId } : { departmentId: departmentId ?? undefined },
      include: { awardType: true }
    });
    for (const row of priors) add(row.awardType.code, row.year);
    const items = await this.prisma.emulationDecisionItem.findMany({
      where: {
        decision: { status: "ACTIVE" },
        ...(memberId ? { memberId } : { departmentId: departmentId ?? undefined })
      },
      include: { awardType: true, decision: { include: { campaign: true } } }
    });
    for (const row of items) add(row.awardType.code, row.decision.campaign?.year ?? row.decision.signedDate.getFullYear());
    return map;
  }

  private async isBlocked(memberId: string | null, departmentId: string | null): Promise<boolean> {
    if (!memberId && !departmentId) return false;
    const now = new Date();
    const row = await this.prisma.emulationAwardBlock.findFirst({
      where: {
        active: true,
        OR: [...(memberId ? [{ memberId }] : []), ...(departmentId ? [{ departmentId }] : [])],
        AND: [{ OR: [{ blockedUntil: null }, { blockedUntil: { gt: now } }] }]
      }
    });
    return Boolean(row);
  }

  private sameSubject(left: NominationRow, right: NominationRow): boolean {
    if (left.subjectType !== right.subjectType) return false;
    if (left.subjectType === "INDIVIDUAL") return left.memberId != null && left.memberId === right.memberId;
    return (left.subjectDepartmentId ?? left.departmentId) === (right.subjectDepartmentId ?? right.departmentId);
  }

  private subjectLabel(row: { member?: { fullName: string } | null; subjectDepartment?: { name: string } | null; department?: { name: string } | null }): string {
    return row.member?.fullName || row.subjectDepartment?.name || row.department?.name || "Đối tượng";
  }

  private async assertReviewer(user: JwtAccessPayload, campaignId: string, groupId: string) {
    if (user.roles.includes("ADMIN")) return;
    const assigned = await this.prisma.emulationReviewerAssignment.findMany({ where: { campaignId, rubricItemId: groupId } });
    if (assigned.length === 0) return;
    if (!assigned.some((row) => row.userId === user.sub)) {
      throw new ForbiddenException("Nhóm tiêu chí này được giao cho ban chấm khác.");
    }
  }

  private async editableAssessment(user: JwtAccessPayload, assessmentId: string) {
    const row = await this.prisma.emulationDepartmentAssessment.findUnique({ where: { id: assessmentId } });
    if (!row) throw new NotFoundException("Không tìm thấy phiếu chấm.");
    const scope = await this.departmentMembers.getScope(user);
    if (!scope.departments.some((item) => item.id === row.departmentId)) {
      throw new ForbiddenException("Không đúng công đoàn bộ phận.");
    }
    if (!["DRAFT", "RETURNED"].includes(row.status)) {
      throw new BadRequestException("Hồ sơ đã nộp, chưa được trả lại để sửa.");
    }
    return row;
  }

  private async ensureAssessment(campaignId: string, departmentId: string) {
    const existing = await this.prisma.emulationDepartmentAssessment.findUnique({
      where: { campaignId_departmentId: { campaignId, departmentId } }
    });
    const assessment =
      existing ??
      (await this.prisma.emulationDepartmentAssessment.create({ data: { campaignId, departmentId } }));
    const rubric = await this.requireRubric(campaignId);
    const items = await this.prisma.emulationRubricItem.findMany({ where: { rubricId: rubric.id } });
    const leafIds = leavesOf(items).map((item) => item.id);
    const scores = await this.prisma.emulationAssessmentScore.findMany({ where: { assessmentId: assessment.id } });
    const have = new Set(scores.map((score) => score.rubricItemId));
    const missing = leafIds.filter((id) => !have.has(id));
    if (missing.length) {
      await this.prisma.emulationAssessmentScore.createMany({
        data: missing.map((rubricItemId) => ({ assessmentId: assessment.id, rubricItemId }))
      });
    }
    return assessment;
  }

  private async refreshTotals(assessmentId: string) {
    const scores = await this.prisma.emulationAssessmentScore.findMany({ where: { assessmentId } });
    const current = await this.prisma.emulationDepartmentAssessment.findUnique({ where: { id: assessmentId } });
    const selfValues = scores.map((score) => num(score.selfScore)).filter((value): value is number => value != null);
    const boardValues = scores.map((score) => num(score.boardScore));
    const boardComplete = scores.length > 0 && boardValues.every((value) => value != null);
    const boardTotal = boardComplete ? boardValues.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null;
    let status = current?.status;
    if (boardComplete && status === "SUBMITTED") status = "SCORED";
    if (!boardComplete && status === "SCORED") status = "SUBMITTED";
    await this.prisma.emulationDepartmentAssessment.update({
      where: { id: assessmentId },
      data: {
        selfTotal: selfValues.reduce((sum, value) => sum + value, 0),
        boardTotal,
        classification: boardTotal == null ? null : classifyBoardTotal(boardTotal),
        status
      }
    });
  }

  private async leafItem(campaignId: string, itemId: string) {
    const items = await this.rubricItems(campaignId);
    const item = items.find((row) => row.id === itemId);
    if (!item || !leavesOf(items).some((leaf) => leaf.id === itemId)) {
      throw new BadRequestException("Chỉ chấm trên tiêu chí lá.");
    }
    return item;
  }

  private async rubricItems(campaignId: string) {
    const rubric = await this.requireRubric(campaignId);
    return this.prisma.emulationRubricItem.findMany({ where: { rubricId: rubric.id }, orderBy: { sortOrder: "asc" } });
  }

  private async requireRubricItem(campaignId: string, itemId: string) {
    const rubric = await this.requireRubric(campaignId);
    const item = await this.prisma.emulationRubricItem.findFirst({ where: { id: itemId, rubricId: rubric.id } });
    if (!item) throw new NotFoundException("Không tìm thấy tiêu chí.");
    return item;
  }

  private async assertRubricParent(campaignId: string, itemId: string | null, parentId: string): Promise<void> {
    if (parentId === itemId) throw new BadRequestException("Tiêu chí không thể thuộc chính nó.");
    const items = await this.rubricItems(campaignId);
    if (!items.some((row) => row.id === parentId)) throw new BadRequestException("Nhóm cha không thuộc đợt này.");
    const childrenByParent = new Map<string, string[]>();
    for (const row of items) {
      if (!row.parentId) continue;
      const list = childrenByParent.get(row.parentId) ?? [];
      list.push(row.id);
      childrenByParent.set(row.parentId, list);
    }
    const blocked = new Set<string>();
    const stack = itemId ? [itemId] : [];
    while (stack.length) {
      const current = stack.pop();
      if (!current || blocked.has(current)) continue;
      blocked.add(current);
      stack.push(...(childrenByParent.get(current) ?? []));
    }
    if (blocked.has(parentId)) throw new BadRequestException("Không thể chuyển tiêu chí vào nhánh con của chính nó.");
  }

  private async assertMaxCoversSavedScores(itemId: string, maxPoints: number): Promise<void> {
    const scores = await this.prisma.emulationAssessmentScore.findMany({
      where: { rubricItemId: itemId },
      select: { selfScore: true, boardScore: true }
    });
    const over = scores.some((score) => {
      const selfScore = num(score.selfScore);
      const boardScore = num(score.boardScore);
      return (selfScore != null && selfScore > maxPoints) || (boardScore != null && boardScore > maxPoints);
    });
    if (over) throw new BadRequestException(`Đã có điểm cao hơn ${maxPoints}. Hãy sửa điểm đã chấm trước khi hạ điểm tối đa.`);
  }

  private async awardTypes(): Promise<EmulationAwardTypeDto[]> {
    const rows = await this.prisma.emulationAwardType.findMany({ orderBy: { sortOrder: "asc" } });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      subjectType: row.subjectType as EmulationAwardTypeDto["subjectType"],
      level: row.level as EmulationAwardTypeDto["level"],
      track: row.track as EmulationAwardTypeDto["track"],
      countsSchoolQuota: row.countsSchoolQuota,
      countsUnitQuota: row.countsUnitQuota,
      countsCertificateQuota: row.countsCertificateQuota,
      countsWomenQuota: row.countsWomenQuota,
      rules: parseRules(row.rulesJson)
    }));
  }

  private async loadCouncil(campaignId: string): Promise<EmulationCouncilDto | null> {
    const council = await this.prisma.emulationCouncil.findUnique({
      where: { campaignId },
      include: { members: true, sessions: { include: { items: true }, orderBy: { heldAt: "desc" } } }
    });
    if (!council) return null;
    return {
      id: council.id,
      members: council.members.map((member) => ({
        id: member.id,
        userId: member.userId,
        fullName: member.fullName,
        roleTitle: member.roleTitle as EmulationCouncilDto["members"][number]["roleTitle"]
      })),
      sessions: council.sessions.map((session) => ({
        id: session.id,
        heldAt: session.heldAt.toISOString(),
        note: session.note,
        minutesFileUrl: session.minutesFileUrl,
        items: session.items.map((item) => ({
          nominationId: item.nominationId,
          result: item.result as EmulationCouncilDto["sessions"][number]["items"][number]["result"],
          note: item.note
        }))
      }))
    };
  }

  private async loadDecisions(campaignId: string): Promise<EmulationDecisionDto[]> {
    const rows = await this.prisma.emulationDecision.findMany({
      where: { campaignId },
      include: { items: { include: { awardType: true } } },
      orderBy: { signedDate: "desc" }
    });
    return rows.map((row) => this.toDecision(row));
  }

  private async loadUppers(campaignId: string): Promise<EmulationUpperSubmissionDto[]> {
    const rows = await this.prisma.emulationUpperSubmission.findMany({
      where: { campaignId },
      include: { nominations: true, files: true },
      orderBy: { createdAt: "desc" }
    });
    return rows.map((row) => this.toUpper(row));
  }

  private toDecision(row: {
    id: string;
    number: string;
    signedDate: Date;
    issuer: string;
    fileUrl: string | null;
    status: string;
    revocationReason: string | null;
    revokedAt: Date | null;
    items: Array<{ id: string; nominationId: string | null; subjectName: string; awardType: { name: string; code: string } }>;
  }): EmulationDecisionDto {
    return {
      id: row.id,
      number: row.number,
      signedDate: row.signedDate.toISOString(),
      issuer: row.issuer as EmulationDecisionDto["issuer"],
      fileUrl: row.fileUrl,
      status: row.status as EmulationDecisionDto["status"],
      revocationReason: row.revocationReason,
      revokedAt: iso(row.revokedAt),
      items: row.items.map((item) => ({
        id: item.id,
        nominationId: item.nominationId,
        subjectName: item.subjectName,
        awardName: item.awardType.name,
        awardCode: item.awardType.code
      }))
    };
  }

  private toUpper(row: {
    id: string;
    target: string;
    title: string;
    status: string;
    note: string | null;
    nominations: Array<{ nominationId: string }>;
    files: Array<{ id: string; kind: string; fileUrl: string; fileName: string; digitallySigned: boolean }>;
  }): EmulationUpperSubmissionDto {
    return {
      id: row.id,
      target: row.target as EmulationUpperSubmissionDto["target"],
      title: row.title,
      status: row.status as EmulationUpperSubmissionDto["status"],
      note: row.note,
      nominationIds: row.nominations.map((item) => item.nominationId),
      files: row.files.map((file) => this.toDossier(file))
    };
  }

  private toCampaign(
    row: {
      id: string;
      year: number;
      name: string;
      kind: string;
      status: string;
      departmentDeadline: Date | null;
      upperLevelDeadline: Date | null;
      creativeLaborDeadline: Date | null;
    },
    assessmentCount: number
  ): EmulationCampaignDto {
    return {
      id: row.id,
      year: row.year,
      name: row.name,
      kind: row.kind as EmulationCampaignKind,
      status: row.status as EmulationCampaignDto["status"],
      departmentDeadline: iso(row.departmentDeadline),
      upperLevelDeadline: iso(row.upperLevelDeadline),
      creativeLaborDeadline: iso(row.creativeLaborDeadline),
      assessmentCount
    };
  }

  private toRubricItem(row: {
    id: string;
    parentId: string | null;
    code: string;
    title: string;
    guidance: string | null;
    maxPoints: { toString(): string } | number;
    evidenceRequired: string;
    sortOrder: number;
  }): EmulationRubricItemDto {
    return {
      id: row.id,
      parentId: row.parentId,
      code: row.code,
      title: row.title,
      guidance: row.guidance,
      maxPoints: num(row.maxPoints) ?? 0,
      evidenceRequired: row.evidenceRequired as EmulationRubricItemDto["evidenceRequired"],
      sortOrder: row.sortOrder
    };
  }

  private toAssessment(
    row: {
      id: string;
      campaignId: string;
      departmentId: string;
      department: { name: string };
      status: string;
      meetingDate: Date | null;
      attendeesCount: number | null;
      rosterCount: number | null;
      quorumMet: boolean;
      summaryText: string | null;
      limitationText: string | null;
      directionText: string | null;
      returnedReason: string | null;
      classification: string | null;
      selfTotal: { toString(): string } | number | null;
      boardTotal: { toString(): string } | number | null;
      reopenedUntil: Date | null;
      submittedAt: Date | null;
      scores: Array<{
        id: string;
        rubricItemId: string;
        selfScore: { toString(): string } | number | null;
        boardScore: { toString(): string } | number | null;
        boardNote: string | null;
        evidence: Array<{ id: string; kind: string; fileUrl: string; fileName: string }>;
      }>;
      dossierFiles: Array<{ id: string; kind: string; fileUrl: string; fileName: string; digitallySigned: boolean }>;
    },
    leafIds: string[]
  ): EmulationAssessmentDto {
    const boardComplete = leafIds.length > 0 && leafIds.every((id) => row.scores.some((score) => score.rubricItemId === id && num(score.boardScore) != null));
    return {
      id: row.id,
      campaignId: row.campaignId,
      departmentId: row.departmentId,
      departmentName: row.department.name,
      status: row.status as EmulationAssessmentDto["status"],
      meetingDate: iso(row.meetingDate),
      attendeesCount: row.attendeesCount,
      rosterCount: row.rosterCount,
      quorumMet: row.quorumMet,
      summaryText: row.summaryText,
      limitationText: row.limitationText,
      directionText: row.directionText,
      returnedReason: row.returnedReason,
      classification: row.classification as EmulationAssessmentDto["classification"],
      selfTotal: num(row.selfTotal),
      boardTotal: num(row.boardTotal),
      boardComplete,
      reopenedUntil: iso(row.reopenedUntil),
      submittedAt: iso(row.submittedAt),
      scores: row.scores.map((score) => ({
        id: score.id,
        rubricItemId: score.rubricItemId,
        selfScore: num(score.selfScore),
        boardScore: num(score.boardScore),
        boardNote: score.boardNote,
        evidence: score.evidence.map((file) => ({
          id: file.id,
          kind: file.kind as "IMAGE" | "PDF",
          fileUrl: file.fileUrl,
          fileName: decodeUploadFileName(file.fileName)
        }))
      })),
      dossierFiles: row.dossierFiles.map((file) => this.toDossier(file))
    };
  }

  private toDossier(file: { id: string; kind: string; fileUrl: string; fileName: string; digitallySigned: boolean }): EmulationDossierFileDto {
    return {
      id: file.id,
      kind: file.kind as EmulationDossierFileDto["kind"],
      fileUrl: file.fileUrl,
      fileName: decodeUploadFileName(file.fileName),
      digitallySigned: file.digitallySigned
    };
  }

  private toNomination(row: NominationRow): EmulationNominationDto {
    return {
      id: row.id,
      campaignId: row.campaignId,
      departmentId: row.departmentId,
      departmentName: row.department?.name ?? null,
      subjectType: row.subjectType as EmulationNominationDto["subjectType"],
      memberId: row.memberId,
      memberName: row.member?.fullName ?? null,
      subjectDepartmentId: row.subjectDepartmentId,
      subjectDepartmentName: row.subjectDepartment?.name ?? null,
      awardTypeId: row.awardTypeId,
      awardCode: row.awardType.code,
      awardName: row.awardType.name,
      proposedBy: row.proposedBy as EmulationNominationDto["proposedBy"],
      quotaExempt: row.quotaExempt,
      concurrentPosition: row.concurrentPosition,
      isFemale: row.isFemale,
      achievementSummary: row.achievementSummary,
      status: row.status as EmulationNominationDto["status"],
      eligibilityNote: row.eligibilityNote,
      facts: row.facts
        ? {
            taskCompletionLevel: row.facts.taskCompletionLevel,
            innovationCount: row.facts.innovationCount,
            innovationNote: row.facts.innovationNote,
            unionSeniorityYears: row.facts.unionSeniorityYears,
            disciplineFree: row.facts.disciplineFree
          }
        : null
    };
  }

  private async requireCampaign(id: string) {
    const row = await this.prisma.emulationCampaign.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Không tìm thấy đợt thi đua.");
    return row;
  }

  private async requireRubric(campaignId: string) {
    const rubric = await this.prisma.emulationRubric.findUnique({ where: { campaignId } });
    if (!rubric) throw new NotFoundException("Đợt chưa có thang điểm.");
    return rubric;
  }
}
