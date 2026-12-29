import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import type {
  EmulationAssessmentDto,
  EmulationCampaignDetailDto,
  EmulationCampaignStatus,
  EmulationEvidenceRequired,
  EmulationRubricItemDto
} from "@congdoan/types";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { pushToast } from "../../components/common/toast-store";
import { ApiError, apiFetch, apiFetchBlob, apiFetchUpload } from "../../lib/api-client";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Nháp",
  OPEN: "Đang mở",
  CLOSED: "Đã đóng",
  FINALIZED: "Đã chốt",
  SUBMITTED: "Đã nộp",
  RETURNED: "Bị trả",
  SCORED: "Đã chấm",
  ACCEPTED: "Đã khóa",
  ELIGIBLE: "Đủ điều kiện",
  INELIGIBLE: "Chưa đủ điều kiện",
  COUNCIL_PROPOSED: "Hội đồng đề nghị",
  APPROVED: "Đã quyết định",
  REJECTED: "Không tặng",
  SUBMITTED_UPPER: "Đã trình cấp trên",
  UPPER_AWARDED: "Cấp trên đã tặng",
  REVOKED: "Đã thu hồi"
};

const CLASS_LABEL: Record<string, string> = {
  TOT: "Hoàn thành tốt nhiệm vụ",
  HOAN_THANH: "Hoàn thành nhiệm vụ",
  KHONG: "Không hoàn thành nhiệm vụ"
};

type Tab = "score" | "rubric" | "nominate" | "council" | "decision" | "upper" | "history";
type ReportForm = "bang-cham" | "bien-ban" | "danh-sach" | "bao-cao";

const REPORT_FORMS: { id: ReportForm; label: string }[] = [
  { id: "bang-cham", label: "Bảng chấm điểm" },
  { id: "bien-ban", label: "Biên bản hội nghị tổng kết" },
  { id: "danh-sach", label: "Danh sách đề nghị khen thưởng" },
  { id: "bao-cao", label: "Báo cáo thành tích" }
];

export function EmulationCampaignPage() {
  const { id = "" } = useParams();
  const [detail, setDetail] = useState<EmulationCampaignDetailDto | null>(null);
  const [assessment, setAssessment] = useState<EmulationAssessmentDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("score");
  const [departmentId, setDepartmentId] = useState("");
  const [groupId, setGroupId] = useState("MISSING");
  const [drafts, setDrafts] = useState<Record<string, { boardScore: string; boardNote: string }>>({});
  const [reportForm, setReportForm] = useState<ReportForm>("bang-cham");
  const [exporting, setExporting] = useState<"report" | "dossier" | "zip" | null>(null);

  const load = useCallback(async () => {
    const data = await apiFetch<EmulationCampaignDetailDto>(`/admin/emulation/campaigns/${id}`);
    setDetail(data);
    setDepartmentId((current) => current || data.assessments[0]?.departmentId || "");
  }, [id]);

  useEffect(() => {
    load().catch((err) => setError(err instanceof ApiError ? err.message : "Không tải được đợt thi đua."));
  }, [load]);

  useEffect(() => {
    const selected = detail?.assessments.find((row) => row.departmentId === departmentId);
    if (!selected?.id) {
      setAssessment(null);
      return;
    }
    apiFetch<EmulationAssessmentDto>(`/admin/emulation/assessments/${selected.id}`)
      .then((row) => {
        setAssessment(row);
        const next: Record<string, { boardScore: string; boardNote: string }> = {};
        for (const score of row.scores) {
          next[score.rubricItemId] = {
            boardScore: score.boardScore == null ? (score.selfScore == null ? "" : String(score.selfScore)) : String(score.boardScore),
            boardNote: score.boardNote ?? ""
          };
        }
        setDrafts(next);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Không tải được phiếu chấm."));
  }, [detail, departmentId]);

  const groups = useMemo(() => detail?.rubric.filter((item) => item.parentId == null) ?? [], [detail]);
  const leaves = useMemo(() => {
    if (!detail) return [];
    const parentIds = new Set(detail.rubric.map((item) => item.parentId).filter(Boolean));
    return detail.rubric.filter((item) => !parentIds.has(item.id));
  }, [detail]);
  const visibleLeaves = leaves.filter((item) => {
    if (groupId === "MISSING") {
      const score = assessment?.scores.find((row) => row.rubricItemId === item.id);
      const images = score?.evidence.filter((file) => file.kind === "IMAGE").length ?? 0;
      const pdfs = score?.evidence.filter((file) => file.kind === "PDF").length ?? 0;
      if (item.evidenceRequired === "NONE") return false;
      if ((item.evidenceRequired === "IMAGE" || item.evidenceRequired === "BOTH") && images < 1) return true;
      if ((item.evidenceRequired === "PDF" || item.evidenceRequired === "BOTH") && pdfs < 1) return true;
      return false;
    }
    return item.parentId === groupId;
  });

  async function run(action: () => Promise<unknown>, success = "Đã lưu.") {
    setError(null);
    try {
      await action();
      await load();
      pushToast({ variant: "success", message: success });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Thao tác không thành công.";
      setError(message);
      pushToast({ variant: "error", message });
    }
  }

  /** PDF mở thẳng trong tab mới để xem; Word, Excel và ZIP vẫn tải về máy. Tab phải mở ngay lúc bấm, trước khi chờ máy chủ, nếu không trình duyệt sẽ chặn. */
  async function download(kind: "report" | "dossier" | "zip", path: string, success: string, view = false) {
    const viewer = view ? window.open("", "_blank") : null;
    if (viewer) {
      viewer.opener = null;
      viewer.document.write("<p style='font-family:sans-serif;padding:16px'>Đang tạo PDF, vui lòng chờ...</p>");
    }
    setExporting(kind);
    try {
      const { blob, fileName } = await apiFetchBlob(path);
      const url = URL.createObjectURL(view ? new Blob([blob], { type: "application/pdf" }) : blob);
      if (view && viewer) {
        viewer.location.href = url;
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      pushToast({ variant: "success", message: success });
    } catch (err) {
      viewer?.close();
      pushToast({ variant: "error", message: err instanceof Error ? err.message : "Không xuất được tệp." });
    } finally {
      setExporting(null);
    }
  }

  function downloadReport(format: "docx" | "xlsx" | "pdf") {
    if (!assessment) {
      pushToast({ variant: "error", message: "Đơn vị chưa mở phiếu chấm." });
      return;
    }
    void download("report", `/admin/emulation/assessments/${assessment.id}/exports/${reportForm}/${format}`, format === "pdf" ? "Đã mở báo cáo PDF." : "Đã xuất báo cáo.", format === "pdf");
  }

  function downloadDossier() {
    if (!assessment) {
      pushToast({ variant: "error", message: "Đơn vị chưa mở phiếu chấm." });
      return;
    }
    void download("dossier", `/admin/emulation/assessments/${assessment.id}/dossier-pdf`, "Đã mở hồ sơ thi đua.", true);
  }

  function downloadAllDossiers() {
    void download("zip", `/admin/emulation/campaigns/${id}/dossiers-zip`, "Đã xuất tất cả hồ sơ thi đua.");
  }

  // Tổng điểm tính ngay từ các ô đang nhập, kể cả tiêu chí chưa bấm Lưu, để thấy tổng trong lúc chấm.
  const totals = useMemo(() => {
    let self = 0;
    let board = 0;
    let max = 0;
    let scored = 0;
    let unsaved = 0;
    for (const item of leaves) {
      const score = assessment?.scores.find((row) => row.rubricItemId === item.id);
      self += score?.selfScore ?? 0;
      max += item.maxPoints;
      const typed = drafts[item.id]?.boardScore;
      const value = typed === undefined ? (score?.boardScore ?? null) : parseScore(typed);
      if (value != null) {
        board += value;
        scored += 1;
      }
      // Ô chưa chấm được điền sẵn điểm CĐBP nhưng chỉ được lưu khi bấm Lưu, nên vẫn tính là chưa lưu.
      if (value !== (score?.boardScore ?? null)) unsaved += 1;
    }
    return { self: round2(self), board: round2(board), max: round2(max), scored, unsaved, count: leaves.length };
  }, [leaves, assessment, drafts]);
  const groupTotals = useMemo(() => {
    if (groupId === "MISSING" || visibleLeaves.length === 0) return null;
    const group = groups.find((item) => item.id === groupId);
    let self = 0;
    let board = 0;
    let scored = 0;
    for (const item of visibleLeaves) {
      const score = assessment?.scores.find((row) => row.rubricItemId === item.id);
      self += score?.selfScore ?? 0;
      const typed = drafts[item.id]?.boardScore;
      const value = typed === undefined ? (score?.boardScore ?? null) : parseScore(typed);
      if (value != null) {
        board += value;
        scored += 1;
      }
    }
    return { label: group ? `Nhóm ${group.code}` : "Nhóm", self: round2(self), board: round2(board), max: group?.maxPoints ?? 0, scored, count: visibleLeaves.length };
  }, [groupId, groups, visibleLeaves, assessment, drafts]);

  if (!detail) return <p className="text-muted-foreground">{error ?? "Đang tải..."}</p>;

  const selectClass = "rounded-md border bg-background px-2 py-1.5 text-sm";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{detail.campaign.year} — {detail.campaign.name}</h1>
          <p className="text-xs text-muted-foreground">Hạn nộp công đoàn bộ phận: {formatWhen(detail.campaign.departmentDeadline)}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          Trạng thái đợt
          <select
            className={selectClass}
            value={detail.campaign.status}
            onChange={(event) =>
              void run(() =>
                apiFetch(`/admin/emulation/campaigns/${id}`, {
                  method: "PATCH",
                  body: { status: event.target.value as EmulationCampaignStatus }
                })
              )
            }
          >
            {Object.entries(STATUS_LABEL).filter(([key]) => ["DRAFT", "OPEN", "CLOSED", "FINALIZED"].includes(key)).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      {error ? <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      <div className="flex gap-2 overflow-x-auto">
        {detail.quota.lines.map((line) => (
          <div key={line.code} title={line.label} className={`shrink-0 rounded-md border px-2 py-1 text-xs ${line.exceeded ? "border-destructive text-destructive" : ""}`}>
            <span className="text-muted-foreground">{line.label}</span>
            <span className="ml-2 font-semibold">{line.used}/{line.cap ?? "—"}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <nav className="flex gap-1 overflow-x-auto rounded-lg border bg-muted/40 p-1" aria-label="Chức năng đợt thi đua">
          {(["score", "rubric", "nominate", "council", "decision", "upper", "history"] as Tab[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium ${
                tab === item ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {TAB_LABEL[item]}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          {tab === "score" && (
            <section className="flex flex-col gap-3">
              <div className="grid gap-3 rounded-lg border p-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Phiếu đơn vị</p>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted-foreground">
                      Công đoàn bộ phận
                      <select className={selectClass} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                        {detail.assessments.map((row) => (
                          <option key={row.departmentId} value={row.departmentId}>
                            {row.departmentName} — {row.status ? assessmentStatusLabel(row.status) : "Chưa mở phiếu"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted-foreground">
                      Nhóm tiêu chí
                      <select className={selectClass} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                        <option value="MISSING">Tổng hợp minh chứng còn thiếu</option>
                        {groups.map((group) => (
                          <option key={group.id} value={group.id}>{group.code}. {group.title} (tối đa {group.maxPoints})</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {assessment ? (
                    <>
                      <p className="text-sm">
                        Trạng thái hồ sơ: <span className="font-medium">{assessmentStatusLabel(assessment.status)}</span>
                        {assessment.reopenedUntil && new Date(assessment.reopenedUntil) > new Date()
                          ? `. Được nộp đến ${formatWhen(assessment.reopenedUntil)}`
                          : ""}
                      </p>
                      {assessment.returnedReason ? <p className="text-sm">Trả hồ sơ: {assessment.returnedReason}</p> : null}
                      {assessment.status === "ACCEPTED" ? (
                        <p className="text-sm text-muted-foreground">Hồ sơ đã khóa, điểm ban chấm không sửa được. Bấm Mở khóa nếu cần sửa điểm.</p>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Đơn vị chưa mở phiếu chấm.</p>
                  )}
                  {assessment ? (
                    <div className="flex flex-wrap gap-2">
                      {["SUBMITTED", "SCORED"].includes(assessment.status) ? (
                        <Button size="sm" variant="outline" onClick={() => {
                          const reason = window.prompt("Lý do trả hồ sơ");
                          if (reason) void run(() => apiFetch(`/admin/emulation/assessments/${assessment.id}/return`, { method: "POST", body: { reason } }), "Đã trả hồ sơ.");
                        }}>Trả hồ sơ</Button>
                      ) : null}
                      {assessment.status === "SCORED" ? (
                        <Button size="sm" onClick={() => {
                          if (window.confirm("Khóa hồ sơ? Sau khi khóa, điểm ban chấm không sửa được cho đến khi mở khóa.")) {
                            void run(() => apiFetch(`/admin/emulation/assessments/${assessment.id}/accept`, { method: "POST" }), "Đã khóa hồ sơ.");
                          }
                        }}>Khóa hồ sơ</Button>
                      ) : null}
                      {assessment.status === "ACCEPTED" ? (
                        <Button size="sm" onClick={() => {
                          if (window.confirm("Mở khóa hồ sơ để ban chấm sửa lại điểm? Điểm đã chấm được giữ nguyên.")) {
                            void run(() => apiFetch(`/admin/emulation/assessments/${assessment.id}/unlock`, { method: "POST" }), "Đã mở khóa hồ sơ.");
                          }
                        }}>Mở khóa</Button>
                      ) : null}
                      <Button size="sm" variant="outline" onClick={() => {
                        const until = promptExtension();
                        if (!until) return;
                        if (!window.confirm(`Gia hạn đến ${until.label} cho công đoàn đang chọn? Đơn vị sửa và nộp lại được. Điểm ban chấm được giữ nguyên.`)) return;
                        void run(() => apiFetch(`/admin/emulation/assessments/${assessment.id}/reopen`, { method: "POST", body: { reopenedUntil: until.iso } }), "Đã gia hạn cho công đoàn đang chọn.");
                      }}>Gia hạn đơn vị này</Button>
                      <Button size="sm" variant="outline" onClick={() => {
                        const until = promptExtension();
                        if (!until) return;
                        if (!window.confirm(`Gia hạn đến ${until.label} cho tất cả công đoàn bộ phận? Các đơn vị sửa và nộp lại được. Điểm ban chấm được giữ nguyên.`)) return;
                        void run(() => apiFetch(`/admin/emulation/campaigns/${id}/reopen`, { method: "POST", body: { reopenedUntil: until.iso } }), "Đã gia hạn cho tất cả công đoàn bộ phận.");
                      }}>Gia hạn tất cả</Button>
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-col gap-2 border-t pt-3 lg:border-l lg:border-t-0 lg:pl-3 lg:pt-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Xuất biểu mẫu</p>
                  <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                    Biểu mẫu
                    <select className={selectClass} value={reportForm} onChange={(event) => setReportForm(event.target.value as ReportForm)}>
                      {REPORT_FORMS.map((form) => (
                        <option key={form.id} value={form.id}>{form.label}</option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={exporting !== null || !assessment} onClick={() => downloadReport("docx")}>Word</Button>
                    <Button size="sm" variant="outline" disabled={exporting !== null || !assessment} onClick={() => downloadReport("xlsx")}>Excel</Button>
                    <Button size="sm" variant="outline" disabled={exporting !== null || !assessment} onClick={() => downloadReport("pdf")}>PDF</Button>
                  </div>
                  <div className="flex flex-col gap-2 border-t pt-2">
                    <p className="text-xs text-muted-foreground">
                      Hồ sơ đầy đủ gồm bìa, mục lục, 4 biểu mẫu, hồ sơ ký số và minh chứng theo tiêu chí trong một tệp PDF.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={exporting !== null || !assessment} onClick={downloadDossier}>
                        {exporting === "dossier" ? "Đang tạo..." : "Hồ sơ đầy đủ (PDF)"}
                      </Button>
                      <Button size="sm" variant="outline" disabled={exporting !== null || detail.assessments.every((row) => !row.id)} onClick={downloadAllDossiers}>
                        {exporting === "zip" ? "Đang tạo..." : "Xuất tất cả hồ sơ (ZIP)"}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
              {assessment ? (
                <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border bg-background/95 px-3 py-2 shadow-sm backdrop-blur">
                  <div>
                    <p className="text-xs text-muted-foreground">Ban chấm</p>
                    <p className="text-2xl font-semibold leading-tight">
                      {totals.board}<span className="text-base font-normal text-muted-foreground"> / {totals.max}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">CĐBP tự chấm</p>
                    <p className="text-lg font-medium leading-tight">{totals.self}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Đã chấm</p>
                    <p className="text-lg font-medium leading-tight">
                      {totals.scored}/{totals.count} tiêu chí
                      {totals.scored < totals.count ? <span className="text-sm font-normal text-amber-600"> (còn {totals.count - totals.scored})</span> : null}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Xếp loại {totals.scored < totals.count ? "tạm tính" : ""}</p>
                    <p className="text-lg font-medium leading-tight">{CLASS_LABEL[classifyTotal(totals.board)]}</p>
                  </div>
                  {groupTotals ? (
                    <div className="border-l pl-4">
                      <p className="text-xs text-muted-foreground">{groupTotals.label} (ban chấm / CĐBP)</p>
                      <p className="text-lg font-medium leading-tight">
                        {groupTotals.board} / {groupTotals.self}
                        <span className="text-sm font-normal text-muted-foreground"> trên {groupTotals.max}, đã chấm {groupTotals.scored}/{groupTotals.count}</span>
                      </p>
                    </div>
                  ) : null}
                  {totals.unsaved > 0 && canScore(assessment.status) ? (
                    <p className="ml-auto rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
                      {totals.unsaved} tiêu chí chưa lưu điểm, bấm Lưu ở từng dòng
                    </p>
                  ) : null}
                </div>
              ) : null}
              <ScoreTable
                leaves={visibleLeaves}
                assessment={assessment}
                drafts={drafts}
                onChange={(itemId, patch) =>
                  setDrafts((current) => {
                    const prev = current[itemId] ?? { boardScore: "", boardNote: "" };
                    return {
                      ...current,
                      [itemId]: {
                        boardScore: patch.boardScore ?? prev.boardScore,
                        boardNote: patch.boardNote ?? prev.boardNote
                      }
                    };
                  })
                }
                onSave={
                  assessment && canScore(assessment.status)
                    ? (itemId) =>
                        run(async () => {
                        const draft = drafts[itemId] ?? { boardScore: "", boardNote: "" };
                        await apiFetch(`/admin/emulation/assessments/${assessment.id}/scores/${itemId}`, {
                          method: "PATCH",
                          body: {
                            boardScore: draft.boardScore === "" ? null : Number(draft.boardScore),
                            boardNote: draft.boardNote
                          }
                        });
                      }, draftSavedMessage(drafts[itemId]?.boardScore))
                    : undefined
                }
              />
            </section>
          )}

          {tab === "rubric" && <RubricPanel detail={detail} onRun={run} />}
          {tab === "nominate" && <NominationPanel detail={detail} onRun={run} />}
          {tab === "council" && <CouncilPanel detail={detail} onRun={run} />}
          {tab === "decision" && <DecisionPanel detail={detail} onRun={run} />}
          {tab === "upper" && <UpperPanel detail={detail} onRun={run} />}
          {tab === "history" && <HistoryPanel detail={detail} onRun={run} />}
        </div>
      </div>
    </div>
  );
}

const TAB_LABEL: Record<Tab, string> = {
  score: "Bảng chấm",
  rubric: "Thang điểm",
  nominate: "Đề xuất",
  council: "Hội đồng",
  decision: "Quyết định",
  upper: "Trình cấp trên",
  history: "Thành tích và chặn"
};

function canScore(status: string): boolean {
  return ["SUBMITTED", "RETURNED", "SCORED"].includes(status);
}

function assessmentStatusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

function promptExtension(): { iso: string; label: string } | null {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const suggestion = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} 23:59`;
  const typed = window.prompt("Gia hạn nộp đến (YYYY-MM-DD HH:mm, giờ Việt Nam)", suggestion);
  if (!typed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(typed.trim());
  if (!match) {
    pushToast({ variant: "error", message: "Thời hạn không đúng dạng YYYY-MM-DD HH:mm." });
    return null;
  }
  const [, year, month, day, hour = "23", minute = "59"] = match;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:00+07:00`);
  if (Number.isNaN(date.getTime())) {
    pushToast({ variant: "error", message: "Thời hạn không hợp lệ." });
    return null;
  }
  if (date.getTime() <= Date.now()) {
    pushToast({ variant: "error", message: "Thời hạn gia hạn phải sau thời điểm hiện tại." });
    return null;
  }
  return { iso: date.toISOString(), label: `${hour}:${minute} ngày ${day}/${month}/${year}` };
}

function draftSavedMessage(boardScore: string | undefined): string {
  if (!boardScore) return "Đã lưu ghi chú ban chấm.";
  return `Đã lưu ${boardScore} điểm ban chấm.`;
}

function formatWhen(value: string | null): string {
  if (!value) return "chưa đặt";
  return new Date(value).toLocaleString("vi-VN");
}

function parseScore(value: string | undefined): number | null {
  if (value == null || value.trim() === "") return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function classifyTotal(total: number): string {
  if (total >= 80) return "TOT";
  if (total >= 50) return "HOAN_THANH";
  return "KHONG";
}

const EVIDENCE_LABEL: Record<EmulationEvidenceRequired, string> = {
  NONE: "Không bắt buộc",
  IMAGE: "Ảnh",
  PDF: "PDF",
  BOTH: "Ảnh và PDF"
};

type RubricDraft = {
  code: string;
  title: string;
  guidance: string;
  maxPoints: string;
  evidenceRequired: EmulationEvidenceRequired;
  parentId: string;
  sortOrder: string;
};

function rubricDraft(item: EmulationRubricItemDto): RubricDraft {
  return {
    code: item.code,
    title: item.title,
    guidance: item.guidance ?? "",
    maxPoints: String(item.maxPoints),
    evidenceRequired: item.evidenceRequired,
    parentId: item.parentId ?? "",
    sortOrder: String(item.sortOrder)
  };
}

function rubricPayload(draft: RubricDraft): { error: string } | { body: Record<string, unknown> } {
  const code = draft.code.trim();
  const title = draft.title.trim();
  const maxPoints = Number(draft.maxPoints);
  const sortOrder = Number(draft.sortOrder);
  if (!code) return { error: "Cần nhập mã tiêu chí." };
  if (!title) return { error: "Cần nhập tên tiêu chí." };
  if (!Number.isFinite(maxPoints) || maxPoints < 0) return { error: "Điểm tối đa phải là số không âm." };
  if (!Number.isFinite(sortOrder)) return { error: "Thứ tự phải là số." };
  return {
    body: {
      code,
      title,
      guidance: draft.guidance.trim() || null,
      maxPoints,
      evidenceRequired: draft.evidenceRequired,
      parentId: draft.parentId || null,
      sortOrder
    }
  };
}

function descendantIds(items: EmulationRubricItemDto[], itemId: string): Set<string> {
  const blocked = new Set<string>();
  const stack = [itemId];
  while (stack.length) {
    const current = stack.pop();
    if (!current || blocked.has(current)) continue;
    blocked.add(current);
    for (const item of items) {
      if (item.parentId === current) stack.push(item.id);
    }
  }
  return blocked;
}

function RubricPanel({
  detail,
  onRun
}: {
  detail: EmulationCampaignDetailDto;
  onRun: (action: () => Promise<unknown>, success?: string) => Promise<void>;
}) {
  const groups = detail.rubric.filter((item) => item.parentId == null);
  const [drafts, setDrafts] = useState<Record<string, RubricDraft>>({});
  const [creating, setCreating] = useState<RubricDraft>({
    code: "",
    title: "",
    guidance: "",
    maxPoints: "0",
    evidenceRequired: "NONE",
    parentId: groups[0]?.id ?? "",
    sortOrder: String((detail.rubric[detail.rubric.length - 1]?.sortOrder ?? 0) + 1)
  });
  const fieldClass = "w-full rounded-md border bg-background px-2 py-1.5 text-sm";

  useEffect(() => {
    const next: Record<string, RubricDraft> = {};
    for (const item of detail.rubric) next[item.id] = rubricDraft(item);
    setDrafts(next);
  }, [detail.rubric]);

  function patchDraft(itemId: string, patch: Partial<RubricDraft>) {
    setDrafts((current) => {
      const prev = current[itemId];
      if (!prev) return current;
      return { ...current, [itemId]: { ...prev, ...patch } };
    });
  }

  function saveItem(item: EmulationRubricItemDto) {
    const draft = drafts[item.id] ?? rubricDraft(item);
    const payload = rubricPayload(draft);
    if ("error" in payload) {
      pushToast({ variant: "error", message: payload.error });
      return;
    }
    void onRun(
      () => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/rubric-items/${item.id}`, { method: "PATCH", body: payload.body }),
      "Đã lưu tiêu chí."
    );
  }

  function removeItem(item: EmulationRubricItemDto) {
    const hasChildren = detail.rubric.some((row) => row.parentId === item.id);
    if (hasChildren) {
      pushToast({ variant: "error", message: "Nhóm còn tiêu chí con. Hãy bỏ các tiêu chí con trước." });
      return;
    }
    if (!window.confirm(`Bỏ tiêu chí ${item.code}? Chỉ bỏ được khi chưa có điểm hoặc minh chứng đã lưu.`)) return;
    void onRun(
      () => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/rubric-items/${item.id}`, { method: "DELETE" }),
      "Đã bỏ tiêu chí."
    );
  }

  function addItem(event: FormEvent) {
    event.preventDefault();
    const payload = rubricPayload(creating);
    if ("error" in payload) {
      pushToast({ variant: "error", message: payload.error });
      return;
    }
    void onRun(async () => {
      await apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/rubric-items`, { method: "POST", body: payload.body });
      setCreating((current) => ({ ...current, code: "", title: "", guidance: "", sortOrder: String(Number(current.sortOrder) + 1) }));
    }, "Đã thêm tiêu chí.");
  }

  const rows = groups.flatMap((group) => [group, ...detail.rubric.filter((item) => item.parentId === group.id)]);
  const orphans = detail.rubric.filter((item) => item.parentId && !groups.some((group) => group.id === item.parentId));

  return (
    <section className="flex flex-col gap-3">
      <form className="grid gap-2 rounded-lg border p-3 lg:grid-cols-6" onSubmit={addItem}>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground lg:col-span-6">Thêm tiêu chí</p>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Mã
          <input className={fieldClass} value={creating.code} onChange={(event) => setCreating((current) => ({ ...current, code: event.target.value }))} required />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground lg:col-span-2">
          Nội dung
          <input className={fieldClass} value={creating.title} onChange={(event) => setCreating((current) => ({ ...current, title: event.target.value }))} required />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Điểm tối đa
          <input className={fieldClass} type="number" min={0} step="0.01" value={creating.maxPoints} onChange={(event) => setCreating((current) => ({ ...current, maxPoints: event.target.value }))} required />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Minh chứng
          <select className={fieldClass} value={creating.evidenceRequired} onChange={(event) => setCreating((current) => ({ ...current, evidenceRequired: event.target.value as EmulationEvidenceRequired }))}>
            {Object.entries(EVIDENCE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Thuộc nhóm
          <select className={fieldClass} value={creating.parentId} onChange={(event) => setCreating((current) => ({ ...current, parentId: event.target.value }))}>
            <option value="">Không thuộc nhóm</option>
            {groups.map((group) => <option key={group.id} value={group.id}>{group.code}. {group.title}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground lg:col-span-4">
          Hướng dẫn minh chứng
          <input className={fieldClass} value={creating.guidance} onChange={(event) => setCreating((current) => ({ ...current, guidance: event.target.value }))} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Thứ tự
          <input className={fieldClass} type="number" step="1" value={creating.sortOrder} onChange={(event) => setCreating((current) => ({ ...current, sortOrder: event.target.value }))} />
        </label>
        <div className="flex items-end">
          <Button type="submit">Thêm</Button>
        </div>
      </form>
      <p className="text-xs text-muted-foreground">Nhóm chưa có tiêu chí con sẽ được tính là một tiêu chí chấm. Tiêu chí đã có điểm hoặc minh chứng thì giữ nguyên, không bỏ được.</p>
      <div className="flex flex-col gap-2">
        {[...rows, ...orphans].map((item) => {
          const draft = drafts[item.id] ?? rubricDraft(item);
          const children = detail.rubric.filter((row) => row.parentId === item.id);
          const childMax = children.reduce((sum, child) => sum + (Number(drafts[child.id]?.maxPoints ?? child.maxPoints) || 0), 0);
          const blocked = descendantIds(detail.rubric, item.id);
          const parentOptions = detail.rubric.filter((row) => !blocked.has(row.id));
          return (
            <div key={item.id} className={`grid gap-2 rounded-lg border p-3 ${item.parentId ? "ml-6" : "bg-muted/30"} lg:grid-cols-[5rem_minmax(0,1.6fr)_6rem_9rem_auto]`}>
              <input className={fieldClass} aria-label={`Mã ${item.code}`} value={draft.code} onChange={(event) => patchDraft(item.id, { code: event.target.value })} />
              <div className="flex min-w-0 flex-col gap-1">
                <input className={fieldClass} aria-label={`Nội dung ${item.code}`} value={draft.title} onChange={(event) => patchDraft(item.id, { title: event.target.value })} />
                <input className={fieldClass} aria-label={`Hướng dẫn ${item.code}`} placeholder="Hướng dẫn minh chứng" value={draft.guidance} onChange={(event) => patchDraft(item.id, { guidance: event.target.value })} />
              </div>
              <input className={fieldClass} aria-label={`Điểm tối đa ${item.code}`} type="number" min={0} step="0.01" value={draft.maxPoints} onChange={(event) => patchDraft(item.id, { maxPoints: event.target.value })} />
              <select className={fieldClass} aria-label={`Minh chứng ${item.code}`} value={draft.evidenceRequired} onChange={(event) => patchDraft(item.id, { evidenceRequired: event.target.value as EmulationEvidenceRequired })}>
                {Object.entries(EVIDENCE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <div className="flex flex-wrap items-start gap-2">
                <Button size="sm" type="button" onClick={() => saveItem(item)}>Lưu</Button>
                <Button size="sm" type="button" variant="outline" onClick={() => removeItem(item)}>Bỏ</Button>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground lg:col-span-4">
                Thuộc nhóm
                <select className="max-w-md rounded-md border bg-background px-2 py-1.5 text-sm" value={draft.parentId} onChange={(event) => patchDraft(item.id, { parentId: event.target.value })}>
                  <option value="">Không thuộc nhóm</option>
                  {parentOptions.map((option) => <option key={option.id} value={option.id}>{option.code}. {option.title}</option>)}
                </select>
                <span>Thứ tự</span>
                <input className="w-20 rounded-md border bg-background px-2 py-1.5 text-sm" type="number" step="1" value={draft.sortOrder} onChange={(event) => patchDraft(item.id, { sortOrder: event.target.value })} />
              </label>
              {children.length > 0 && childMax !== Number(draft.maxPoints) ? (
                <p className="text-xs text-muted-foreground lg:col-span-5">Tổng điểm các tiêu chí con là {childMax}. Điểm tối đa của nhóm đang là {draft.maxPoints || 0}.</p>
              ) : null}
              {!item.parentId && children.length === 0 ? (
                <p className="text-xs text-muted-foreground lg:col-span-5">Nhóm này chưa có tiêu chí con nên đang được chấm như một tiêu chí.</p>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ScoreTable({
  leaves,
  assessment,
  drafts,
  onChange,
  onSave
}: {
  leaves: EmulationRubricItemDto[];
  assessment: EmulationAssessmentDto | null;
  drafts: Record<string, { boardScore: string; boardNote: string }>;
  onChange: (itemId: string, patch: { boardScore?: string; boardNote?: string }) => void;
  onSave?: (itemId: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            <th className="p-2 text-left">Tiêu chí</th>
            <th className="p-2">CĐBP</th>
            <th className="p-2">Ban chấm</th>
            <th className="p-2">Ảnh</th>
            <th className="p-2">PDF</th>
            <th className="p-2">Ghi chú</th>
          </tr>
        </thead>
        <tbody>
          {leaves.map((item) => {
            const score = assessment?.scores.find((row) => row.rubricItemId === item.id);
            const images = score?.evidence.filter((file) => file.kind === "IMAGE") ?? [];
            const pdfs = score?.evidence.filter((file) => file.kind === "PDF") ?? [];
            const draft = drafts[item.id] ?? {
              boardScore: score?.boardScore == null ? (score?.selfScore == null ? "" : String(score.selfScore)) : String(score.boardScore),
              boardNote: score?.boardNote ?? ""
            };
            return (
              <tr key={item.id} className="border-t align-top">
                <td className="p-2">
                  <p className="font-medium">{item.code}. {item.title}</p>
                  <p className="text-muted-foreground">Tối đa {item.maxPoints}. {item.guidance}</p>
                </td>
                <td className="p-2 text-center">{score?.selfScore ?? "—"}</td>
                <td className="p-2">
                  {onSave ? (
                    <input className="w-20 rounded-md border px-2 py-1" value={draft.boardScore} onChange={(event) => onChange(item.id, { boardScore: event.target.value })} />
                  ) : (
                    <p className="text-center">{score?.boardScore ?? "—"}</p>
                  )}
                </td>
                <td className="p-2">{images.length ? images.map((file) => <a key={file.id} className="block text-primary" href={file.fileUrl} target="_blank" rel="noreferrer">Xem</a>) : "Thiếu"}</td>
                <td className="p-2">
                  {pdfs.length
                    ? pdfs.map((file, index) => (
                        <a key={file.id} className="block text-primary hover:underline" href={file.fileUrl} target="_blank" rel="noreferrer" title={file.fileName}>
                          {pdfs.length > 1 ? `Xem PDF ${index + 1}` : "Xem PDF"}
                        </a>
                      ))
                    : "Thiếu"}
                </td>
                <td className="p-2">
                  {onSave ? (
                    <>
                      <textarea className="w-full rounded-md border px-2 py-1" rows={2} value={draft.boardNote} onChange={(event) => onChange(item.id, { boardNote: event.target.value })} />
                      <Button size="sm" className="mt-1" onClick={() => onSave(item.id)}>Lưu</Button>
                    </>
                  ) : (
                    <p className="text-muted-foreground">{score?.boardNote || "—"}</p>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function NominationPanel({ detail, onRun }: { detail: EmulationCampaignDetailDto; onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  const [memberId, setMemberId] = useState("");
  const [awardTypeId, setAwardTypeId] = useState(detail.awardTypes[0]?.id ?? "");
  const [summary, setSummary] = useState("");
  return (
    <section className="flex flex-col gap-3">
      <form className="grid gap-2 rounded-lg border p-3 md:grid-cols-2" onSubmit={(event) => {
        event.preventDefault();
        void onRun(() => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/nominations`, {
          method: "POST",
          body: { subjectType: "INDIVIDUAL", memberId, awardTypeId, proposedBy: "STANDING_COMMITTEE", achievementSummary: summary, quotaExempt: true, concurrentPosition: "Ban Thường vụ đề xuất" }
        }));
      }}>
        <p className="md:col-span-2 text-sm font-medium">Đề xuất của Ban Thường vụ, ngoài bình xét đơn vị</p>
        <select className="rounded-md border px-3 py-2" value={memberId} onChange={(event) => setMemberId(event.target.value)}>
          <option value="">Chọn đoàn viên</option>
          {detail.members.map((member) => <option key={member.id} value={member.id}>{member.fullName}</option>)}
        </select>
        <select className="rounded-md border px-3 py-2" value={awardTypeId} onChange={(event) => setAwardTypeId(event.target.value)}>
          {detail.awardTypes.filter((award) => award.subjectType === "INDIVIDUAL").map((award) => <option key={award.id} value={award.id}>{award.name}</option>)}
        </select>
        <input className="rounded-md border px-3 py-2 md:col-span-2" placeholder="Tóm tắt thành tích" value={summary} onChange={(event) => setSummary(event.target.value)} />
        <Button type="submit">Thêm đề xuất</Button>
      </form>
      <NominationTable detail={detail} onRun={onRun} />
    </section>
  );
}

function NominationTable({ detail, onRun }: { detail: EmulationCampaignDetailDto; onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50"><tr><th className="p-2 text-left">Đối tượng</th><th className="p-2 text-left">Hình thức</th><th className="p-2">Trạng thái</th><th /></tr></thead>
        <tbody>
          {detail.nominations.map((row) => (
            <tr key={row.id} className="border-t">
              <td className="p-2">{row.memberName || row.subjectDepartmentName}{row.quotaExempt ? " (ngoài chỉ tiêu đơn vị)" : ""}{row.concurrentPosition ? ` — ${row.concurrentPosition}` : ""}</td>
              <td className="p-2">{row.awardName}</td>
              <td className="p-2">{STATUS_LABEL[row.status] ?? row.status}{row.eligibilityNote ? <span className="block text-muted-foreground">{row.eligibilityNote}</span> : null}</td>
              <td className="p-2 text-right">
                <Button size="sm" variant="outline" onClick={() => void onRun(() => apiFetch(`/admin/emulation/nominations/${row.id}/reject`, { method: "POST", body: { note: "Hội đồng không đề nghị" } }))}>Không tặng</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CouncilPanel({ detail, onRun }: { detail: EmulationCampaignDetailDto; onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  const [chair, setChair] = useState("Chủ tịch Công đoàn trường");
  const [vice, setVice] = useState("Phó Chủ tịch phụ trách thi đua");
  const [secretary, setSecretary] = useState("Văn phòng Công đoàn");
  return (
    <section className="flex flex-col gap-3">
      <form className="grid gap-2 rounded-lg border p-3" onSubmit={(event) => {
        event.preventDefault();
        void onRun(() => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/council`, {
          method: "POST",
          body: { members: [
            { fullName: chair, roleTitle: "CHAIR" },
            { fullName: vice, roleTitle: "VICE" },
            { fullName: secretary, roleTitle: "SECRETARY" }
          ] }
        }));
      }}>
        <input className="rounded-md border px-3 py-2" value={chair} onChange={(event) => setChair(event.target.value)} />
        <input className="rounded-md border px-3 py-2" value={vice} onChange={(event) => setVice(event.target.value)} />
        <input className="rounded-md border px-3 py-2" value={secretary} onChange={(event) => setSecretary(event.target.value)} />
        <Button type="submit">Lưu hội đồng</Button>
      </form>
      <p className="text-sm">{detail.council ? `Đang có ${detail.council.members.length} thành viên, ${detail.council.sessions.length} biên bản.` : "Chưa lập hội đồng."}</p>
      <Button variant="outline" onClick={() => void onRun(() => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/council/sessions`, {
        method: "POST",
        body: {
          heldAt: new Date().toISOString(),
          note: "Biên bản họp Hội đồng Thi đua - Khen thưởng",
          items: detail.nominations.filter((row) => ["ELIGIBLE", "SUBMITTED", "COUNCIL_PROPOSED"].includes(row.status)).map((row) => ({ nominationId: row.id, result: "PROPOSE_APPROVE" }))
        }
      }))}>Ghi biên bản đề nghị toàn bộ hồ sơ đủ điều kiện</Button>
    </section>
  );
}

function DecisionPanel({ detail, onRun }: { detail: EmulationCampaignDetailDto; onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  const [number, setNumber] = useState("");
  const proposed = detail.nominations.filter((row) => row.status === "COUNCIL_PROPOSED").map((row) => row.id);
  return (
    <section className="flex flex-col gap-3">
      <form className="flex flex-wrap gap-2" onSubmit={(event) => {
        event.preventDefault();
        void onRun(() => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/decisions`, {
          method: "POST",
          body: { number, signedDate: new Date().toISOString(), issuer: "BCH_TRUONG", nominationIds: proposed }
        }));
      }}>
        <input className="rounded-md border px-3 py-2" placeholder="Số quyết định" value={number} onChange={(event) => setNumber(event.target.value)} required />
        <Button type="submit">Ra quyết định cấp trường ({proposed.length})</Button>
      </form>
      {detail.decisions.map((decision) => (
        <div key={decision.id} className="rounded-lg border p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{decision.number} — {decision.issuer} <Badge>{STATUS_LABEL[decision.status] ?? decision.status}</Badge></p>
            {decision.status === "ACTIVE" ? (
              <Button size="sm" variant="outline" onClick={() => {
                const reason = window.prompt("Lý do thu hồi");
                if (reason) void onRun(() => apiFetch(`/admin/emulation/decisions/${decision.id}/revoke`, { method: "POST", body: { reason } }));
              }}>Thu hồi</Button>
            ) : null}
          </div>
          <ul className="mt-2 list-disc pl-5">
            {decision.items.map((item) => <li key={item.id}>{item.subjectName}: {item.awardName}</li>)}
          </ul>
          {decision.revocationReason ? <p className="mt-2">Thu hồi: {decision.revocationReason}</p> : null}
        </div>
      ))}
    </section>
  );
}

function UpperPanel({ detail, onRun }: { detail: EmulationCampaignDetailDto; onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  const [title, setTitle] = useState("Hồ sơ trình Công đoàn Giáo dục Việt Nam");
  const ids = detail.nominations
    .filter((row) => ["APPROVED", "COUNCIL_PROPOSED"].includes(row.status) && (row.awardCode.startsWith("BANG_KHEN") || row.awardCode.startsWith("CO_")))
    .map((row) => row.id);
  return (
    <section className="flex flex-col gap-3">
      <form className="flex flex-wrap gap-2" onSubmit={(event) => {
        event.preventDefault();
        void onRun(() => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/upper-submissions`, {
          method: "POST",
          body: { target: "CDGD", title, nominationIds: ids }
        }));
      }}>
        <input className="min-w-64 rounded-md border px-3 py-2" value={title} onChange={(event) => setTitle(event.target.value)} />
        <Button type="submit">Lập hồ sơ trình CĐGD ({ids.length})</Button>
      </form>
      {detail.upperSubmissions.map((row) => (
        <div key={row.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
          <span>{row.target}: {row.title} — {row.status}</span>
          <div className="flex flex-wrap items-center gap-2">
            <input type="file" accept="application/pdf" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.set("file", file);
              void onRun(() => apiFetchUpload(`/admin/emulation/upper-submissions/${row.id}/files`, body));
            }} />
            {row.status !== "SENT" ? <Button size="sm" onClick={() => void onRun(() => apiFetch(`/admin/emulation/upper-submissions/${row.id}`, { method: "PATCH", body: { status: "SENT" } }))}>Đánh dấu đã gửi</Button> : null}
          </div>
        </div>
      ))}
    </section>
  );
}

function HistoryPanel({ detail, onRun }: { detail: EmulationCampaignDetailDto; onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  const [year, setYear] = useState(detail.campaign.year - 1);
  const [subjectName, setSubjectName] = useState("");
  const [awardTypeId, setAwardTypeId] = useState(detail.awardTypes[0]?.id ?? "");
  const [memberId, setMemberId] = useState("");
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  const [groupId, setGroupId] = useState(detail.rubric.find((item) => !item.parentId)?.id ?? "");
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <form className="flex flex-col gap-2 rounded-lg border p-3" onSubmit={(event) => {
        event.preventDefault();
        void onRun(() => apiFetch("/admin/emulation/prior-awards", { method: "POST", body: { year, subjectName, awardTypeId, memberId: memberId || null } }));
      }}>
        <p className="font-medium">Thành tích các năm trước</p>
        <input className="rounded-md border px-3 py-2" type="number" value={year} onChange={(event) => setYear(Number(event.target.value))} />
        <input className="rounded-md border px-3 py-2" placeholder="Tên cá nhân hoặc tập thể" value={subjectName} onChange={(event) => setSubjectName(event.target.value)} required />
        <select className="rounded-md border px-3 py-2" value={awardTypeId} onChange={(event) => setAwardTypeId(event.target.value)}>
          {detail.awardTypes.map((award) => <option key={award.id} value={award.id}>{award.name}</option>)}
        </select>
        <select className="rounded-md border px-3 py-2" value={memberId} onChange={(event) => setMemberId(event.target.value)}>
          <option value="">Không gắn đoàn viên</option>
          {detail.members.map((member) => <option key={member.id} value={member.id}>{member.fullName}</option>)}
        </select>
        <Button type="submit">Lưu thành tích</Button>
        <ul className="text-sm">{detail.priorAwards.map((row) => <li key={row.id}>{row.year} — {row.subjectName}: {row.awardName}</li>)}</ul>
      </form>
      <form className="flex flex-col gap-2 rounded-lg border p-3" onSubmit={(event) => {
        event.preventDefault();
        void onRun(() => apiFetch("/admin/emulation/award-blocks", { method: "POST", body: { memberId: memberId || null, reason } }));
      }}>
        <p className="font-medium">Chặn khen thưởng</p>
        <textarea className="rounded-md border px-3 py-2" placeholder="Lý do kỷ luật, thanh tra hoặc khiếu nại" value={reason} onChange={(event) => setReason(event.target.value)} required />
        <Button type="submit">Gắn cờ chặn cho đoàn viên đang chọn</Button>
        <ul className="text-sm">
          {detail.blocks.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2 py-1">
              <span>{row.memberName || row.departmentName}: {row.reason} {row.active ? "" : "(đã gỡ)"}</span>
              {row.active ? <Button size="sm" variant="outline" onClick={() => void onRun(() => apiFetch(`/admin/emulation/award-blocks/${row.id}/lift`, { method: "POST" }))}>Gỡ</Button> : null}
            </li>
          ))}
        </ul>
      </form>
      <form className="flex flex-col gap-2 rounded-lg border p-3 lg:col-span-2" onSubmit={(event) => {
        event.preventDefault();
        void onRun(() => apiFetch(`/admin/emulation/campaigns/${detail.campaign.id}/reviewers`, { method: "POST", body: { email, rubricItemId: groupId } }));
      }}>
        <p className="font-medium">Giao nhóm tiêu chí cho ban chấm</p>
        <input className="rounded-md border px-3 py-2" placeholder="Email tài khoản" value={email} onChange={(event) => setEmail(event.target.value)} />
        <select className="rounded-md border px-3 py-2" value={groupId} onChange={(event) => setGroupId(event.target.value)}>
          {detail.rubric.filter((item) => !item.parentId).map((item) => <option key={item.id} value={item.id}>{item.code}. {item.title}</option>)}
        </select>
        <Button type="submit">Giao</Button>
        <ul className="text-sm">{detail.reviewers.map((row) => <li key={row.id}>{row.fullName} — nhóm {row.rubricCode}</li>)}</ul>
      </form>
    </section>
  );
}
