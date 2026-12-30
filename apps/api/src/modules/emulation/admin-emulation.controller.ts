import { Body, Controller, Delete, Get, Param, Patch, Post, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { JwtAccessPayload } from "@congdoan/types";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { PermissionsGuard } from "../../common/guards/permissions.guard";
import { RequirePermissions } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MAX_EMULATION_DOCUMENT_SIZE_BYTES, UploadsService, type UploadedDocumentFile } from "../uploads/uploads.service";
import { EmulationService } from "./emulation.service";
import {
  AssignEmulationReviewerDto,
  CreateEmulationAwardBlockDto,
  CreateEmulationCampaignDto,
  CreateEmulationCouncilSessionDto,
  CreateEmulationDecisionDto,
  CreateEmulationNominationDto,
  CreateEmulationPriorAwardDto,
  CreateEmulationRubricItemDto,
  CreateEmulationUpperSubmissionDto,
  RejectNominationDto,
  ReopenEmulationAssessmentDto,
  ReturnEmulationAssessmentDto,
  RevokeEmulationDecisionDto,
  SaveEmulationCouncilDto,
  UpdateEmulationBoardScoreDto,
  UpdateEmulationCampaignDto,
  UpdateEmulationRubricItemDto,
  UpdateEmulationUpperStatusDto
} from "./dto/emulation.dto";

@ApiBearerAuth()
@ApiTags("admin-emulation")
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("admin/emulation")
export class AdminEmulationController {
  constructor(
    private readonly emulation: EmulationService,
    private readonly uploads: UploadsService
  ) {}

  @RequirePermissions("emulation:view")
  @Get("campaigns")
  list() {
    return this.emulation.listCampaigns();
  }

  @RequirePermissions("emulation:create")
  @Post("campaigns")
  create(@Body() dto: CreateEmulationCampaignDto) {
    return this.emulation.createCampaign(dto);
  }

  @RequirePermissions("emulation:view")
  @Get("campaigns/:id")
  detail(@Param("id") id: string) {
    return this.emulation.getDetail(id);
  }

  @RequirePermissions("emulation:update")
  @Patch("campaigns/:id")
  update(@Param("id") id: string, @Body() dto: UpdateEmulationCampaignDto) {
    return this.emulation.updateCampaign(id, dto);
  }

  @RequirePermissions("emulation:delete")
  @Delete("campaigns/:id")
  remove(@Param("id") id: string) {
    return this.emulation.removeCampaign(id);
  }

  @RequirePermissions("emulation:update")
  @Post("campaigns/:id/rubric-items")
  addRubricItem(@Param("id") id: string, @Body() dto: CreateEmulationRubricItemDto) {
    return this.emulation.addRubricItem(id, dto);
  }

  @RequirePermissions("emulation:update")
  @Patch("campaigns/:id/rubric-items/:itemId")
  updateRubricItem(@Param("id") id: string, @Param("itemId") itemId: string, @Body() dto: UpdateEmulationRubricItemDto) {
    return this.emulation.updateRubricItem(id, itemId, dto);
  }

  @RequirePermissions("emulation:update")
  @Delete("campaigns/:id/rubric-items/:itemId")
  removeRubricItem(@Param("id") id: string, @Param("itemId") itemId: string) {
    return this.emulation.removeRubricItem(id, itemId);
  }

  @RequirePermissions("emulation:view")
  @Get("assessments/:id")
  assessment(@Param("id") id: string) {
    return this.emulation.getAssessment(id);
  }

  @RequirePermissions("emulation:view")
  @Get("assessments/:id/exports/:form/:format")
  async exportReport(
    @Param("id") id: string,
    @Param("form") form: string,
    @Param("format") format: string,
    @Res({ passthrough: true }) res: Response
  ): Promise<StreamableFile> {
    const file = await this.emulation.exportAssessmentReport(id, form, format);
    res.set({
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.fileName}"`
    });
    return new StreamableFile(file.buffer);
  }

  @RequirePermissions("emulation:view")
  @Get("assessments/:id/dossier-pdf")
  async exportDossier(@Param("id") id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const file = await this.emulation.exportDossierPdf(id);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${file.fileName}"`
    });
    return new StreamableFile(file.buffer);
  }

  @RequirePermissions("emulation:view")
  @Get("campaigns/:id/dossiers-zip")
  async exportCampaignDossiers(@Param("id") id: string, @Res() res: Response): Promise<void> {
    const fileName = await this.emulation.campaignDossiersFileName(id);
    res.set({
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}"`
    });
    try {
      await this.emulation.streamCampaignDossiers(id, res);
    } catch {
      if (!res.headersSent) res.status(500).json({ message: "Không tạo được tệp ZIP hồ sơ." });
      else res.destroy();
    }
  }

  @RequirePermissions("emulation:approve")
  @Patch("assessments/:id/scores/:itemId")
  boardScore(
    @CurrentUser() user: JwtAccessPayload,
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Body() dto: UpdateEmulationBoardScoreDto
  ) {
    return this.emulation.updateBoardScore(user, id, itemId, dto);
  }

  @RequirePermissions("emulation:approve")
  @Post("assessments/:id/return")
  returnAssessment(@Param("id") id: string, @Body() dto: ReturnEmulationAssessmentDto) {
    return this.emulation.returnAssessment(id, dto);
  }

  @RequirePermissions("emulation:approve")
  @Post("assessments/:id/accept")
  accept(@Param("id") id: string) {
    return this.emulation.acceptAssessment(id);
  }

  @RequirePermissions("emulation:approve")
  @Post("assessments/:id/unlock")
  unlock(@Param("id") id: string) {
    return this.emulation.unlockAssessment(id);
  }

  @RequirePermissions("emulation:approve")
  @Post("assessments/:id/reopen")
  reopen(@Param("id") id: string, @Body() dto: ReopenEmulationAssessmentDto) {
    return this.emulation.reopenAssessment(id, dto);
  }

  @RequirePermissions("emulation:approve")
  @Post("campaigns/:id/reopen")
  reopenCampaign(@Param("id") id: string, @Body() dto: ReopenEmulationAssessmentDto) {
    return this.emulation.reopenCampaignAssessments(id, dto);
  }

  @RequirePermissions("emulation:create")
  @Post("campaigns/:id/nominations")
  nominate(@Param("id") id: string, @Body() dto: CreateEmulationNominationDto) {
    return this.emulation.createNomination(null, id, { ...dto, proposedBy: dto.proposedBy ?? "STANDING_COMMITTEE" });
  }

  @RequirePermissions("emulation:update")
  @Post("nominations/:id/reject")
  reject(@Param("id") id: string, @Body() dto: RejectNominationDto) {
    return this.emulation.rejectNomination(id, dto.note);
  }

  @RequirePermissions("emulation:delete")
  @Delete("nominations/:id")
  removeNomination(@Param("id") id: string) {
    return this.emulation.removeNomination(null, id);
  }

  @RequirePermissions("emulation:update")
  @Post("campaigns/:id/council")
  council(@Param("id") id: string, @Body() dto: SaveEmulationCouncilDto) {
    return this.emulation.saveCouncil(id, dto);
  }

  @RequirePermissions("emulation:approve")
  @Post("campaigns/:id/council/sessions")
  session(@Param("id") id: string, @Body() dto: CreateEmulationCouncilSessionDto) {
    return this.emulation.createSession(id, dto);
  }

  @RequirePermissions("emulation:approve")
  @Post("campaigns/:id/decisions")
  decision(@Param("id") id: string, @Body() dto: CreateEmulationDecisionDto) {
    return this.emulation.createDecision(id, dto);
  }

  @RequirePermissions("emulation:approve")
  @Post("decisions/:id/revoke")
  revoke(@Param("id") id: string, @Body() dto: RevokeEmulationDecisionDto) {
    return this.emulation.revokeDecision(id, dto);
  }

  @RequirePermissions("emulation:create")
  @Post("campaigns/:id/upper-submissions")
  upper(@Param("id") id: string, @Body() dto: CreateEmulationUpperSubmissionDto) {
    return this.emulation.createUpper(id, dto);
  }

  @RequirePermissions("emulation:update")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EMULATION_DOCUMENT_SIZE_BYTES } }))
  @Post("upper-submissions/:id/files")
  async upperFile(@Param("id") id: string, @UploadedFile() file: UploadedDocumentFile | undefined) {
    const saved = this.uploads.saveEmulationDocument(file);
    return this.emulation.addUpperFile(id, saved.url, saved.fileName);
  }

  @RequirePermissions("emulation:update")
  @Patch("upper-submissions/:id")
  upperStatus(@Param("id") id: string, @Body() dto: UpdateEmulationUpperStatusDto) {
    return this.emulation.updateUpperStatus(id, dto);
  }

  @RequirePermissions("emulation:create")
  @Post("prior-awards")
  prior(@Body() dto: CreateEmulationPriorAwardDto) {
    return this.emulation.createPrior(dto);
  }

  @RequirePermissions("emulation:create")
  @Post("award-blocks")
  block(@Body() dto: CreateEmulationAwardBlockDto) {
    return this.emulation.createBlock(dto);
  }

  @RequirePermissions("emulation:update")
  @Post("award-blocks/:id/lift")
  lift(@Param("id") id: string) {
    return this.emulation.liftBlock(id);
  }

  @RequirePermissions("emulation:update")
  @Post("campaigns/:id/reviewers")
  reviewer(@Param("id") id: string, @Body() dto: AssignEmulationReviewerDto) {
    return this.emulation.assignReviewer(id, dto);
  }

  @RequirePermissions("emulation:delete")
  @Delete("reviewers/:id")
  removeReviewer(@Param("id") id: string) {
    return this.emulation.removeReviewer(id);
  }

  @RequirePermissions("emulation:update")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EMULATION_DOCUMENT_SIZE_BYTES } }))
  @Post("uploads")
  upload(@UploadedFile() file: UploadedDocumentFile | undefined) {
    return this.uploads.saveEmulationDocument(file);
  }
}
