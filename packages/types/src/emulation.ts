export type EmulationCampaignKind = "ANNUAL" | "CREATIVE_LABOR" | "THEMATIC" | "MEDAL";
export type EmulationCampaignStatus = "DRAFT" | "OPEN" | "CLOSED" | "FINALIZED";
export type EmulationAssessmentStatus = "DRAFT" | "SUBMITTED" | "RETURNED" | "SCORED" | "ACCEPTED";
export type EmulationEvidenceKind = "IMAGE" | "PDF";
export type EmulationEvidenceRequired = "NONE" | "IMAGE" | "PDF" | "BOTH";
export type EmulationClassification = "TOT" | "HOAN_THANH" | "KHONG";
export type EmulationSubjectType = "INDIVIDUAL" | "COLLECTIVE";
export type EmulationAwardLevel = "SCHOOL" | "CDGD" | "TLD";
export type EmulationAwardTrack = "COMPREHENSIVE" | "THEMATIC";
export type EmulationProposedBy = "DEPARTMENT" | "STANDING_COMMITTEE";
export type EmulationNominationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "RETURNED"
  | "ELIGIBLE"
  | "INELIGIBLE"
  | "COUNCIL_PROPOSED"
  | "APPROVED"
  | "REJECTED"
  | "SUBMITTED_UPPER"
  | "UPPER_AWARDED"
  | "REVOKED";
export type EmulationCouncilRole = "CHAIR" | "VICE" | "SECRETARY" | "MEMBER";
export type EmulationCouncilResult = "PROPOSE_APPROVE" | "PROPOSE_REJECT" | "DEFER";
export type EmulationDecisionIssuer = "BCH_TRUONG" | "BTV_CDGD" | "TLD";
export type EmulationUpperTarget = "CDGD" | "TLD";
export type EmulationDossierKind =
  | "MEETING_MINUTES"
  | "AWARD_LIST"
  | "ACHIEVEMENT_REPORT"
  | "EVIDENCE"
  | "SIGNED_PDF"
  | "SUBMISSION"
  | "REVOCATION";

export interface EmulationAwardRules {
  consecutiveYears?: number;
  requiredAwardCodes?: string[];
  requiresSameYearAward?: string;
  priorAwardCodes?: string[];
  minInnovations?: number;
  minSeniorityYears?: number;
  requiresDisciplineFree?: boolean;
}

export interface EmulationCampaignDto {
  id: string;
  year: number;
  name: string;
  kind: EmulationCampaignKind;
  status: EmulationCampaignStatus;
  departmentDeadline: string | null;
  upperLevelDeadline: string | null;
  creativeLaborDeadline: string | null;
  assessmentCount: number;
}

export interface CreateEmulationCampaignRequest {
  year: number;
  name: string;
  kind: EmulationCampaignKind;
  departmentDeadline?: string | null;
  upperLevelDeadline?: string | null;
  creativeLaborDeadline?: string | null;
}

export interface UpdateEmulationCampaignRequest {
  name?: string;
  status?: EmulationCampaignStatus;
  departmentDeadline?: string | null;
  upperLevelDeadline?: string | null;
  creativeLaborDeadline?: string | null;
}

export interface EmulationRubricItemDto {
  id: string;
  parentId: string | null;
  code: string;
  title: string;
  guidance: string | null;
  maxPoints: number;
  evidenceRequired: EmulationEvidenceRequired;
  sortOrder: number;
}

export interface CreateEmulationRubricItemRequest {
  parentId?: string | null;
  code: string;
  title: string;
  guidance?: string | null;
  maxPoints: number;
  evidenceRequired?: EmulationEvidenceRequired;
  sortOrder?: number;
}

export interface UpdateEmulationRubricItemRequest {
  parentId?: string | null;
  code?: string;
  title?: string;
  guidance?: string | null;
  maxPoints?: number;
  evidenceRequired?: EmulationEvidenceRequired;
  sortOrder?: number;
}

export interface EmulationEvidenceDto {
  id: string;
  kind: EmulationEvidenceKind;
  fileUrl: string;
  fileName: string;
}

export interface EmulationScoreDto {
  id: string;
  rubricItemId: string;
  selfScore: number | null;
  boardScore: number | null;
  boardNote: string | null;
  evidence: EmulationEvidenceDto[];
}

export interface EmulationDossierFileDto {
  id: string;
  kind: EmulationDossierKind;
  fileUrl: string;
  fileName: string;
  digitallySigned: boolean;
}

export interface EmulationAssessmentDto {
  id: string;
  campaignId: string;
  departmentId: string;
  departmentName: string;
  status: EmulationAssessmentStatus;
  meetingDate: string | null;
  attendeesCount: number | null;
  rosterCount: number | null;
  quorumMet: boolean;
  summaryText: string | null;
  limitationText: string | null;
  directionText: string | null;
  returnedReason: string | null;
  classification: EmulationClassification | null;
  selfTotal: number | null;
  boardTotal: number | null;
  boardComplete: boolean;
  reopenedUntil: string | null;
  submittedAt: string | null;
  scores: EmulationScoreDto[];
  dossierFiles: EmulationDossierFileDto[];
}

/** Kết quả nộp hồ sơ: vượt chỉ tiêu hoặc đề xuất chưa đủ điều kiện chỉ cảnh báo, không chặn nộp. */
export interface EmulationSubmitResultDto {
  assessment: EmulationAssessmentDto;
  warnings: string[];
}

export interface EmulationAssessmentListItemDto {
  id: string | null;
  departmentId: string;
  departmentName: string;
  status: EmulationAssessmentStatus | null;
  selfTotal: number | null;
  boardTotal: number | null;
  classification: EmulationClassification | null;
  missingEvidenceCount: number;
}

export interface UpdateEmulationMeetingRequest {
  meetingDate?: string | null;
  attendeesCount?: number | null;
  rosterCount?: number | null;
  summaryText?: string | null;
  limitationText?: string | null;
  directionText?: string | null;
}

export interface UpdateEmulationSelfScoreRequest {
  selfScore: number | null;
}

export interface UpdateEmulationBoardScoreRequest {
  boardScore: number | null;
  boardNote?: string | null;
}

export interface EmulationAwardTypeDto {
  id: string;
  code: string;
  name: string;
  subjectType: EmulationSubjectType;
  level: EmulationAwardLevel;
  track: EmulationAwardTrack;
  countsSchoolQuota: boolean;
  countsUnitQuota: boolean;
  countsCertificateQuota: boolean;
  countsWomenQuota: boolean;
  rules: EmulationAwardRules | null;
}

export interface EmulationNominationFactDto {
  taskCompletionLevel: string | null;
  innovationCount: number;
  innovationNote: string | null;
  unionSeniorityYears: number | null;
  disciplineFree: boolean;
}

export interface EmulationNominationDto {
  id: string;
  campaignId: string;
  departmentId: string | null;
  departmentName: string | null;
  subjectType: EmulationSubjectType;
  memberId: string | null;
  memberName: string | null;
  subjectDepartmentId: string | null;
  subjectDepartmentName: string | null;
  awardTypeId: string;
  awardCode: string;
  awardName: string;
  proposedBy: EmulationProposedBy;
  quotaExempt: boolean;
  concurrentPosition: string | null;
  isFemale: boolean;
  achievementSummary: string | null;
  status: EmulationNominationStatus;
  eligibilityNote: string | null;
  facts: EmulationNominationFactDto | null;
}

export interface CreateEmulationNominationRequest {
  subjectType: EmulationSubjectType;
  memberId?: string | null;
  subjectDepartmentId?: string | null;
  awardTypeId: string;
  proposedBy?: EmulationProposedBy;
  quotaExempt?: boolean;
  concurrentPosition?: string | null;
  isFemale?: boolean;
  achievementSummary?: string | null;
  taskCompletionLevel?: string | null;
  innovationCount?: number;
  innovationNote?: string | null;
  unionSeniorityYears?: number | null;
  disciplineFree?: boolean;
}

export interface EmulationQuotaLineDto {
  code: string;
  label: string;
  used: number;
  cap: number | null;
  exceeded: boolean;
}

export interface EmulationQuotaReportDto {
  lines: EmulationQuotaLineDto[];
}

export interface EmulationCouncilMemberDto {
  id: string;
  userId: string | null;
  fullName: string;
  roleTitle: EmulationCouncilRole;
}

export interface EmulationCouncilSessionItemDto {
  nominationId: string;
  result: EmulationCouncilResult;
  note: string | null;
}

export interface EmulationCouncilSessionDto {
  id: string;
  heldAt: string;
  note: string | null;
  minutesFileUrl: string | null;
  items: EmulationCouncilSessionItemDto[];
}

export interface EmulationCouncilDto {
  id: string;
  members: EmulationCouncilMemberDto[];
  sessions: EmulationCouncilSessionDto[];
}

export interface SaveEmulationCouncilRequest {
  members: Array<{ userId?: string | null; fullName: string; roleTitle: EmulationCouncilRole }>;
}

export interface CreateEmulationCouncilSessionRequest {
  heldAt: string;
  note?: string | null;
  minutesFileUrl?: string | null;
  items: Array<{ nominationId: string; result: EmulationCouncilResult; note?: string | null }>;
}

export interface EmulationDecisionItemDto {
  id: string;
  nominationId: string | null;
  subjectName: string;
  awardName: string;
  awardCode: string;
}

export interface EmulationDecisionDto {
  id: string;
  number: string;
  signedDate: string;
  issuer: EmulationDecisionIssuer;
  fileUrl: string | null;
  status: "ACTIVE" | "REVOKED";
  revocationReason: string | null;
  revokedAt: string | null;
  items: EmulationDecisionItemDto[];
}

export interface CreateEmulationDecisionRequest {
  number: string;
  signedDate: string;
  issuer: EmulationDecisionIssuer;
  fileUrl?: string | null;
  nominationIds: string[];
}

export interface RevokeEmulationDecisionRequest {
  reason: string;
  fileUrl?: string | null;
}

export interface EmulationUpperSubmissionDto {
  id: string;
  target: EmulationUpperTarget;
  title: string;
  status: "DRAFT" | "READY" | "SENT";
  note: string | null;
  nominationIds: string[];
  files: EmulationDossierFileDto[];
}

export interface CreateEmulationUpperSubmissionRequest {
  target: EmulationUpperTarget;
  title: string;
  note?: string | null;
  nominationIds: string[];
}

export interface EmulationPriorAwardDto {
  id: string;
  year: number;
  subjectName: string;
  awardCode: string;
  awardName: string;
  decisionNumber: string | null;
  memberId: string | null;
  departmentId: string | null;
}

export interface CreateEmulationPriorAwardRequest {
  year: number;
  awardTypeId: string;
  subjectName: string;
  decisionNumber?: string | null;
  memberId?: string | null;
  departmentId?: string | null;
}

export interface EmulationAwardBlockDto {
  id: string;
  memberId: string | null;
  memberName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  reason: string;
  active: boolean;
  blockedUntil: string | null;
}

export interface CreateEmulationAwardBlockRequest {
  memberId?: string | null;
  departmentId?: string | null;
  reason: string;
  blockedUntil?: string | null;
}

export interface EmulationDepartmentWorkspaceDto {
  campaign: EmulationCampaignDto;
  rubric: EmulationRubricItemDto[];
  assessment: EmulationAssessmentDto;
  awardTypes: EmulationAwardTypeDto[];
  nominations: EmulationNominationDto[];
  quota: EmulationQuotaReportDto;
  members: Array<{ id: string; fullName: string; gender: string | null }>;
}

export interface EmulationReviewerDto {
  id: string;
  email: string;
  fullName: string;
  rubricItemId: string;
  rubricCode: string;
}

export interface EmulationPersonOptionDto {
  id: string;
  fullName: string;
  departmentId: string | null;
  gender: string | null;
}

export interface EmulationCampaignDetailDto {
  campaign: EmulationCampaignDto;
  rubric: EmulationRubricItemDto[];
  assessments: EmulationAssessmentListItemDto[];
  nominations: EmulationNominationDto[];
  quota: EmulationQuotaReportDto;
  council: EmulationCouncilDto | null;
  decisions: EmulationDecisionDto[];
  upperSubmissions: EmulationUpperSubmissionDto[];
  priorAwards: EmulationPriorAwardDto[];
  blocks: EmulationAwardBlockDto[];
  reviewers: EmulationReviewerDto[];
  awardTypes: EmulationAwardTypeDto[];
  departments: Array<{ id: string; name: string }>;
  members: EmulationPersonOptionDto[];
}

export interface AssignEmulationReviewerRequest {
  email: string;
  rubricItemId: string;
}

export interface EmulationMyAwardDto {
  year: number;
  awardName: string;
  awardCode: string;
  decisionNumber: string | null;
  status: string;
  issuer: string | null;
}
