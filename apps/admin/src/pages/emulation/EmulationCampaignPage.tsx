import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import type {
  EmulationAssessmentDto,
  EmulationCampaignDetailDto,
  EmulationCampaignStatus,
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
  ACCEPTED: "Đã tiếp nhận",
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

type Tab = "score" | "nominate" | "council" | "decision" | "upper" | "history";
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
  const [scores, setScores] = useState<Record<string, { boardScore: string; boardNote: string }>>({});
  const [reportForm, setReportForm] = useState<ReportForm>("bang-cham");
  const [exporting, setExporting] = useState(false);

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
        setScores(next);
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

  async function downloadReport(format: "docx" | "xlsx" | "pdf") {
    if (!assessment) {
      pushToast({ variant: "error", message: "Đơn vị chưa mở phiếu chấm." });
      return;
    }
    setExporting(true);
    try {
      const { blob, fileName } = await apiFetchBlob(`/admin/emulation/assessments/${assessment.id}/exports/${reportForm}/${format}`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
      pushToast({ variant: "success", message: "Đã xuất báo cáo." });
    } catch (err) {
      pushToast({ variant: "error", message: err instanceof Error ? err.message : "Không xuất được báo cáo." });
    } finally {
      setExporting(false);
    }
  }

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

      <div className="grid items-start gap-3 lg:grid-cols-[12.5rem_minmax(0,1fr)]">
        <nav className="flex gap-1 overflow-x-auto rounded-lg border bg-muted/40 p-1 lg:sticky lg:top-4 lg:flex-col" aria-label="Chức năng đợt thi đua">
          {(["score", "nominate", "council", "decision", "upper", "history"] as Tab[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`shrink-0 rounded-md px-3 py-2 text-left text-sm font-medium lg:w-full ${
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
                            {row.departmentName} — {row.status ? STATUS_LABEL[row.status] : "Chưa mở phiếu"}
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
                    <p className="text-sm">
                      Tự chấm {assessment.selfTotal ?? 0} điểm. Ban chấm {assessment.boardTotal ?? "chưa đủ"}.
                      {assessment.classification ? ` ${CLASS_LABEL[assessment.classification]}` : ""}
                      {assessment.returnedReason ? ` Trả hồ sơ: ${assessment.returnedReason}` : ""}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">Đơn vị chưa mở phiếu chấm.</p>
                  )}
                  {assessment ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => {
                        const reason = window.prompt("Lý do trả hồ sơ");
                        if (reason) void run(() => apiFetch(`/admin/emulation/assessments/${assessment.id}/return`, { method: "POST", body: { reason } }));
                      }}>Trả hồ sơ</Button>
                      <Button size="sm" onClick={() => void run(() => apiFetch(`/admin/emulation/assessments/${assessment.id}/accept`, { method: "POST" }))}>Tiếp nhận</Button>
                      <Button size="sm" variant="outline" onClick={() => {
                        const reopenedUntil = window.prompt("Mở lại đến ngày (YYYY-MM-DD)");
                        if (reopenedUntil) void run(() => apiFetch(`/admin/emulation/assessments/${assessment.id}/reopen`, { method: "POST", body: { reopenedUntil: new Date(reopenedUntil).toISOString() } }));
                      }}>Mở lại sau hạn</Button>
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
                    <Button size="sm" variant="outline" disabled={exporting || !assessment} onClick={() => void downloadReport("docx")}>Word</Button>
                    <Button size="sm" variant="outline" disabled={exporting || !assessment} onClick={() => void downloadReport("xlsx")}>Excel</Button>
                    <Button size="sm" variant="outline" disabled={exporting || !assessment} onClick={() => void downloadReport("pdf")}>PDF</Button>
                  </div>
                </div>
              </div>
              <ScoreTable
                leaves={visibleLeaves}
                assessment={assessment}
                drafts={scores}
                onChange={(itemId, patch) =>
                  setScores((current) => {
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
                onSave={(itemId) =>
                  assessment
                    ? run(async () => {
                        const draft = scores[itemId] ?? { boardScore: "", boardNote: "" };
                        await apiFetch(`/admin/emulation/assessments/${assessment.id}/scores/${itemId}`, {
                          method: "PATCH",
                          body: {
                            boardScore: draft.boardScore === "" ? null : Number(draft.boardScore),
                            boardNote: draft.boardNote
                          }
                        });
                      }, draftSavedMessage(scores[itemId]?.boardScore))
                    : undefined
                }
              />
            </section>
          )}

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
  nominate: "Đề xuất",
  council: "Hội đồng",
  decision: "Quyết định",
  upper: "Trình cấp trên",
  history: "Thành tích và chặn"
};

function draftSavedMessage(boardScore: string | undefined): string {
  if (!boardScore) return "Đã lưu ghi chú ban chấm.";
  return `Đã lưu ${boardScore} điểm ban chấm.`;
}

function formatWhen(value: string | null): string {
  if (!value) return "chưa đặt";
  return new Date(value).toLocaleString("vi-VN");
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
    <div className="max-h-[calc(100vh-18rem)] overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-muted">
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
                  <input className="w-20 rounded-md border px-2 py-1" value={draft.boardScore} onChange={(event) => onChange(item.id, { boardScore: event.target.value })} />
                </td>
                <td className="p-2">{images.length ? images.map((file) => <a key={file.id} className="block text-primary" href={file.fileUrl} target="_blank" rel="noreferrer">Xem</a>) : "Thiếu"}</td>
                <td className="p-2">{pdfs.length ? pdfs.map((file) => <a key={file.id} className="block text-primary" href={file.fileUrl} target="_blank" rel="noreferrer">Xem</a>) : "Thiếu"}</td>
                <td className="p-2">
                  <textarea className="w-full rounded-md border px-2 py-1" rows={2} value={draft.boardNote} onChange={(event) => onChange(item.id, { boardNote: event.target.value })} />
                  {onSave ? <Button size="sm" className="mt-1" onClick={() => onSave(item.id)}>Lưu</Button> : null}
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
