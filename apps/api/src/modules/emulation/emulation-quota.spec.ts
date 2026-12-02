import {
  classifyBoardTotal,
  evaluateQuotas,
  hasConsecutiveAwards,
  missingRequiredEvidence,
  nominationEligibility,
  percentCap,
  quorumMet,
  sameLevelConflict,
  scoreWithinMax
} from "./emulation-quota";

describe("emulation quotas", () => {
  it("làm tròn xuống tỉ lệ phần trăm", () => {
    expect(percentCap(518, 5)).toBe(25);
    expect(percentCap(518, 1)).toBe(5);
    expect(percentCap(10, 40)).toBe(4);
  });

  it("báo vượt chỉ tiêu đơn vị và hoàn thành xuất sắc", () => {
    const lines = evaluateQuotas({
      departmentMemberCount: 20,
      schoolMemberCount: 518,
      unitIndividualNominations: 2,
      schoolAwardNominations: 10,
      totDepartmentCount: 10,
      htxsNominations: 5,
      womenGvnNominations: 20,
      womenGvnApproved: 2,
      certificateNominations: 3,
      certificateCollectiveNominations: 1
    });
    expect(lines.find((line) => line.code === "UNIT_INDIVIDUAL")?.exceeded).toBe(true);
    expect(lines.find((line) => line.code === "HTXS")?.exceeded).toBe(true);
    expect(lines.find((line) => line.code === "SCHOOL")?.exceeded).toBe(false);
    expect(lines.find((line) => line.code === "WOMEN")?.cap).toBe(1);
    expect(lines.find((line) => line.code === "CERTIFICATE_COLLECTIVE")?.cap).toBe(1);
  });

  it("đủ 2/3 đoàn viên có mặt", () => {
    expect(quorumMet(20, 30)).toBe(true);
    expect(quorumMet(19, 30)).toBe(false);
    expect(quorumMet(1, 0)).toBe(false);
  });

  it("xếp loại theo tổng điểm ban chấm", () => {
    expect(classifyBoardTotal(80)).toBe("TOT");
    expect(classifyBoardTotal(79.9)).toBe("HOAN_THANH");
    expect(classifyBoardTotal(50)).toBe("HOAN_THANH");
    expect(classifyBoardTotal(49.9)).toBe("KHONG");
  });

  it("không cho điểm vượt trần tiêu chí", () => {
    expect(scoreWithinMax(10, 10)).toBe(true);
    expect(scoreWithinMax(10.1, 10)).toBe(false);
  });

  it("đủ hai năm liên tiếp tính cả năm đề nghị", () => {
    expect(hasConsecutiveAwards([2025, 2026], 2026, 2)).toBe(true);
    expect(hasConsecutiveAwards([2025], 2026, 2)).toBe(false);
  });

  it("không khen toàn diện và chuyên đề cùng cấp", () => {
    expect(
      sameLevelConflict(
        [{ level: "CDGD", track: "COMPREHENSIVE", code: "BANG_KHEN_CDGD_CN" }],
        { level: "CDGD", track: "THEMATIC", code: "BANG_KHEN_CDGD_CHUYEN_DE" }
      )
    ).toBe(true);
    expect(
      sameLevelConflict(
        [{ level: "SCHOOL", track: "COMPREHENSIVE", code: "GIAY_KHEN_CA_NHAN" }],
        { level: "CDGD", track: "COMPREHENSIVE", code: "BANG_KHEN_CDGD_CN" }
      )
    ).toBe(false);
  });

  it("đếm dòng lá còn thiếu minh chứng", () => {
    expect(
      missingRequiredEvidence([
        { evidenceRequired: "BOTH", imageCount: 1, pdfCount: 0, isLeaf: true },
        { evidenceRequired: "NONE", imageCount: 0, pdfCount: 0, isLeaf: false }
      ])
    ).toBe(1);
  });

  it("bắt giấy khen tập thể phải có hai năm hoàn thành xuất sắc", () => {
    const reasons = nominationEligibility({
      rules: { consecutiveYears: 2, requiredAwardCodes: ["CDBP_HTXS"] },
      year: 2026,
      priorYearsByCode: {},
      sameYearAwardCodes: [],
      innovationCount: 0,
      seniorityYears: null,
      disciplineFree: true,
      blocked: false,
      levelConflict: false
    });
    expect(reasons[0]).toContain("năm liên tiếp");
  });
});
