import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { JwtAccessPayload } from "@congdoan/types";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MAX_EMULATION_DOCUMENT_SIZE_BYTES, UploadsService, type UploadedDocumentFile, type UploadedImageFile } from "../uploads/uploads.service";
import { EmulationService } from "./emulation.service";
import {
  CreateEmulationNominationDto,
  UpdateEmulationMeetingDto,
  UpdateEmulationSelfScoreDto
} from "./dto/emulation.dto";

@ApiBearerAuth()
@ApiTags("me-emulation")
@UseGuards(JwtAuthGuard)
@Controller("me/emulation")
export class MeEmulationController {
  constructor(
    private readonly emulation: EmulationService,
    private readonly uploads: UploadsService
  ) {}

  @Get("workspace")
  workspace(
    @CurrentUser() user: JwtAccessPayload,
    @Query("campaignId") campaignId?: string,
    @Query("departmentId") departmentId?: string
  ) {
    return this.emulation.workspace(user, campaignId, departmentId);
  }

  @Get("my-awards")
  myAwards(@CurrentUser() user: JwtAccessPayload) {
    return this.emulation.myAwards(user);
  }

  @Put("assessments/:id/meeting")
  meeting(@CurrentUser() user: JwtAccessPayload, @Param("id") id: string, @Body() dto: UpdateEmulationMeetingDto) {
    return this.emulation.updateMeeting(user, id, dto);
  }

  @Put("assessments/:id/scores/:itemId")
  selfScore(
    @CurrentUser() user: JwtAccessPayload,
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Body() dto: UpdateEmulationSelfScoreDto
  ) {
    return this.emulation.updateSelfScore(user, id, itemId, dto);
  }

  @Post("assessments/:id/scores/:itemId/evidence")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EMULATION_DOCUMENT_SIZE_BYTES } }))
  async evidence(
    @CurrentUser() user: JwtAccessPayload,
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @UploadedFile() file: UploadedImageFile | undefined,
    @Body("kind") kind: string
  ) {
    if (kind !== "IMAGE" && kind !== "PDF") throw new BadRequestException("Loại minh chứng phải là ảnh hoặc PDF.");
    const saved = kind === "IMAGE" ? this.uploads.saveEmulationImage(file) : this.uploads.saveEmulationDocument(file);
    return this.emulation.addEvidence(user, id, itemId, kind, saved.url, saved.fileName);
  }

  @Delete("evidence/:id")
  removeEvidence(@CurrentUser() user: JwtAccessPayload, @Param("id") id: string) {
    return this.emulation.removeEvidence(user, id);
  }

  @Post("assessments/:id/dossier")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EMULATION_DOCUMENT_SIZE_BYTES } }))
  async dossier(
    @CurrentUser() user: JwtAccessPayload,
    @Param("id") id: string,
    @UploadedFile() file: UploadedDocumentFile | undefined,
    @Body("kind") kind: string,
    @Body("digitallySigned") digitallySigned: string
  ) {
    const saved = this.uploads.saveEmulationDocument(file);
    return this.emulation.addDossier(user, id, kind || "SIGNED_PDF", saved.url, saved.fileName, digitallySigned === "true");
  }

  @Delete("dossier/:id")
  removeDossier(@CurrentUser() user: JwtAccessPayload, @Param("id") id: string) {
    return this.emulation.removeDossier(user, id);
  }

  @Post("campaigns/:id/nominations")
  nominate(
    @CurrentUser() user: JwtAccessPayload,
    @Param("id") id: string,
    @Body() dto: CreateEmulationNominationDto,
    @Query("departmentId") departmentId?: string
  ) {
    return this.emulation.createNomination(user, id, dto, departmentId);
  }

  @Delete("nominations/:id")
  removeNomination(@CurrentUser() user: JwtAccessPayload, @Param("id") id: string) {
    return this.emulation.removeNomination(user, id);
  }

  @Post("assessments/:id/submit")
  submit(@CurrentUser() user: JwtAccessPayload, @Param("id") id: string) {
    return this.emulation.submit(user, id);
  }
}
