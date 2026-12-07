import { readFileSync } from "fs";
import { join } from "path";
import { matchActivityDepartment, prizePoints, scoreActivityRow, type ActivityRow } from "./emulation-activity-scores";

const rows = JSON.parse(readFileSync(join(__dirname, "../../../../../prisma/data/tong-hop-hoat-dong-2026.json"), "utf8")) as ActivityRow[];

function pointsOf(name: string): Map<string, number> {
  const row = rows.find((item) => item.name === name);
  if (!row) throw new Error(name);
  return new Map(scoreActivityRow(row).map((score) => [score.code, score.points]));
}

function totalOf(name: string): number {
  return [...pointsOf(name).values()].reduce((sum, points) => sum + points, 0);
}

describe("điểm tự chấm từ bảng tổng hợp 2026", () => {
  it("cộng từng mức giải và không tính nhầm từ trong câu", () => {
    expect(prizePoints("- Giải nhất - Giải Ba - MV được yêu thích trên fanpage")).toBe(2.75);
    expect(prizePoints("KH, TC: Giải Ba Đơn vị năng động Lãnh đạo đồng hành")).toBe(1.75);
    expect(prizePoints("Giải KK")).toBe(0.5);
  });

  it("chặn tổng giải ở 9 điểm", () => {
    const row: ActivityRow = { name: "Thử", memberCount: 10, cells: { "6": "Giải nhất", "11": "Giải nhất", "17": "Giải nhất", "27": "Giải nhất", "29": "Giải nhất", "32": "Giải nhất", "36": "Giải nhất" } };
    expect(scoreActivityRow(row).find((score) => score.code === "2.6")?.points).toBe(9);
  });

  it("tính Công nghệ thông tin theo tỷ lệ thấp", () => {
    const scores = pointsOf("CÔNG NGHỆ THÔNG TIN");
    expect(scores.get("2.2")).toBe(2);
    expect(scores.get("2.3")).toBe(4);
    expect(scores.get("2.4")).toBe(4);
    expect(scores.get("3.3")).toBe(2.5);
    expect(totalOf("CÔNG NGHỆ THÔNG TIN")).toBe(20.5);
  });

  it("tính đơn vị nhiều giải và đơn vị có thành tích toàn quốc", () => {
    expect(pointsOf("KH, DA VÀ TC").get("2.6")).toBe(4.75);
    expect(totalOf("KH, DA VÀ TC")).toBe(33.75);
    expect(pointsOf("ĐIỆN- ĐIỆN TỬ").get("5.1")).toBe(1.5);
    expect(pointsOf("ĐIỆN- ĐIỆN TỬ").get("2.6")).toBe(3);
    expect(totalOf("ĐIỆN- ĐIỆN TỬ")).toBe(33);
  });

  it("không khớp nhầm Cơ khí với Cơ khí động lực", () => {
    const departments = [{ name: "CĐBP Khoa Cơ khí" }, { name: "CĐBP Khoa Cơ khí động lực" }, { name: "Phòng Đào tạo, Tuyển sinh và Khảo thí" }];
    expect(matchActivityDepartment("CƠ KHÍ", departments)?.name).toBe("CĐBP Khoa Cơ khí");
    expect(matchActivityDepartment("CƠ KHÍ ĐỘNG LỰC", departments)?.name).toBe("CĐBP Khoa Cơ khí động lực");
    expect(matchActivityDepartment("ĐT, TS VÀ KT", departments)?.name).toBe("Phòng Đào tạo, Tuyển sinh và Khảo thí");
  });
});
