import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
  ValidateNested
} from "class-validator";
import type {
  CreateEmulationCampaignRequest,
  CreateEmulationCouncilSessionRequest,
  CreateEmulationDecisionRequest,
  CreateEmulationNominationRequest,
  CreateEmulationPriorAwardRequest,
  CreateEmulationRubricItemRequest,
  UpdateEmulationRubricItemRequest,
  CreateEmulationUpperSubmissionRequest,
  CreateEmulationAwardBlockRequest,
  EmulationCampaignKind,
  EmulationCouncilResult,
  EmulationCouncilRole,
  EmulationDecisionIssuer,
  EmulationEvidenceRequired,
  EmulationProposedBy,
  EmulationSubjectType,
  EmulationUpperTarget,
  RevokeEmulationDecisionRequest,
  SaveEmulationCouncilRequest,
  UpdateEmulationBoardScoreRequest,
  UpdateEmulationCampaignRequest,
  UpdateEmulationMeetingRequest,
  UpdateEmulationSelfScoreRequest,
  AssignEmulationReviewerRequest
} from "@congdoan/types";

const KINDS: EmulationCampaignKind[] = ["ANNUAL", "CREATIVE_LABOR", "THEMATIC", "MEDAL"];
const STATUSES = ["DRAFT", "OPEN", "CLOSED", "FINALIZED"] as const;
const EVIDENCE = ["NONE", "IMAGE", "PDF", "BOTH"] as const;
const SUBJECTS: EmulationSubjectType[] = ["INDIVIDUAL", "COLLECTIVE"];
const PROPOSERS: EmulationProposedBy[] = ["DEPARTMENT", "STANDING_COMMITTEE"];
const COUNCIL_ROLES: EmulationCouncilRole[] = ["CHAIR", "VICE", "SECRETARY", "MEMBER"];
const COUNCIL_RESULTS: EmulationCouncilResult[] = ["PROPOSE_APPROVE", "PROPOSE_REJECT", "DEFER"];
const ISSUERS: EmulationDecisionIssuer[] = ["BCH_TRUONG", "BTV_CDGD", "TLD"];
const TARGETS: EmulationUpperTarget[] = ["CDGD", "TLD"];

export class CreateEmulationCampaignDto implements CreateEmulationCampaignRequest {
  @ApiProperty()
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiProperty()
  @IsString()
  name!: string;

  @ApiProperty()
  @IsIn(KINDS)
  kind!: EmulationCampaignKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  departmentDeadline?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  upperLevelDeadline?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  creativeLaborDeadline?: string | null;
}

export class UpdateEmulationCampaignDto implements UpdateEmulationCampaignRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  departmentDeadline?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  upperLevelDeadline?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  creativeLaborDeadline?: string | null;
}

export class CreateEmulationRubricItemDto implements CreateEmulationRubricItemRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  parentId?: string | null;

  @ApiProperty()
  @IsString()
  code!: string;

  @ApiProperty()
  @IsString()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  guidance?: string | null;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  maxPoints!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(EVIDENCE)
  evidenceRequired?: EmulationEvidenceRequired;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class UpdateEmulationRubricItemDto implements UpdateEmulationRubricItemRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  parentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  guidance?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxPoints?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(EVIDENCE)
  evidenceRequired?: EmulationEvidenceRequired;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class UpdateEmulationMeetingDto implements UpdateEmulationMeetingRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  meetingDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  attendeesCount?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  rosterCount?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summaryText?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  limitationText?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  directionText?: string | null;
}

export class UpdateEmulationSelfScoreDto implements UpdateEmulationSelfScoreRequest {
  @ApiProperty()
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  @Min(0)
  selfScore!: number | null;
}

export class UpdateEmulationBoardScoreDto implements UpdateEmulationBoardScoreRequest {
  @ApiProperty()
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  @Min(0)
  boardScore!: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  boardNote?: string | null;
}

export class CreateEmulationNominationDto implements CreateEmulationNominationRequest {
  @ApiProperty()
  @IsIn(SUBJECTS)
  subjectType!: EmulationSubjectType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  memberId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subjectDepartmentId?: string | null;

  @ApiProperty()
  @IsString()
  awardTypeId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(PROPOSERS)
  proposedBy?: EmulationProposedBy;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  quotaExempt?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  concurrentPosition?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFemale?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  achievementSummary?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  taskCompletionLevel?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  innovationCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  innovationNote?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  unionSeniorityYears?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  disciplineFree?: boolean;
}

export class ReturnEmulationAssessmentDto {
  @ApiProperty()
  @IsString()
  reason!: string;
}

export class ReopenEmulationAssessmentDto {
  @ApiProperty()
  @IsDateString()
  reopenedUntil!: string;
}

class CouncilMemberBody {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  userId?: string | null;

  @ApiProperty()
  @IsString()
  fullName!: string;

  @ApiProperty()
  @IsIn(COUNCIL_ROLES)
  roleTitle!: EmulationCouncilRole;
}

export class SaveEmulationCouncilDto implements SaveEmulationCouncilRequest {
  @ApiProperty({ type: [CouncilMemberBody] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CouncilMemberBody)
  members!: CouncilMemberBody[];
}

class CouncilSessionItemBody {
  @ApiProperty()
  @IsString()
  nominationId!: string;

  @ApiProperty()
  @IsIn(COUNCIL_RESULTS)
  result!: EmulationCouncilResult;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string | null;
}

export class CreateEmulationCouncilSessionDto implements CreateEmulationCouncilSessionRequest {
  @ApiProperty()
  @IsDateString()
  heldAt!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  minutesFileUrl?: string | null;

  @ApiProperty({ type: [CouncilSessionItemBody] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CouncilSessionItemBody)
  items!: CouncilSessionItemBody[];
}

export class CreateEmulationDecisionDto implements CreateEmulationDecisionRequest {
  @ApiProperty()
  @IsString()
  number!: string;

  @ApiProperty()
  @IsDateString()
  signedDate!: string;

  @ApiProperty()
  @IsIn(ISSUERS)
  issuer!: EmulationDecisionIssuer;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fileUrl?: string | null;

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  nominationIds!: string[];
}

export class RevokeEmulationDecisionDto implements RevokeEmulationDecisionRequest {
  @ApiProperty()
  @IsString()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fileUrl?: string | null;
}

export class CreateEmulationUpperSubmissionDto implements CreateEmulationUpperSubmissionRequest {
  @ApiProperty()
  @IsIn(TARGETS)
  target!: EmulationUpperTarget;

  @ApiProperty()
  @IsString()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string | null;

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  nominationIds!: string[];
}

export class UpdateEmulationUpperStatusDto {
  @ApiProperty()
  @IsIn(["DRAFT", "READY", "SENT"])
  status!: "DRAFT" | "READY" | "SENT";
}

export class CreateEmulationPriorAwardDto implements CreateEmulationPriorAwardRequest {
  @ApiProperty()
  @IsInt()
  year!: number;

  @ApiProperty()
  @IsString()
  awardTypeId!: string;

  @ApiProperty()
  @IsString()
  subjectName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  decisionNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  memberId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departmentId?: string | null;
}

export class CreateEmulationAwardBlockDto implements CreateEmulationAwardBlockRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  memberId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departmentId?: string | null;

  @ApiProperty()
  @IsString()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  blockedUntil?: string | null;
}

export class AssignEmulationReviewerDto implements AssignEmulationReviewerRequest {
  @ApiProperty()
  @IsString()
  email!: string;

  @ApiProperty()
  @IsString()
  rubricItemId!: string;
}

export class RejectNominationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string | null;
}
