export interface ActivityRow {
  name: string;
  memberCount: number;
  cells: Record<string, string>;
}

export interface ActivityScore {
  code: string;
  points: number;
}

const PRIZE_PATTERNS: Array<[RegExp, number]> = [
  [/duoc yeu thich/g, 0.5],
  [/lanh dao dong hanh/g, 0.5],
  [/don vi nang dong/g, 0.5],
  [/chuyen de/g, 0.5],
  [/khuyen khich|\bkk\b/g, 0.5],
  [/xuat sac/g, 1.5],
  [/\bnhat\b/g, 1.5],
  [/\bnhi\b/g, 1],
  [/\bba\b/g, 0.75]
];

const PRIZE_COLUMNS = ["6", "11", "17", "27", "29", "32", "36", "40", "43"];

const DEPARTMENT_HINTS: Array<{ sheet: string; hints: string[]; exclude?: string[] }> = [
  { sheet: "TỔ CHỨC- HÀNH CHÍNH", hints: ["to chuc", "hanh chinh"] },
  { sheet: "ĐT, TS VÀ KT", hints: ["dao tao", "tuyen sinh"] },
  { sheet: "KH, DA VÀ TC", hints: ["ke hoach", "tai chinh"] },
  { sheet: "PHÁP CHẾ, CÔNG TÁC SINH VIÊN", hints: ["phap che"] },
  { sheet: "CƠ SỞ MỸ HÀO", hints: ["my hao"] },
  { sheet: "ĐIỆN- ĐIỆN TỬ", hints: ["dien tu"] },
  { sheet: "CƠ KHÍ", hints: ["co khi"], exclude: ["dong luc"] },
  { sheet: "CÔNG NGHỆ THÔNG TIN", hints: ["cong nghe thong tin"] },
  { sheet: "KINH TẾ", hints: ["kinh te"] },
  { sheet: "NGOẠI NGỮ", hints: ["ngoai ngu"] },
  { sheet: "KHOA HỌC CƠ BẢN", hints: ["khoa hoc co ban"] },
  { sheet: "CƠ KHÍ ĐỘNG LỰC", hints: ["co khi", "dong luc"] },
  { sheet: "CN MAY & THỜI TRANG", hints: ["thoi trang"] },
  { sheet: "LÝ LUẬN CHÍNH TRỊ", hints: ["ly luan", "chinh tri"] },
  { sheet: "CN HOÁ HỌC & MÔI TRƯỜNG", hints: ["moi truong"] },
  { sheet: "SƯ PHẠM KỸ THUẬT", hints: ["su pham"] }
];

export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function prizePoints(text: string): number {
  let rest = foldText(text);
  let total = 0;
  for (const [pattern, points] of PRIZE_PATTERNS) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    const global = new RegExp(pattern.source, flags);
    const found = rest.match(global);
    if (!found) continue;
    total += found.length * points;
    rest = rest.replace(global, " ");
  }
  return round2(total);
}

export function scoreActivityRow(row: ActivityRow): ActivityScore[] {
  const cell = (column: string) => (row.cells[column] ?? "").trim();
  const marked = (column: string) => cell(column).toLowerCase() === "x";
  const count = (column: string) => {
    const value = Number(cell(column).replace(",", "."));
    return Number.isFinite(value) ? value : null;
  };
  const hasCount = (column: string) => (count(column) ?? 0) > 0;
  const members = row.memberCount > 0 ? row.memberCount : 0;

  const opinion = hasText(cell("7")) || hasText(cell("8")) ? 1 : 0;
  const financeRule = hasText(cell("23")) || hasText(cell("24")) ? 1 : 0;
  const summer = marked("19") ? 2 : 0;
  const fair = (marked("4") ? 2 : 0) + (marked("5") ? 1 : 0);

  const quarterRates = ["31", "35"]
    .filter((column) => hasCount(column) && members > 0)
    .map((column) => Math.min(1, (count(column) ?? 0) / members));
  const legalRate = quarterRates.length ? quarterRates.reduce((sum, rate) => sum + rate, 0) / quarterRates.length : null;
  const legalPoints = legalRate == null ? 0 : legalRate >= 0.8 ? 3 : legalRate >= 0.5 ? 2 : 1;
  const essay = hasText(cell("21")) || hasCount("22") ? 1.5 : 0;
  const tobacco = marked("28") ? 1.5 : 0;

  const singing = marked("15") || hasCount("16") ? 2 : 0;
  const performance = marked("37") || hasCount("38") ? 2 : 0;
  const sportRates: number[] = [];
  if (marked("9") && members > 0) sportRates.push(Math.min(1, (count("10") ?? 0) / members));
  if (marked("41") && members > 0) sportRates.push(Math.min(1, (count("42") ?? 0) / members));
  const sportRate = sportRates.length ? sportRates.reduce((sum, rate) => sum + rate, 0) / sportRates.length : null;
  const sportPoints = sportRate == null ? 0 : sportRate >= 0.7 ? 6 : sportRate >= 0.4 ? 4 : 2;

  const awards = Math.min(9, PRIZE_COLUMNS.reduce((sum, column) => sum + prizePoints(cell(column)), 0));
  const fiveS = (marked("25") ? 2.5 : 0) + (marked("26") ? 2.5 : 0);
  const membersDeveloped = hasCount("44") ? 3 : 0;
  const training = marked("12") ? 1 : 0;
  const website = hasText(cell("46")) ? 2 : 0;
  const reports = marked("14") && marked("33") ? 2 : 0;
  const party = hasCount("45") ? 4 : 0;
  const national = hasText(cell("18")) ? 1.5 : 0;
  const rules = hasText(cell("48")) || hasText(cell("49")) ? 1 : 0;

  return [
    ["1.2", opinion + financeRule],
    ["1.5", summer],
    ["2.2", fair],
    ["2.3", legalPoints + essay + tobacco],
    ["2.4", singing + performance + sportPoints],
    ["2.6", awards],
    ["3.3", fiveS],
    ["4.1", membersDeveloped],
    ["4.4", training],
    ["4.5", website],
    ["4.6", reports],
    ["4.7", party],
    ["5.1", Math.min(3, national)],
    ["5.2", rules]
  ].map(([code, points]) => ({ code: String(code), points: round2(Number(points)) }));
}

export function matchActivityDepartment<T extends { name: string }>(sheetName: string, departments: T[]): T | null {
  const rule = DEPARTMENT_HINTS.find((item) => foldText(item.sheet) === foldText(sheetName));
  if (!rule) return null;
  const matches = departments.filter((department) => {
    const name = foldText(department.name);
    if (rule.exclude?.some((token) => name.includes(token))) return false;
    return rule.hints.every((hint) => name.includes(hint));
  });
  return matches.length === 1 ? matches[0] : null;
}

function hasText(value: string): boolean {
  return value.trim() !== "";
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
