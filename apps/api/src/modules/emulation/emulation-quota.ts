import type { EmulationAwardRules, EmulationClassification } from "@congdoan/types";

export interface QuotaCounts {
  departmentMemberCount: number;
  schoolMemberCount: number;
  unitIndividualNominations: number;
  schoolAwardNominations: number;
  totDepartmentCount: number;
  htxsNominations: number;
  womenGvnNominations: number;
  womenGvnApproved: number;
  certificateNominations: number;
  certificateCollectiveNominations: number;
}

export interface QuotaLine {
  code: string;
  label: string;
  used: number;
  cap: number | null;
  exceeded: boolean;
}

/** Không vượt quá tỉ lệ: làm tròn xuống. */
export function percentCap(count: number, percent: number): number {
  if (count <= 0 || percent <= 0) return 0;
  return Math.floor((count * percent) / 100);
}

export function evaluateQuotas(input: QuotaCounts): QuotaLine[] {
  const unitCap = percentCap(input.departmentMemberCount, 5);
  const schoolCap = percentCap(input.schoolMemberCount, 5);
  const htxsCap = percentCap(input.totDepartmentCount, 40);
  const womenCap = percentCap(input.womenGvnNominations, 5);
  const certificateCap = percentCap(input.schoolMemberCount, 1);
  const collectiveCertificateCap = Math.floor(certificateCap / 3);

  const lines: QuotaLine[] = [
    {
      code: "UNIT_INDIVIDUAL",
      label: "Danh hiệu và Giấy khen cá nhân trong chỉ tiêu công đoàn bộ phận (5%)",
      used: input.unitIndividualNominations,
      cap: unitCap,
      exceeded: input.unitIndividualNominations > unitCap
    },
    {
      code: "SCHOOL",
      label: "Danh hiệu và khen thưởng Ban chấp hành trường (5% toàn trường)",
      used: input.schoolAwardNominations,
      cap: schoolCap,
      exceeded: input.schoolAwardNominations > schoolCap
    },
    {
      code: "HTXS",
      label: "Công đoàn bộ phận hoàn thành xuất sắc (40% số đơn vị hoàn thành tốt)",
      used: input.htxsNominations,
      cap: htxsCap,
      exceeded: input.htxsNominations > htxsCap
    },
    {
      code: "WOMEN",
      label: "Giỏi việc nước, đảm việc nhà (5% số nữ đạt danh hiệu)",
      used: input.womenGvnApproved,
      cap: womenCap,
      exceeded: input.womenGvnApproved > womenCap
    },
    {
      code: "CERTIFICATE",
      label: "Bằng khen các cấp (1% đoàn viên)",
      used: input.certificateNominations,
      cap: certificateCap,
      exceeded: input.certificateNominations > certificateCap
    },
    {
      code: "CERTIFICATE_COLLECTIVE",
      label: "Bằng khen cho tập thể (không quá 1/3 số Bằng khen)",
      used: input.certificateCollectiveNominations,
      cap: collectiveCertificateCap,
      exceeded: input.certificateCollectiveNominations > collectiveCertificateCap
    }
  ];
  return lines;
}

export function quorumMet(attendees: number, roster: number): boolean {
  if (roster <= 0 || attendees < 0) return false;
  return attendees * 3 >= roster * 2;
}

export function classifyBoardTotal(total: number): EmulationClassification {
  if (total >= 80) return "TOT";
  if (total >= 50) return "HOAN_THANH";
  return "KHONG";
}

export function scoreWithinMax(score: number, maxPoints: number): boolean {
  return score >= 0 && score <= maxPoints + 1e-9;
}

export function hasConsecutiveAwards(years: number[], targetYear: number, needed: number): boolean {
  if (needed <= 0) return true;
  const set = new Set(years);
  for (let offset = 0; offset < needed; offset += 1) {
    if (!set.has(targetYear - offset)) return false;
  }
  return true;
}

export function sameLevelConflict(
  existing: Array<{ level: string; track: string; code: string }>,
  next: { level: string; track: string; code: string }
): boolean {
  return existing.some((item) => {
    if (item.level !== next.level) return false;
    if (item.code === next.code) return true;
    return item.track !== next.track;
  });
}

export function missingRequiredEvidence(
  rows: Array<{ evidenceRequired: string; imageCount: number; pdfCount: number; isLeaf: boolean }>
): number {
  return rows.filter((row) => {
    if (!row.isLeaf || row.evidenceRequired === "NONE") return false;
    if ((row.evidenceRequired === "IMAGE" || row.evidenceRequired === "BOTH") && row.imageCount < 1) return true;
    if ((row.evidenceRequired === "PDF" || row.evidenceRequired === "BOTH") && row.pdfCount < 1) return true;
    return false;
  }).length;
}

export function nominationEligibility(input: {
  rules: EmulationAwardRules | null;
  year: number;
  priorYearsByCode: Record<string, number[]>;
  sameYearAwardCodes: string[];
  innovationCount: number;
  seniorityYears: number | null;
  disciplineFree: boolean;
  blocked: boolean;
  levelConflict: boolean;
}): string[] {
  const reasons: string[] = [];
  if (input.blocked) {
    reasons.push("Đang bị chặn khen thưởng vì kỷ luật, thanh tra hoặc khiếu nại chưa kết thúc.");
  }
  if (input.levelConflict) {
    reasons.push("Cùng một cấp đã có hình thức khen toàn diện hoặc chuyên đề cho thành tích này.");
  }
  const rules = input.rules;
  if (!rules) return reasons;
  if (rules.requiresSameYearAward && !input.sameYearAwardCodes.includes(rules.requiresSameYearAward)) {
    reasons.push("Chưa có danh hiệu hoặc hình thức khen bắt buộc trong cùng năm.");
  }
  if (rules.requiredAwardCodes && rules.consecutiveYears) {
    const ok = rules.requiredAwardCodes.some((code) =>
      hasConsecutiveAwards(input.priorYearsByCode[code] ?? [], input.year, rules.consecutiveYears ?? 1)
    );
    if (!ok) {
      reasons.push("Chưa đủ số năm liên tiếp đạt danh hiệu hoặc hình thức khen cấp dưới.");
    }
  }
  if (rules.priorAwardCodes?.length) {
    const ok = rules.priorAwardCodes.some((code) =>
      (input.priorYearsByCode[code] ?? []).some((year) => year < input.year)
    );
    if (!ok) {
      reasons.push("Chưa được khen thưởng cấp dưới trước năm đề nghị.");
    }
  }
  if (rules.minInnovations != null && input.innovationCount < rules.minInnovations) {
    reasons.push("Chưa đủ sáng kiến hoặc đề tài đã nghiệm thu và áp dụng.");
  }
  if (rules.minSeniorityYears != null && (input.seniorityYears ?? 0) < rules.minSeniorityYears) {
    reasons.push("Chưa đủ thâm niên công tác công đoàn.");
  }
  if (rules.requiresDisciplineFree && !input.disciplineFree) {
    reasons.push("Đã bị kỷ luật trong thời gian xét khen thưởng.");
  }
  return reasons;
}
