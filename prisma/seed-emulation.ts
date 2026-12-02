import type { PrismaClient } from "@prisma/client";

const AWARD_TYPES = [
  { code: "DVCD_XUAT_SAC", name: "Đoàn viên công đoàn xuất sắc", subjectType: "INDIVIDUAL", level: "SCHOOL", track: "COMPREHENSIVE", countsSchoolQuota: true, countsUnitQuota: true, sortOrder: 10 },
  { code: "CDBP_HTXS", name: "Công đoàn bộ phận hoàn thành xuất sắc nhiệm vụ", subjectType: "COLLECTIVE", level: "SCHOOL", track: "COMPREHENSIVE", countsSchoolQuota: true, sortOrder: 20 },
  { code: "GIAY_KHEN_CA_NHAN", name: "Giấy khen của Ban chấp hành Công đoàn trường (cá nhân)", subjectType: "INDIVIDUAL", level: "SCHOOL", track: "COMPREHENSIVE", countsSchoolQuota: true, countsUnitQuota: true, sortOrder: 30, rulesJson: JSON.stringify({ requiresSameYearAward: "DVCD_XUAT_SAC" }) },
  { code: "GIAY_KHEN_TAP_THE", name: "Giấy khen của Ban chấp hành Công đoàn trường (tập thể)", subjectType: "COLLECTIVE", level: "SCHOOL", track: "COMPREHENSIVE", countsSchoolQuota: true, sortOrder: 40, rulesJson: JSON.stringify({ consecutiveYears: 2, requiredAwardCodes: ["CDBP_HTXS"] }) },
  { code: "GVN_DVN_CA_NHAN", name: "Giỏi việc nước, đảm việc nhà (cá nhân)", subjectType: "INDIVIDUAL", level: "SCHOOL", track: "THEMATIC", countsWomenQuota: true, sortOrder: 50 },
  { code: "GVN_DVN_TAP_THE", name: "Giỏi việc nước, đảm việc nhà (tập thể)", subjectType: "COLLECTIVE", level: "SCHOOL", track: "THEMATIC", sortOrder: 60 },
  { code: "BANG_KHEN_CDGD_CN", name: "Bằng khen của Công đoàn Giáo dục Việt Nam (cá nhân)", subjectType: "INDIVIDUAL", level: "CDGD", track: "COMPREHENSIVE", countsCertificateQuota: true, sortOrder: 70, rulesJson: JSON.stringify({ minInnovations: 1, priorAwardCodes: ["GIAY_KHEN_CA_NHAN"] }) },
  { code: "BANG_KHEN_CDGD_TT", name: "Bằng khen của Công đoàn Giáo dục Việt Nam (tập thể)", subjectType: "COLLECTIVE", level: "CDGD", track: "COMPREHENSIVE", countsCertificateQuota: true, sortOrder: 80, rulesJson: JSON.stringify({ priorAwardCodes: ["GIAY_KHEN_TAP_THE"] }) },
  { code: "BANG_KHEN_CDGD_CHUYEN_DE", name: "Bằng khen chuyên đề của Công đoàn Giáo dục Việt Nam", subjectType: "INDIVIDUAL", level: "CDGD", track: "THEMATIC", countsCertificateQuota: true, sortOrder: 90 },
  { code: "BANG_KHEN_TLD_CN", name: "Bằng khen của Tổng Liên đoàn (cá nhân)", subjectType: "INDIVIDUAL", level: "TLD", track: "COMPREHENSIVE", countsCertificateQuota: true, sortOrder: 100, rulesJson: JSON.stringify({ minInnovations: 2, priorAwardCodes: ["BANG_KHEN_CDGD_CN"] }) },
  { code: "BANG_KHEN_TLD_TT", name: "Bằng khen của Tổng Liên đoàn (tập thể)", subjectType: "COLLECTIVE", level: "TLD", track: "COMPREHENSIVE", countsCertificateQuota: true, sortOrder: 110, rulesJson: JSON.stringify({ priorAwardCodes: ["BANG_KHEN_CDGD_TT"] }) },
  { code: "CO_THI_DUA_CDGD", name: "Cờ thi đua của Công đoàn Giáo dục Việt Nam", subjectType: "COLLECTIVE", level: "CDGD", track: "COMPREHENSIVE", sortOrder: 120 },
  { code: "CO_THI_DUA_TLD", name: "Cờ thi đua của Tổng Liên đoàn", subjectType: "COLLECTIVE", level: "TLD", track: "COMPREHENSIVE", sortOrder: 130 },
  { code: "BANG_LAO_DONG_SANG_TAO", name: "Bằng Lao động sáng tạo", subjectType: "INDIVIDUAL", level: "TLD", track: "THEMATIC", sortOrder: 140, rulesJson: JSON.stringify({ minInnovations: 1 }) },
  { code: "KY_NIEM_CHUONG", name: "Kỷ niệm chương Vì sự nghiệp xây dựng tổ chức Công đoàn", subjectType: "INDIVIDUAL", level: "TLD", track: "COMPREHENSIVE", sortOrder: 150, rulesJson: JSON.stringify({ minSeniorityYears: 5, requiresDisciplineFree: true }) }
] as const;

const RUBRIC = [
  { code: "I", title: "Đại diện, chăm lo, bảo vệ quyền và lợi ích của đoàn viên", maxPoints: 35, parent: null, evidence: "NONE", guidance: null, sortOrder: 10 },
  { code: "I.1", title: "Nắm bắt tâm tư, nguyện vọng và phản ánh với chuyên môn đồng cấp, Công đoàn cấp trên", maxPoints: 10, parent: "I", evidence: "BOTH", guidance: "Biên bản sinh hoạt hoặc sổ ghi ý kiến đoàn viên.", sortOrder: 11 },
  { code: "I.2", title: "Chăm lo đời sống vật chất, tinh thần; thăm hỏi khi ốm đau, hiếu hỷ, khó khăn", maxPoints: 15, parent: "I", evidence: "BOTH", guidance: "Danh sách thăm hỏi và minh chứng hoạt động chăm lo.", sortOrder: 12 },
  { code: "I.3", title: "Tham gia giám sát chế độ, chính sách và quy chế dân chủ tại đơn vị", maxPoints: 10, parent: "I", evidence: "PDF", guidance: "Biên bản giám sát hoặc kiến nghị đã gửi.", sortOrder: 13 },
  { code: "II", title: "Tuyên truyền, giáo dục và các phong trào thi đua", maxPoints: 25, parent: null, evidence: "NONE", guidance: null, sortOrder: 20 },
  { code: "II.1", title: "Tuyên truyền chủ trương của Đảng, chính sách pháp luật và quy định của Nhà trường", maxPoints: 8, parent: "II", evidence: "BOTH", guidance: "Kế hoạch hoặc hình ảnh buổi tuyên truyền.", sortOrder: 21 },
  { code: "II.2", title: "Vận động đoàn viên học tập, nghiên cứu khoa học, nâng cao trình độ", maxPoints: 7, parent: "II", evidence: "PDF", guidance: "Danh sách đoàn viên tham gia học tập hoặc nghiên cứu.", sortOrder: 22 },
  { code: "II.3", title: "Triển khai phong trào Dạy tốt - Học tốt và Giỏi việc nước, đảm việc nhà", maxPoints: 10, parent: "II", evidence: "BOTH", guidance: "Báo cáo kết quả phong trào tại đơn vị.", sortOrder: 23 },
  { code: "III", title: "Xây dựng tổ chức công đoàn và tham gia xây dựng Đảng, chính quyền", maxPoints: 20, parent: null, evidence: "NONE", guidance: null, sortOrder: 30 },
  { code: "III.1", title: "Duy trì sinh hoạt công đoàn bộ phận đúng quy định", maxPoints: 8, parent: "III", evidence: "PDF", guidance: "Sổ hoặc biên bản sinh hoạt.", sortOrder: 31 },
  { code: "III.2", title: "Phát triển, quản lý đoàn viên và giới thiệu đoàn viên ưu tú cho Đảng", maxPoints: 6, parent: "III", evidence: "PDF", guidance: "Danh sách phát triển đoàn viên hoặc giới thiệu Đảng.", sortOrder: 32 },
  { code: "III.3", title: "Tham gia góp ý xây dựng đơn vị", maxPoints: 6, parent: "III", evidence: "PDF", guidance: "Văn bản góp ý hoặc biên bản làm việc với chuyên môn.", sortOrder: 33 },
  { code: "IV", title: "Hiệu quả hoạt động của chủ tịch và công tác điều hành", maxPoints: 20, parent: null, evidence: "NONE", guidance: null, sortOrder: 40 },
  { code: "IV.1", title: "Xây dựng, thực hiện quy chế và triển khai nhiệm vụ công đoàn bộ phận", maxPoints: 10, parent: "IV", evidence: "PDF", guidance: "Quy chế hoạt động hoặc nghị quyết phân công.", sortOrder: 41 },
  { code: "IV.2", title: "Thực hiện đầy đủ, đúng hạn chế độ thông tin, báo cáo", maxPoints: 10, parent: "IV", evidence: "PDF", guidance: "Các báo cáo đã gửi Công đoàn trường.", sortOrder: 42 },
  { code: "V", title: "Điểm thưởng", maxPoints: 5, parent: null, evidence: "NONE", guidance: null, sortOrder: 50 },
  { code: "V.1", title: "Mô hình sáng tạo hoặc thành tích đặc biệt xuất sắc", maxPoints: 5, parent: "V", evidence: "BOTH", guidance: "Mô tả mô hình và minh chứng. Không có thì chấm 0.", sortOrder: 51 }
];

export async function seedEmulation(prisma: PrismaClient): Promise<void> {
  for (const award of AWARD_TYPES) {
    await prisma.emulationAwardType.upsert({
      where: { code: award.code },
      update: {
        name: award.name,
        subjectType: award.subjectType,
        level: award.level,
        track: award.track,
        countsSchoolQuota: "countsSchoolQuota" in award ? award.countsSchoolQuota : false,
        countsUnitQuota: "countsUnitQuota" in award ? award.countsUnitQuota : false,
        countsCertificateQuota: "countsCertificateQuota" in award ? award.countsCertificateQuota : false,
        countsWomenQuota: "countsWomenQuota" in award ? award.countsWomenQuota : false,
        rulesJson: "rulesJson" in award ? award.rulesJson : null,
        sortOrder: award.sortOrder
      },
      create: {
        code: award.code,
        name: award.name,
        subjectType: award.subjectType,
        level: award.level,
        track: award.track,
        countsSchoolQuota: "countsSchoolQuota" in award ? award.countsSchoolQuota : false,
        countsUnitQuota: "countsUnitQuota" in award ? award.countsUnitQuota : false,
        countsCertificateQuota: "countsCertificateQuota" in award ? award.countsCertificateQuota : false,
        countsWomenQuota: "countsWomenQuota" in award ? award.countsWomenQuota : false,
        rulesJson: "rulesJson" in award ? award.rulesJson : null,
        sortOrder: award.sortOrder
      }
    });
  }

  const campaign = await prisma.emulationCampaign.upsert({
    where: { year_kind: { year: 2026, kind: "ANNUAL" } },
    update: {},
    create: {
      year: 2026,
      kind: "ANNUAL",
      name: "Tổng kết hoạt động công đoàn năm 2026",
      status: "OPEN",
      departmentDeadline: new Date("2026-12-25T10:00:00.000Z"),
      upperLevelDeadline: new Date("2027-01-31T17:00:00.000Z"),
      creativeLaborDeadline: new Date("2027-07-15T17:00:00.000Z")
    }
  });

  const rubric = await prisma.emulationRubric.upsert({
    where: { campaignId: campaign.id },
    update: {},
    create: { campaignId: campaign.id }
  });

  const ids = new Map<string, string>();
  for (const item of RUBRIC.filter((row) => row.parent == null)) {
    const saved = await prisma.emulationRubricItem.upsert({
      where: { rubricId_code: { rubricId: rubric.id, code: item.code } },
      update: { title: item.title, maxPoints: item.maxPoints, sortOrder: item.sortOrder },
      create: {
        rubricId: rubric.id,
        code: item.code,
        title: item.title,
        maxPoints: item.maxPoints,
        evidenceRequired: item.evidence,
        sortOrder: item.sortOrder
      }
    });
    ids.set(item.code, saved.id);
  }
  for (const item of RUBRIC.filter((row) => row.parent != null)) {
    await prisma.emulationRubricItem.upsert({
      where: { rubricId_code: { rubricId: rubric.id, code: item.code } },
      update: {
        title: item.title,
        guidance: item.guidance,
        maxPoints: item.maxPoints,
        evidenceRequired: item.evidence,
        sortOrder: item.sortOrder,
        parentId: ids.get(item.parent!) ?? null
      },
      create: {
        rubricId: rubric.id,
        parentId: ids.get(item.parent!),
        code: item.code,
        title: item.title,
        guidance: item.guidance,
        maxPoints: item.maxPoints,
        evidenceRequired: item.evidence,
        sortOrder: item.sortOrder
      }
    });
  }
}
