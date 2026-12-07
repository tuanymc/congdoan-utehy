import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PrismaClient } from "@prisma/client";
import { matchActivityDepartment, scoreActivityRow, type ActivityRow } from "../apps/api/src/modules/emulation/emulation-activity-scores";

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
  { code: "1", title: "Đại diện, chăm lo và bảo vệ quyền, lợi ích hợp pháp, chính đáng cho đoàn viên, người lao động", maxPoints: 22, parent: null, evidence: "NONE", guidance: null, sortOrder: 10 },
  { code: "1.1", title: "Phối hợp tổ chức Hội nghị viên chức, người lao động và tham gia các cuộc họp bình xét tại đơn vị", maxPoints: 3, parent: "1", evidence: "PDF", guidance: "3 điểm khi có hội nghị viên chức đầu năm và tham gia đủ các cuộc họp bình xét thi đua, nâng lương, đánh giá chất lượng lao động. Minh chứng: biên bản hội nghị và biên bản họp xét.", sortOrder: 11 },
  { code: "1.2", title: "Tham gia góp ý xây dựng chính sách, quy chế nội bộ", maxPoints: 5, parent: "1", evidence: "PDF", guidance: "3 điểm khi lấy ý kiến đoàn viên vào dự thảo văn bản, quy chế của Nhà trường. 2 điểm phần công đoàn: 1 điểm khi có ý kiến, kiến nghị; 1 điểm khi góp ý dự thảo quy chế tài chính nhiệm kỳ 2025-2030. Minh chứng: văn bản tổng hợp ý kiến.", sortOrder: 12 },
  { code: "1.3", title: "Nắm bắt tâm tư, nguyện vọng và phản ánh kiến nghị, giữ vững đoàn kết nội bộ", maxPoints: 2, parent: "1", evidence: "PDF", guidance: "2 điểm khi tiếp nhận, phản ánh kịp thời kiến nghị chính đáng và không có đơn thư khiếu nại vượt cấp, mất đoàn kết. Minh chứng: báo cáo tình hình tư tưởng.", sortOrder: 13 },
  { code: "1.4", title: "Chăm lo đời sống vật chất, tinh thần và sức khỏe viên chức, người lao động", maxPoints: 3, parent: "1", evidence: "PDF", guidance: "3 điểm khi thăm hỏi đủ các trường hợp ốm đau, hiếu hỷ, khó khăn và phối hợp quà Tết, khám sức khỏe định kỳ. Minh chứng: sổ thăm hỏi, danh sách nhận quà và khám sức khỏe.", sortOrder: 14 },
  { code: "1.5", title: "Tổ chức hoạt động tập thể và chăm lo hậu phương viên chức, người lao động", maxPoints: 4, parent: "1", evidence: "PDF", guidance: "2 điểm khi phối hợp hoạt động giao lưu tại đơn vị. 2 điểm khi vận động con viên chức, người lao động tham gia hoạt động hè. Minh chứng: danh sách tham gia và danh sách khen thưởng.", sortOrder: 15 },
  { code: "1.6", title: "Động viên viên chức, người lao động học tập nâng cao trình độ", maxPoints: 2, parent: "1", evidence: "PDF", guidance: "2 điểm khi tạo điều kiện học chuyên môn, lý luận chính trị, ngoại ngữ và kỹ năng số. Minh chứng: thống kê người tham gia học tập, bồi dưỡng trong năm.", sortOrder: 16 },
  { code: "1.7", title: "Thực hiện công tác nữ công và bình xét Giỏi việc nước, đảm việc nhà", maxPoints: 3, parent: "1", evidence: "NONE", guidance: "3 điểm khi bảo đảm chế độ đối với lao động nữ, tổ chức hoạt động 8/3, 20/10 và bình xét danh hiệu Giỏi việc nước, đảm việc nhà.", sortOrder: 17 },
  { code: "2", title: "Tuyên truyền, vận động, giáo dục và tổ chức các phong trào thi đua", maxPoints: 32, parent: null, evidence: "NONE", guidance: null, sortOrder: 20 },
  { code: "2.1", title: "Tuyên truyền, vận động chấp hành đường lối, chính sách, pháp luật và nội quy", maxPoints: 2, parent: "2", evidence: "PDF", guidance: "2 điểm khi 100% viên chức, người lao động chấp hành và không có trường hợp vi phạm pháp luật, đạo đức nhà giáo. Minh chứng: kết quả xếp loại cuối năm.", sortOrder: 21 },
  { code: "2.2", title: "Hưởng ứng chuỗi sự kiện Tết và Hội chợ Xuân", maxPoints: 4, parent: "2", evidence: "PDF", guidance: "2 điểm khi tham gia hoạt động Hội chợ Xuân. 1 điểm khi tổ chức gian hàng. 1 điểm khi đề xuất danh sách Chợ Tết công đoàn và quà của công đoàn các cấp. Minh chứng: các cột Hội chợ Xuân trên bảng tổng hợp hoạt động.", sortOrder: 22 },
  { code: "2.3", title: "Tham gia tuyên truyền, thi tìm hiểu pháp luật, chính luận và video phòng chống thuốc lá", maxPoints: 6, parent: "2", evidence: "PDF", guidance: "Giáo dục pháp luật quý III và quý IV tính theo tỷ lệ đoàn viên tham gia: từ 80% được 3 điểm, từ 50% đến dưới 80% được 2 điểm, dưới 50% nhưng có người tham gia được 1 điểm, không có số liệu được 0 điểm. Cuộc thi chính luận lần thứ Sáu được 1,5 điểm. Cuộc thi video phòng, chống tác hại thuốc lá được 1,5 điểm.", sortOrder: 23 },
  { code: "2.4", title: "Hưởng ứng phong trào văn hóa, nghệ thuật và thể dục, thể thao", maxPoints: 10, parent: "2", evidence: "PDF", guidance: "2 điểm khi có tác phẩm dự thi tiếng hát viên chức, người lao động. 2 điểm khi có tiết mục liên hoan văn nghệ. Giải chạy, đi bộ và giải thể thao quý IV tính theo tỷ lệ trung bình đoàn viên tham gia: từ 70% được 6 điểm, từ 40% đến dưới 70% được 4 điểm, dưới 40% được 2 điểm, không tham gia được 0 điểm.", sortOrder: 24 },
  { code: "2.5", title: "Phối hợp phát động phong trào Dạy tốt - Học tốt, Lao động giỏi, Lao động sáng tạo và Sáng kiến số", maxPoints: 1, parent: "2", evidence: "PDF", guidance: "1 điểm khi có báo cáo tổng kết chuyên môn và dữ liệu bài giảng số trên hệ thống học tập.", sortOrder: 25 },
  { code: "2.6", title: "Thành tích giải thưởng tập thể tại các cuộc thi, hội thi, giải đấu cấp trường", maxPoints: 9, parent: "2", evidence: "PDF", guidance: "Mỗi giải nhất hoặc xuất sắc được 1,5 điểm, giải nhì được 1 điểm, giải ba được 0,75 điểm, giải khuyến khích hoặc giải chuyên đề được 0,5 điểm. Tổng không quá 9 điểm. Đối chiếu các cột giải trên bảng tổng hợp.", sortOrder: 26 },
  { code: "3", title: "Tham gia quản lý, thanh tra, kiểm tra, giám sát chính sách, pháp luật và hoạt động công đoàn", maxPoints: 14, parent: null, evidence: "NONE", guidance: null, sortOrder: 30 },
  { code: "3.1", title: "Triển khai Luật Thực hiện dân chủ ở cơ sở và Quy chế dân chủ của Nhà trường", maxPoints: 1, parent: "3", evidence: "PDF", guidance: "1 điểm khi phối hợp lãnh đạo đơn vị triển khai quy chế dân chủ tại khoa, phòng. Minh chứng: biên bản triển khai.", sortOrder: 31 },
  { code: "3.2", title: "Giám sát việc công khai thông tin tại đơn vị", maxPoints: 3, parent: "3", evidence: "PDF", guidance: "3 điểm khi công khai phân công nhiệm vụ, giờ giảng, kinh phí, tiêu chuẩn và kết quả bình xét thi đua. Minh chứng: bảng phân công và biên bản bình xét.", sortOrder: 32 },
  { code: "3.3", title: "Giám sát an toàn vệ sinh lao động, phòng cháy chữa cháy và phong trào Digital 5S", maxPoints: 6, parent: "3", evidence: "PDF", guidance: "1 điểm khi theo dõi an toàn vệ sinh lao động, phòng cháy chữa cháy. Mỗi giai đoạn Digital 5S được 2,5 điểm. Minh chứng: cột phong trào 5S và kết quả kiểm tra định kỳ.", sortOrder: 33 },
  { code: "3.4", title: "Đề xuất cải tiến quy trình, lề lối làm việc và giám sát chấp hành nội quy", maxPoints: 2, parent: "3", evidence: "PDF", guidance: "2 điểm khi có giải pháp cải tiến quy trình và đoàn viên chấp hành nội quy, quy chế. Minh chứng: văn bản sáng kiến, giải pháp.", sortOrder: 34 },
  { code: "3.5", title: "Tuyên truyền, giám sát chấp hành pháp luật an ninh mạng và bảo vệ dữ liệu", maxPoints: 2, parent: "3", evidence: "PDF", guidance: "2 điểm khi không có đoàn viên vi phạm quy định phát ngôn và an toàn thông tin trên không gian mạng.", sortOrder: 35 },
  { code: "4", title: "Phát triển đoàn viên, xây dựng tổ chức công đoàn vững mạnh và tham gia xây dựng Đảng", maxPoints: 27, parent: null, evidence: "NONE", guidance: null, sortOrder: 40 },
  { code: "4.1", title: "Phát triển và quản lý đoàn viên", maxPoints: 6, parent: "4", evidence: "PDF", guidance: "3 điểm khi hướng dẫn người lao động mới đủ điều kiện gia nhập công đoàn. 3 điểm khi cập nhật kịp thời danh sách và biến động đoàn viên. Minh chứng: cột công tác phát triển đoàn viên và danh sách biến động.", sortOrder: 41 },
  { code: "4.2", title: "Xây dựng và triển khai kế hoạch hoạt động năm của công đoàn bộ phận", maxPoints: 2, parent: "4", evidence: "PDF", guidance: "2 điểm khi kế hoạch năm sát nhiệm vụ chuyên môn và chương trình công tác của Công đoàn trường. Minh chứng: kế hoạch lưu trên Base.", sortOrder: 42 },
  { code: "4.3", title: "Ghi biên bản họp và lưu trữ hồ sơ minh chứng", maxPoints: 2, parent: "4", evidence: "PDF", guidance: "2 điểm khi sổ biên bản đầy đủ và hồ sơ điện tử phục vụ kiểm tra giữa năm, cuối năm được lưu trữ.", sortOrder: 43 },
  { code: "4.4", title: "Tự đánh giá cuối năm và tham gia tập huấn nghiệp vụ công đoàn", maxPoints: 3, parent: "4", evidence: "PDF", guidance: "2 điểm khi tự chấm điểm cuối năm khách quan, đúng tiến độ. 1 điểm khi tham gia đủ lớp tập huấn nghiệp vụ. Minh chứng: bảng tự chấm và danh sách điểm danh tập huấn.", sortOrder: 44 },
  { code: "4.5", title: "Chuyển đổi số trong điều hành và truyền thông", maxPoints: 6, parent: "4", evidence: "PDF", guidance: "3 điểm khi nhận, trả việc trên Base đúng hạn. 2 điểm khi có tin, bài đăng trên website hoặc fanpage và gửi về Công đoàn trường. 1 điểm khi phổ biến website, fanpage và kênh Chợ xanh công đoàn.", sortOrder: 45 },
  { code: "4.6", title: "Nộp hồ sơ kiểm tra định kỳ và nộp công đoàn phí đúng hạn", maxPoints: 4, parent: "4", evidence: "PDF", guidance: "2 điểm khi nộp đủ hồ sơ kiểm tra 6 tháng đầu năm và 6 tháng cuối năm. 2 điểm khi nộp công đoàn phí đầy đủ, đúng hạn. Nộp phí không đúng hạn thì không được 2 điểm phần phí.", sortOrder: 46 },
  { code: "4.7", title: "Tham gia xây dựng Đảng", maxPoints: 4, parent: "4", evidence: "PDF", guidance: "4 điểm khi theo dõi, bồi dưỡng và giới thiệu đoàn viên ưu tú cho chi bộ. Minh chứng: cột công tác phát triển Đảng, nghị quyết hoặc danh sách giới thiệu.", sortOrder: 47 },
  { code: "5", title: "Điểm thưởng đặc thù", maxPoints: 5, parent: null, evidence: "NONE", guidance: null, sortOrder: 50 },
  { code: "5.1", title: "Đóng góp cho thành tích cấp toàn quốc hoặc cấp ngành của Công đoàn trường", maxPoints: 3, parent: "5", evidence: "NONE", guidance: "Tối đa 3 điểm khi có tác phẩm hoặc người tham gia ở cấp toàn quốc, cấp ngành: tiếng hát giáo viên toàn quốc, bài chính luận xuất sắc, video hoặc hoạt động do Công đoàn trường triệu tập.", sortOrder: 51 },
  { code: "5.2", title: "Mô hình mới, sáng kiến số hoặc xây dựng tiêu chí đánh giá tại đơn vị", maxPoints: 2, parent: "5", evidence: "PDF", guidance: "Tối đa 2 điểm khi có mô hình Digital 5S, văn hóa an toàn lao động, hoặc phối hợp xây dựng tiêu chí đánh giá chất lượng lao động, thi đua, nâng lương, chuyển ngạch. Minh chứng: văn bản, sáng kiến.", sortOrder: 52 }
];

const OBSOLETE_RUBRIC_CODES = ["I", "I.1", "I.2", "I.3", "II", "II.1", "II.2", "II.3", "III", "III.1", "III.2", "III.3", "IV", "IV.1", "IV.2", "V", "V.1"];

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

  await removeObsoleteRubric(prisma, rubric.id);

  const ids = new Map<string, string>();
  for (const item of RUBRIC.filter((row) => row.parent == null)) {
    const saved = await prisma.emulationRubricItem.upsert({
      where: { rubricId_code: { rubricId: rubric.id, code: item.code } },
      update: { title: item.title, guidance: item.guidance, maxPoints: item.maxPoints, evidenceRequired: item.evidence, sortOrder: item.sortOrder },
      create: {
        rubricId: rubric.id,
        code: item.code,
        title: item.title,
        guidance: item.guidance,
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

  await seedActivitySelfScores(prisma, campaign.id, rubric.id);
}

async function removeObsoleteRubric(prisma: PrismaClient, rubricId: string): Promise<void> {
  const old = await prisma.emulationRubricItem.findMany({ where: { rubricId, code: { in: OBSOLETE_RUBRIC_CODES } } });
  if (!old.length) return;
  const ids = old.map((item) => item.id);
  await prisma.emulationReviewerAssignment.deleteMany({ where: { rubricItemId: { in: ids } } });
  await prisma.emulationAssessmentScore.deleteMany({ where: { rubricItemId: { in: ids } } });
  const leaves = old.filter((item) => item.parentId).map((item) => item.id);
  const groups = old.filter((item) => !item.parentId).map((item) => item.id);
  if (leaves.length) await prisma.emulationRubricItem.deleteMany({ where: { id: { in: leaves } } });
  if (groups.length) await prisma.emulationRubricItem.deleteMany({ where: { id: { in: groups } } });
}

async function seedActivitySelfScores(prisma: PrismaClient, campaignId: string, rubricId: string): Promise<void> {
  const rows = JSON.parse(readFileSync(join(process.cwd(), "prisma", "data", "tong-hop-hoat-dong-2026.json"), "utf8")) as ActivityRow[];
  const departments = await prisma.unionDepartment.findMany();
  const items = await prisma.emulationRubricItem.findMany({ where: { rubricId } });
  const itemByCode = new Map(items.map((item) => [item.code, item.id]));
  const unmatched: string[] = [];

  for (const row of rows) {
    const department = matchActivityDepartment(row.name, departments);
    if (!department) {
      unmatched.push(row.name);
      continue;
    }
    const assessment = await prisma.emulationDepartmentAssessment.upsert({
      where: { campaignId_departmentId: { campaignId, departmentId: department.id } },
      create: { campaignId, departmentId: department.id },
      update: {}
    });
    for (const score of scoreActivityRow(row)) {
      const rubricItemId = itemByCode.get(score.code);
      if (!rubricItemId) continue;
      await prisma.emulationAssessmentScore.upsert({
        where: { assessmentId_rubricItemId: { assessmentId: assessment.id, rubricItemId } },
        create: { assessmentId: assessment.id, rubricItemId, selfScore: score.points },
        update: { selfScore: score.points }
      });
    }
    const saved = await prisma.emulationAssessmentScore.findMany({ where: { assessmentId: assessment.id } });
    const selfTotal = saved.reduce((sum, score) => sum + (score.selfScore == null ? 0 : Number(score.selfScore)), 0);
    await prisma.emulationDepartmentAssessment.update({ where: { id: assessment.id }, data: { selfTotal } });
  }

  if (unmatched.length) {
    console.log(`Không khớp công đoàn bộ phận, chưa ghi điểm: ${unmatched.join("; ")}`);
  } else {
    console.log(`Đã ghi điểm tự chấm cho ${rows.length} công đoàn bộ phận theo bảng tổng hợp hoạt động năm 2026.`);
  }
}
