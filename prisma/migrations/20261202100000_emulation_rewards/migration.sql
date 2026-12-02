-- Phân hệ thi đua khen thưởng: đợt, thang điểm, phiếu chấm hai lớp, đề xuất, hội đồng, quyết định.

CREATE TABLE [dbo].[emulation_campaigns] (
    [id] NVARCHAR(1000) NOT NULL,
    [year] INT NOT NULL,
    [name] NVARCHAR(1000) NOT NULL,
    [kind] VARCHAR(30) NOT NULL,
    [status] VARCHAR(20) NOT NULL CONSTRAINT [emulation_campaigns_status_df] DEFAULT 'DRAFT',
    [departmentDeadline] DATETIME2,
    [upperLevelDeadline] DATETIME2,
    [creativeLaborDeadline] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_campaigns_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [emulation_campaigns_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_campaigns_year_kind_key] UNIQUE NONCLUSTERED ([year],[kind])
);

CREATE TABLE [dbo].[emulation_rubrics] (
    [id] NVARCHAR(1000) NOT NULL,
    [campaignId] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [emulation_rubrics_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_rubrics_campaignId_key] UNIQUE NONCLUSTERED ([campaignId])
);

CREATE TABLE [dbo].[emulation_rubric_items] (
    [id] NVARCHAR(1000) NOT NULL,
    [rubricId] NVARCHAR(1000) NOT NULL,
    [parentId] NVARCHAR(1000),
    [code] NVARCHAR(1000) NOT NULL,
    [title] NVARCHAR(MAX) NOT NULL,
    [guidance] NVARCHAR(MAX),
    [maxPoints] DECIMAL(6,2) NOT NULL,
    [evidenceRequired] VARCHAR(10) NOT NULL CONSTRAINT [emulation_rubric_items_evidenceRequired_df] DEFAULT 'NONE',
    [sortOrder] INT NOT NULL CONSTRAINT [emulation_rubric_items_sortOrder_df] DEFAULT 0,
    CONSTRAINT [emulation_rubric_items_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_rubric_items_rubricId_code_key] UNIQUE NONCLUSTERED ([rubricId],[code])
);

CREATE TABLE [dbo].[emulation_department_assessments] (
    [id] NVARCHAR(1000) NOT NULL,
    [campaignId] NVARCHAR(1000) NOT NULL,
    [departmentId] NVARCHAR(1000) NOT NULL,
    [status] VARCHAR(20) NOT NULL CONSTRAINT [emulation_department_assessments_status_df] DEFAULT 'DRAFT',
    [meetingDate] DATETIME2,
    [attendeesCount] INT,
    [rosterCount] INT,
    [quorumMet] BIT NOT NULL CONSTRAINT [emulation_department_assessments_quorumMet_df] DEFAULT 0,
    [summaryText] NVARCHAR(MAX),
    [limitationText] NVARCHAR(MAX),
    [directionText] NVARCHAR(MAX),
    [returnedReason] NVARCHAR(MAX),
    [classification] VARCHAR(20),
    [selfTotal] DECIMAL(7,2),
    [boardTotal] DECIMAL(7,2),
    [reopenedUntil] DATETIME2,
    [submittedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_department_assessments_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [emulation_department_assessments_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_department_assessments_campaignId_departmentId_key] UNIQUE NONCLUSTERED ([campaignId],[departmentId])
);

CREATE TABLE [dbo].[emulation_assessment_scores] (
    [id] NVARCHAR(1000) NOT NULL,
    [assessmentId] NVARCHAR(1000) NOT NULL,
    [rubricItemId] NVARCHAR(1000) NOT NULL,
    [selfScore] DECIMAL(6,2),
    [boardScore] DECIMAL(6,2),
    [boardNote] NVARCHAR(MAX),
    [boardScoredByUserId] NVARCHAR(1000),
    [boardScoredAt] DATETIME2,
    CONSTRAINT [emulation_assessment_scores_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_assessment_scores_assessmentId_rubricItemId_key] UNIQUE NONCLUSTERED ([assessmentId],[rubricItemId])
);

CREATE TABLE [dbo].[emulation_assessment_evidence] (
    [id] NVARCHAR(1000) NOT NULL,
    [scoreId] NVARCHAR(1000) NOT NULL,
    [kind] VARCHAR(10) NOT NULL,
    [fileUrl] NVARCHAR(1000) NOT NULL,
    [fileName] NVARCHAR(1000) NOT NULL,
    [uploadedByUserId] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_assessment_evidence_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [emulation_assessment_evidence_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_award_types] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(1000) NOT NULL,
    [subjectType] VARCHAR(20) NOT NULL,
    [level] VARCHAR(20) NOT NULL,
    [track] VARCHAR(20) NOT NULL CONSTRAINT [emulation_award_types_track_df] DEFAULT 'COMPREHENSIVE',
    [countsSchoolQuota] BIT NOT NULL CONSTRAINT [emulation_award_types_countsSchoolQuota_df] DEFAULT 0,
    [countsUnitQuota] BIT NOT NULL CONSTRAINT [emulation_award_types_countsUnitQuota_df] DEFAULT 0,
    [countsCertificateQuota] BIT NOT NULL CONSTRAINT [emulation_award_types_countsCertificateQuota_df] DEFAULT 0,
    [countsWomenQuota] BIT NOT NULL CONSTRAINT [emulation_award_types_countsWomenQuota_df] DEFAULT 0,
    [checklistJson] NVARCHAR(MAX),
    [rulesJson] NVARCHAR(MAX),
    [sortOrder] INT NOT NULL CONSTRAINT [emulation_award_types_sortOrder_df] DEFAULT 0,
    CONSTRAINT [emulation_award_types_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_award_types_code_key] UNIQUE NONCLUSTERED ([code])
);

CREATE TABLE [dbo].[emulation_nominations] (
    [id] NVARCHAR(1000) NOT NULL,
    [campaignId] NVARCHAR(1000) NOT NULL,
    [departmentId] NVARCHAR(1000),
    [subjectType] VARCHAR(20) NOT NULL,
    [memberId] NVARCHAR(1000),
    [subjectDepartmentId] NVARCHAR(1000),
    [awardTypeId] NVARCHAR(1000) NOT NULL,
    [proposedBy] VARCHAR(30) NOT NULL CONSTRAINT [emulation_nominations_proposedBy_df] DEFAULT 'DEPARTMENT',
    [quotaExempt] BIT NOT NULL CONSTRAINT [emulation_nominations_quotaExempt_df] DEFAULT 0,
    [concurrentPosition] NVARCHAR(1000),
    [isFemale] BIT NOT NULL CONSTRAINT [emulation_nominations_isFemale_df] DEFAULT 0,
    [achievementSummary] NVARCHAR(MAX),
    [status] VARCHAR(30) NOT NULL CONSTRAINT [emulation_nominations_status_df] DEFAULT 'DRAFT',
    [eligibilityNote] NVARCHAR(MAX),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_nominations_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [emulation_nominations_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_nomination_facts] (
    [id] NVARCHAR(1000) NOT NULL,
    [nominationId] NVARCHAR(1000) NOT NULL,
    [taskCompletionLevel] VARCHAR(30),
    [innovationCount] INT NOT NULL CONSTRAINT [emulation_nomination_facts_innovationCount_df] DEFAULT 0,
    [innovationNote] NVARCHAR(MAX),
    [unionSeniorityYears] INT,
    [disciplineFree] BIT NOT NULL CONSTRAINT [emulation_nomination_facts_disciplineFree_df] DEFAULT 1,
    CONSTRAINT [emulation_nomination_facts_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_nomination_facts_nominationId_key] UNIQUE NONCLUSTERED ([nominationId])
);

CREATE TABLE [dbo].[emulation_award_blocks] (
    [id] NVARCHAR(1000) NOT NULL,
    [memberId] NVARCHAR(1000),
    [departmentId] NVARCHAR(1000),
    [reason] NVARCHAR(MAX) NOT NULL,
    [active] BIT NOT NULL CONSTRAINT [emulation_award_blocks_active_df] DEFAULT 1,
    [blockedUntil] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_award_blocks_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [emulation_award_blocks_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_councils] (
    [id] NVARCHAR(1000) NOT NULL,
    [campaignId] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [emulation_councils_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_councils_campaignId_key] UNIQUE NONCLUSTERED ([campaignId])
);

CREATE TABLE [dbo].[emulation_council_members] (
    [id] NVARCHAR(1000) NOT NULL,
    [councilId] NVARCHAR(1000) NOT NULL,
    [userId] NVARCHAR(1000),
    [fullName] NVARCHAR(1000) NOT NULL,
    [roleTitle] VARCHAR(30) NOT NULL,
    CONSTRAINT [emulation_council_members_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_council_sessions] (
    [id] NVARCHAR(1000) NOT NULL,
    [councilId] NVARCHAR(1000) NOT NULL,
    [heldAt] DATETIME2 NOT NULL,
    [minutesFileUrl] NVARCHAR(1000),
    [note] NVARCHAR(MAX),
    CONSTRAINT [emulation_council_sessions_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_council_session_items] (
    [id] NVARCHAR(1000) NOT NULL,
    [sessionId] NVARCHAR(1000) NOT NULL,
    [nominationId] NVARCHAR(1000) NOT NULL,
    [result] VARCHAR(20) NOT NULL,
    [note] NVARCHAR(MAX),
    CONSTRAINT [emulation_council_session_items_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_council_session_items_sessionId_nominationId_key] UNIQUE NONCLUSTERED ([sessionId],[nominationId])
);

CREATE TABLE [dbo].[emulation_decisions] (
    [id] NVARCHAR(1000) NOT NULL,
    [campaignId] NVARCHAR(1000),
    [number] NVARCHAR(1000) NOT NULL,
    [signedDate] DATETIME2 NOT NULL,
    [issuer] VARCHAR(20) NOT NULL,
    [fileUrl] NVARCHAR(1000),
    [status] VARCHAR(20) NOT NULL CONSTRAINT [emulation_decisions_status_df] DEFAULT 'ACTIVE',
    [revocationReason] NVARCHAR(MAX),
    [revocationFileUrl] NVARCHAR(1000),
    [revokedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_decisions_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [emulation_decisions_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_decision_items] (
    [id] NVARCHAR(1000) NOT NULL,
    [decisionId] NVARCHAR(1000) NOT NULL,
    [nominationId] NVARCHAR(1000),
    [memberId] NVARCHAR(1000),
    [departmentId] NVARCHAR(1000),
    [awardTypeId] NVARCHAR(1000) NOT NULL,
    [subjectName] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [emulation_decision_items_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_upper_submissions] (
    [id] NVARCHAR(1000) NOT NULL,
    [campaignId] NVARCHAR(1000) NOT NULL,
    [target] VARCHAR(10) NOT NULL,
    [title] NVARCHAR(1000) NOT NULL,
    [status] VARCHAR(20) NOT NULL CONSTRAINT [emulation_upper_submissions_status_df] DEFAULT 'DRAFT',
    [note] NVARCHAR(MAX),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_upper_submissions_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [emulation_upper_submissions_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_dossier_files] (
    [id] NVARCHAR(1000) NOT NULL,
    [assessmentId] NVARCHAR(1000),
    [nominationId] NVARCHAR(1000),
    [upperSubmissionId] NVARCHAR(1000),
    [kind] VARCHAR(40) NOT NULL,
    [fileUrl] NVARCHAR(1000) NOT NULL,
    [fileName] NVARCHAR(1000) NOT NULL,
    [digitallySigned] BIT NOT NULL CONSTRAINT [emulation_dossier_files_digitallySigned_df] DEFAULT 0,
    [uploadedByUserId] NVARCHAR(1000),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [emulation_dossier_files_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [emulation_dossier_files_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_upper_submission_nominations] (
    [submissionId] NVARCHAR(1000) NOT NULL,
    [nominationId] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [emulation_upper_submission_nominations_pkey] PRIMARY KEY CLUSTERED ([submissionId],[nominationId])
);

CREATE TABLE [dbo].[emulation_prior_awards] (
    [id] NVARCHAR(1000) NOT NULL,
    [year] INT NOT NULL,
    [memberId] NVARCHAR(1000),
    [departmentId] NVARCHAR(1000),
    [awardTypeId] NVARCHAR(1000) NOT NULL,
    [decisionNumber] NVARCHAR(1000),
    [subjectName] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [emulation_prior_awards_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE TABLE [dbo].[emulation_reviewer_assignments] (
    [id] NVARCHAR(1000) NOT NULL,
    [campaignId] NVARCHAR(1000) NOT NULL,
    [userId] NVARCHAR(1000) NOT NULL,
    [rubricItemId] NVARCHAR(1000) NOT NULL,
    CONSTRAINT [emulation_reviewer_assignments_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [emulation_reviewer_assignments_campaign_user_item_key] UNIQUE NONCLUSTERED ([campaignId],[userId],[rubricItemId])
);

CREATE NONCLUSTERED INDEX [emulation_rubric_items_rubricId_parentId_idx] ON [dbo].[emulation_rubric_items]([rubricId], [parentId]);
CREATE NONCLUSTERED INDEX [emulation_department_assessments_campaignId_status_idx] ON [dbo].[emulation_department_assessments]([campaignId], [status]);
CREATE NONCLUSTERED INDEX [emulation_assessment_scores_rubricItemId_idx] ON [dbo].[emulation_assessment_scores]([rubricItemId]);
CREATE NONCLUSTERED INDEX [emulation_assessment_evidence_scoreId_idx] ON [dbo].[emulation_assessment_evidence]([scoreId]);
CREATE NONCLUSTERED INDEX [emulation_nominations_campaignId_departmentId_idx] ON [dbo].[emulation_nominations]([campaignId], [departmentId]);
CREATE NONCLUSTERED INDEX [emulation_nominations_campaignId_status_idx] ON [dbo].[emulation_nominations]([campaignId], [status]);
CREATE NONCLUSTERED INDEX [emulation_nominations_memberId_idx] ON [dbo].[emulation_nominations]([memberId]);
CREATE NONCLUSTERED INDEX [emulation_award_blocks_memberId_idx] ON [dbo].[emulation_award_blocks]([memberId]);
CREATE NONCLUSTERED INDEX [emulation_award_blocks_departmentId_idx] ON [dbo].[emulation_award_blocks]([departmentId]);
CREATE NONCLUSTERED INDEX [emulation_council_members_councilId_idx] ON [dbo].[emulation_council_members]([councilId]);
CREATE NONCLUSTERED INDEX [emulation_council_sessions_councilId_idx] ON [dbo].[emulation_council_sessions]([councilId]);
CREATE NONCLUSTERED INDEX [emulation_council_session_items_nominationId_idx] ON [dbo].[emulation_council_session_items]([nominationId]);
CREATE NONCLUSTERED INDEX [emulation_decisions_campaignId_idx] ON [dbo].[emulation_decisions]([campaignId]);
CREATE NONCLUSTERED INDEX [emulation_decision_items_decisionId_idx] ON [dbo].[emulation_decision_items]([decisionId]);
CREATE NONCLUSTERED INDEX [emulation_decision_items_nominationId_idx] ON [dbo].[emulation_decision_items]([nominationId]);
CREATE NONCLUSTERED INDEX [emulation_decision_items_memberId_idx] ON [dbo].[emulation_decision_items]([memberId]);
CREATE NONCLUSTERED INDEX [emulation_decision_items_departmentId_idx] ON [dbo].[emulation_decision_items]([departmentId]);
CREATE NONCLUSTERED INDEX [emulation_upper_submissions_campaignId_idx] ON [dbo].[emulation_upper_submissions]([campaignId]);
CREATE NONCLUSTERED INDEX [emulation_dossier_files_assessmentId_idx] ON [dbo].[emulation_dossier_files]([assessmentId]);
CREATE NONCLUSTERED INDEX [emulation_dossier_files_nominationId_idx] ON [dbo].[emulation_dossier_files]([nominationId]);
CREATE NONCLUSTERED INDEX [emulation_upper_submission_nominations_nominationId_idx] ON [dbo].[emulation_upper_submission_nominations]([nominationId]);
CREATE NONCLUSTERED INDEX [emulation_prior_awards_year_idx] ON [dbo].[emulation_prior_awards]([year]);
CREATE NONCLUSTERED INDEX [emulation_prior_awards_memberId_idx] ON [dbo].[emulation_prior_awards]([memberId]);
CREATE NONCLUSTERED INDEX [emulation_prior_awards_departmentId_idx] ON [dbo].[emulation_prior_awards]([departmentId]);
CREATE NONCLUSTERED INDEX [emulation_reviewer_assignments_campaignId_idx] ON [dbo].[emulation_reviewer_assignments]([campaignId]);

ALTER TABLE [dbo].[emulation_rubrics] ADD CONSTRAINT [emulation_rubrics_campaignId_fkey] FOREIGN KEY ([campaignId]) REFERENCES [dbo].[emulation_campaigns]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_rubric_items] ADD CONSTRAINT [emulation_rubric_items_rubricId_fkey] FOREIGN KEY ([rubricId]) REFERENCES [dbo].[emulation_rubrics]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_rubric_items] ADD CONSTRAINT [emulation_rubric_items_parentId_fkey] FOREIGN KEY ([parentId]) REFERENCES [dbo].[emulation_rubric_items]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_department_assessments] ADD CONSTRAINT [emulation_department_assessments_campaignId_fkey] FOREIGN KEY ([campaignId]) REFERENCES [dbo].[emulation_campaigns]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_department_assessments] ADD CONSTRAINT [emulation_department_assessments_departmentId_fkey] FOREIGN KEY ([departmentId]) REFERENCES [dbo].[union_departments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_assessment_scores] ADD CONSTRAINT [emulation_assessment_scores_assessmentId_fkey] FOREIGN KEY ([assessmentId]) REFERENCES [dbo].[emulation_department_assessments]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_assessment_scores] ADD CONSTRAINT [emulation_assessment_scores_rubricItemId_fkey] FOREIGN KEY ([rubricItemId]) REFERENCES [dbo].[emulation_rubric_items]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_assessment_scores] ADD CONSTRAINT [emulation_assessment_scores_boardScoredByUserId_fkey] FOREIGN KEY ([boardScoredByUserId]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_assessment_evidence] ADD CONSTRAINT [emulation_assessment_evidence_scoreId_fkey] FOREIGN KEY ([scoreId]) REFERENCES [dbo].[emulation_assessment_scores]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_nominations] ADD CONSTRAINT [emulation_nominations_campaignId_fkey] FOREIGN KEY ([campaignId]) REFERENCES [dbo].[emulation_campaigns]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_nominations] ADD CONSTRAINT [emulation_nominations_departmentId_fkey] FOREIGN KEY ([departmentId]) REFERENCES [dbo].[union_departments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_nominations] ADD CONSTRAINT [emulation_nominations_memberId_fkey] FOREIGN KEY ([memberId]) REFERENCES [dbo].[union_members]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_nominations] ADD CONSTRAINT [emulation_nominations_subjectDepartmentId_fkey] FOREIGN KEY ([subjectDepartmentId]) REFERENCES [dbo].[union_departments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_nominations] ADD CONSTRAINT [emulation_nominations_awardTypeId_fkey] FOREIGN KEY ([awardTypeId]) REFERENCES [dbo].[emulation_award_types]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_nomination_facts] ADD CONSTRAINT [emulation_nomination_facts_nominationId_fkey] FOREIGN KEY ([nominationId]) REFERENCES [dbo].[emulation_nominations]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_award_blocks] ADD CONSTRAINT [emulation_award_blocks_memberId_fkey] FOREIGN KEY ([memberId]) REFERENCES [dbo].[union_members]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_award_blocks] ADD CONSTRAINT [emulation_award_blocks_departmentId_fkey] FOREIGN KEY ([departmentId]) REFERENCES [dbo].[union_departments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_councils] ADD CONSTRAINT [emulation_councils_campaignId_fkey] FOREIGN KEY ([campaignId]) REFERENCES [dbo].[emulation_campaigns]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_council_members] ADD CONSTRAINT [emulation_council_members_councilId_fkey] FOREIGN KEY ([councilId]) REFERENCES [dbo].[emulation_councils]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_council_members] ADD CONSTRAINT [emulation_council_members_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_council_sessions] ADD CONSTRAINT [emulation_council_sessions_councilId_fkey] FOREIGN KEY ([councilId]) REFERENCES [dbo].[emulation_councils]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_council_session_items] ADD CONSTRAINT [emulation_council_session_items_sessionId_fkey] FOREIGN KEY ([sessionId]) REFERENCES [dbo].[emulation_council_sessions]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_council_session_items] ADD CONSTRAINT [emulation_council_session_items_nominationId_fkey] FOREIGN KEY ([nominationId]) REFERENCES [dbo].[emulation_nominations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_decisions] ADD CONSTRAINT [emulation_decisions_campaignId_fkey] FOREIGN KEY ([campaignId]) REFERENCES [dbo].[emulation_campaigns]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_decision_items] ADD CONSTRAINT [emulation_decision_items_decisionId_fkey] FOREIGN KEY ([decisionId]) REFERENCES [dbo].[emulation_decisions]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_decision_items] ADD CONSTRAINT [emulation_decision_items_nominationId_fkey] FOREIGN KEY ([nominationId]) REFERENCES [dbo].[emulation_nominations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_decision_items] ADD CONSTRAINT [emulation_decision_items_memberId_fkey] FOREIGN KEY ([memberId]) REFERENCES [dbo].[union_members]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_decision_items] ADD CONSTRAINT [emulation_decision_items_departmentId_fkey] FOREIGN KEY ([departmentId]) REFERENCES [dbo].[union_departments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_decision_items] ADD CONSTRAINT [emulation_decision_items_awardTypeId_fkey] FOREIGN KEY ([awardTypeId]) REFERENCES [dbo].[emulation_award_types]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_upper_submissions] ADD CONSTRAINT [emulation_upper_submissions_campaignId_fkey] FOREIGN KEY ([campaignId]) REFERENCES [dbo].[emulation_campaigns]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_dossier_files] ADD CONSTRAINT [emulation_dossier_files_assessmentId_fkey] FOREIGN KEY ([assessmentId]) REFERENCES [dbo].[emulation_department_assessments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_dossier_files] ADD CONSTRAINT [emulation_dossier_files_nominationId_fkey] FOREIGN KEY ([nominationId]) REFERENCES [dbo].[emulation_nominations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_dossier_files] ADD CONSTRAINT [emulation_dossier_files_upperSubmissionId_fkey] FOREIGN KEY ([upperSubmissionId]) REFERENCES [dbo].[emulation_upper_submissions]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_upper_submission_nominations] ADD CONSTRAINT [emulation_upper_submission_nominations_submissionId_fkey] FOREIGN KEY ([submissionId]) REFERENCES [dbo].[emulation_upper_submissions]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_upper_submission_nominations] ADD CONSTRAINT [emulation_upper_submission_nominations_nominationId_fkey] FOREIGN KEY ([nominationId]) REFERENCES [dbo].[emulation_nominations]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_prior_awards] ADD CONSTRAINT [emulation_prior_awards_memberId_fkey] FOREIGN KEY ([memberId]) REFERENCES [dbo].[union_members]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_prior_awards] ADD CONSTRAINT [emulation_prior_awards_departmentId_fkey] FOREIGN KEY ([departmentId]) REFERENCES [dbo].[union_departments]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_prior_awards] ADD CONSTRAINT [emulation_prior_awards_awardTypeId_fkey] FOREIGN KEY ([awardTypeId]) REFERENCES [dbo].[emulation_award_types]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_reviewer_assignments] ADD CONSTRAINT [emulation_reviewer_assignments_campaignId_fkey] FOREIGN KEY ([campaignId]) REFERENCES [dbo].[emulation_campaigns]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_reviewer_assignments] ADD CONSTRAINT [emulation_reviewer_assignments_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[emulation_reviewer_assignments] ADD CONSTRAINT [emulation_reviewer_assignments_rubricItemId_fkey] FOREIGN KEY ([rubricItemId]) REFERENCES [dbo].[emulation_rubric_items]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
