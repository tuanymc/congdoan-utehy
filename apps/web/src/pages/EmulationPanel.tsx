import { useEffect, useMemo, useState } from "react";
import { CircleCheck, FileText, Upload } from "lucide-react";
import type { EmulationDepartmentWorkspaceDto, EmulationDossierFileDto, EmulationMyAwardDto, EmulationRubricItemDto } from "@congdoan/types";
import { ApiError, apiFetch, apiFetchUpload } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

const inputClass = "w-full rounded-md border bg-input-background px-3 py-2 text-sm";

export function EmulationPanel() {
  const [workspace, setWorkspace] = useState<EmulationDepartmentWorkspaceDto | null>(null);
  const [awards, setAwards] = useState<EmulationMyAwardDto[]>([]);
  const [toast, setToast] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [groupId, setGroupId] = useState("");
  const [selfScores, setSelfScores] = useState<Record<string, string>>({});
  const [awardTypeId, setAwardTypeId] = useState("");
  const [memberId, setMemberId] = useState("");
  const [summary, setSummary] = useState("");
  const [quotaExempt, setQuotaExempt] = useState(false);
  const [position, setPosition] = useState("");

  async function reload() {
    const [mine, data] = await Promise.all([
      apiFetch<EmulationMyAwardDto[]>("/me/emulation/my-awards"),
      apiFetch<EmulationDepartmentWorkspaceDto>("/me/emulation/workspace").catch((err) => {
        if (err instanceof ApiError && (err.statusCode === 403 || err.statusCode === 404)) return null;
        throw err;
      })
    ]);
    setAwards(mine);
    setWorkspace(data);
    if (data) {
      const maxById = new Map(data.rubric.map((item) => [item.id, item.maxPoints]));
      const next: Record<string, string> = {};
      for (const score of data.assessment.scores) {
        const max = maxById.get(score.rubricItemId);
        next[score.rubricItemId] = score.selfScore == null ? (max == null ? "" : String(max)) : String(score.selfScore);
      }
      setSelfScores(next);
      setAwardTypeId((current) => current || data.awardTypes[0]?.id || "");
    }
  }

  useEffect(() => {
    reload().catch((err) => setToast({ tone: "err", text: err instanceof Error ? err.message : "Không tải được hồ sơ thi đua." }));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const groups = useMemo(() => workspace?.rubric.filter((item) => !item.parentId) ?? [], [workspace]);
  const leaves = useMemo(() => {
    if (!workspace) return [];
    const parentIds = new Set(workspace.rubric.map((item) => item.parentId).filter(Boolean));
    return workspace.rubric.filter((item) => !parentIds.has(item.id) && (groupId === "" || item.parentId === groupId || (!item.parentId && item.id === groupId)));
  }, [workspace, groupId]);
  const editable = workspace != null && ["DRAFT", "RETURNED"].includes(workspace.assessment.status);

  async function act(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      await reload();
      setToast({ tone: "ok", text: success });
    } catch (err) {
      setToast({ tone: "err", text: err instanceof ApiError ? err.message : "Không lưu được." });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {toast ? (
        <div
          role="status"
          className={`fixed right-4 bottom-4 z-50 max-w-sm rounded-md border px-4 py-3 text-sm shadow-lg ${
            toast.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-destructive/30 bg-white text-destructive"
          }`}
        >
          {toast.text}
        </div>
      ) : null}

      <section>
        <h2 className="text-lg font-semibold">Khen thưởng của tôi</h2>
        {awards.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có quyết định khen thưởng gắn với tài khoản này.</p> : (
          <ul className="mt-2 space-y-1 text-sm">
            {awards.map((award) => (
              <li key={`${award.year}-${award.awardCode}-${award.decisionNumber}`}>{award.year}: {award.awardName}{award.decisionNumber ? ` — ${award.decisionNumber}` : ""} ({award.status})</li>
            ))}
          </ul>
        )}
      </section>

      {workspace ? (
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-semibold">{workspace.campaign.name}</h2>
            <p className="text-sm text-muted-foreground">
              {workspace.assessment.departmentName} — {workspace.assessment.status}. Tự chấm {workspace.assessment.selfTotal ?? 0} điểm.
              {workspace.assessment.returnedReason ? ` Văn phòng trả hồ sơ: ${workspace.assessment.returnedReason}` : ""}
            </p>
          </div>
          <div className="grid gap-2 md:grid-cols-3">
            {workspace.quota.lines.filter((line) => line.code === "UNIT_INDIVIDUAL").map((line) => (
              <p key={line.code} className={`rounded-md border p-3 text-sm ${line.exceeded ? "border-destructive" : ""}`}>{line.label}: {line.used}/{line.cap}</p>
            ))}
          </div>

          <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void act(() => apiFetch(`/me/emulation/assessments/${workspace.assessment.id}/meeting`, {
              method: "PUT",
              body: {
                meetingDate: String(form.get("meetingDate") || "") || null,
                attendeesCount: Number(form.get("attendeesCount") || 0),
                rosterCount: Number(form.get("rosterCount") || 0),
                summaryText: String(form.get("summaryText") || ""),
                limitationText: String(form.get("limitationText") || ""),
                directionText: String(form.get("directionText") || "")
              }
            }), "Đã lưu biên bản họp.");
          }}>
            <label className="text-sm">Ngày họp<input className={inputClass} type="date" name="meetingDate" defaultValue={workspace.assessment.meetingDate?.slice(0, 10) ?? ""} disabled={!editable} /></label>
            <label className="text-sm">Số có mặt<input className={inputClass} type="number" name="attendeesCount" defaultValue={workspace.assessment.attendeesCount ?? ""} disabled={!editable} /></label>
            <label className="text-sm">Sĩ số<input className={inputClass} type="number" name="rosterCount" defaultValue={workspace.assessment.rosterCount ?? ""} disabled={!editable} /></label>
            <p className="text-sm self-end">Tỉ lệ có mặt: {workspace.assessment.quorumMet ? "đủ 2/3" : "chưa đủ 2/3"}</p>
            <label className="text-sm md:col-span-2">Kết quả năm<textarea className={inputClass} name="summaryText" defaultValue={workspace.assessment.summaryText ?? ""} disabled={!editable} /></label>
            <label className="text-sm">Hạn chế<textarea className={inputClass} name="limitationText" defaultValue={workspace.assessment.limitationText ?? ""} disabled={!editable} /></label>
            <label className="text-sm">Phương hướng<textarea className={inputClass} name="directionText" defaultValue={workspace.assessment.directionText ?? ""} disabled={!editable} /></label>
            {editable ? <Button type="submit">Lưu hội nghị tổng kết</Button> : null}
          </form>

          <label className="text-sm">Nhóm tiêu chí
            <select className={inputClass} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
              <option value="">Tất cả dòng lá</option>
              {groups.map((group) => <option key={group.id} value={group.id}>{group.code}. {group.title} (tối đa {group.maxPoints})</option>)}
            </select>
          </label>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40"><tr><th className="p-2 text-left">Tiêu chí</th><th className="p-2">Điểm</th><th className="p-2">Minh chứng</th><th className="p-2">Ban chấm</th></tr></thead>
              <tbody>
                {leaves.map((item) => (
                  <LeafRow key={item.id} item={item} workspace={workspace} editable={editable} value={selfScores[item.id] ?? String(item.maxPoints)} onChange={(value) => setSelfScores((current) => ({ ...current, [item.id]: value }))} onAct={act} />
                ))}
              </tbody>
            </table>
          </div>

          <form className="grid gap-2 rounded-lg border p-3" onSubmit={(event) => {
            event.preventDefault();
            const award = workspace.awardTypes.find((item) => item.id === awardTypeId);
            void act(() => apiFetch(`/me/emulation/campaigns/${workspace.campaign.id}/nominations`, {
              method: "POST",
              body: {
                subjectType: award?.subjectType ?? "INDIVIDUAL",
                memberId: award?.subjectType === "COLLECTIVE" ? null : memberId,
                subjectDepartmentId: award?.subjectType === "COLLECTIVE" ? workspace.assessment.departmentId : null,
                awardTypeId,
                achievementSummary: summary,
                quotaExempt,
                concurrentPosition: position || null,
                isFemale: workspace.members.find((member) => member.id === memberId)?.gender === "Nữ"
              }
            }), "Đã thêm đề xuất.");
          }}>
            <p className="font-medium">Danh sách đề xuất</p>
            <select className={inputClass} value={awardTypeId} onChange={(event) => setAwardTypeId(event.target.value)} disabled={!editable}>
              {workspace.awardTypes.map((award) => <option key={award.id} value={award.id}>{award.name}</option>)}
            </select>
            <select className={inputClass} value={memberId} onChange={(event) => setMemberId(event.target.value)} disabled={!editable}>
              <option value="">Chọn đoàn viên nếu là cá nhân</option>
              {workspace.members.map((member) => <option key={member.id} value={member.id}>{member.fullName}</option>)}
            </select>
            <input className={inputClass} placeholder="Tóm tắt thành tích" value={summary} onChange={(event) => setSummary(event.target.value)} disabled={!editable} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={quotaExempt} onChange={(event) => setQuotaExempt(event.target.checked)} disabled={!editable} /> Ngoài chỉ tiêu đơn vị (Ủy viên BCH trường hoặc Chủ tịch CĐBP)</label>
            {quotaExempt ? <input className={inputClass} placeholder="Chức vụ kiêm nhiệm" value={position} onChange={(event) => setPosition(event.target.value)} /> : null}
            {editable ? <Button type="submit">Thêm vào danh sách</Button> : null}
            <ul className="text-sm">
              {workspace.nominations.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-2 py-1">
                  <span>{row.memberName || row.subjectDepartmentName}: {row.awardName} — {row.status}{row.eligibilityNote ? ` (${row.eligibilityNote})` : ""}</span>
                  {editable && ["DRAFT", "RETURNED", "INELIGIBLE"].includes(row.status) ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => void act(() => apiFetch(`/me/emulation/nominations/${row.id}`, { method: "DELETE" }), "Đã xóa đề xuất.")}>Xóa</Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </form>

          {editable ? (
            <div className="flex flex-col gap-3 rounded-lg border p-4">
              <div>
                <p className="font-medium">Hồ sơ ký số</p>
                <p className="text-sm text-muted-foreground">Tải đủ 3 tệp PDF đã ký số trước khi nộp hồ sơ.</p>
              </div>
              <div className="divide-y rounded-md border">
                {SIGNED_KINDS.map((item) => (
                  <SignedUpload
                    key={item.kind}
                    label={item.label}
                    kind={item.kind}
                    files={workspace.assessment.dossierFiles.filter((file) => file.kind === item.kind)}
                    assessmentId={workspace.assessment.id}
                    onAct={act}
                  />
                ))}
              </div>
              <Button onClick={() => void act(() => apiFetch(`/me/emulation/assessments/${workspace.assessment.id}/submit`, { method: "POST" }), "Đã nộp hồ sơ.")}>Nộp hồ sơ</Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function LeafRow({
  item,
  workspace,
  editable,
  value,
  onChange,
  onAct
}: {
  item: EmulationRubricItemDto;
  workspace: EmulationDepartmentWorkspaceDto;
  editable: boolean;
  value: string;
  onChange: (value: string) => void;
  onAct: (action: () => Promise<unknown>, success: string) => Promise<void>;
}) {
  const score = workspace.assessment.scores.find((row) => row.rubricItemId === item.id);
  const images = score?.evidence.filter((file) => file.kind === "IMAGE") ?? [];
  const pdfs = score?.evidence.filter((file) => file.kind === "PDF") ?? [];
  return (
    <tr className="border-t align-top">
      <td className="p-2"><p className="font-medium">{item.code}. {item.title}</p><p className="text-muted-foreground">Tối đa {item.maxPoints}. {item.guidance}</p></td>
      <td className="p-2">
        <input className="w-20 rounded-md border px-2 py-1" value={value} disabled={!editable} onChange={(event) => onChange(event.target.value)} />
        {editable ? (
          <Button
            type="button"
            size="sm"
            className="mt-1"
            onClick={() =>
              void onAct(
                () =>
                  apiFetch(`/me/emulation/assessments/${workspace.assessment.id}/scores/${item.id}`, {
                    method: "PUT",
                    body: { selfScore: value === "" ? null : Number(value) }
                  }),
                value === "" ? "Đã xóa điểm tự chấm." : `Đã lưu ${value} điểm.`
              )
            }
          >
            Lưu
          </Button>
        ) : null}
      </td>
      <td className="p-2">
        <p>{images.length ? "Xem ảnh" : "Thiếu ảnh"} / {pdfs.length ? "Xem PDF" : "Thiếu PDF"}</p>
        {editable ? (
          <>
            <input type="file" accept="image/*" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.set("kind", "IMAGE");
              body.set("file", file);
              void onAct(() => apiFetchUpload(`/me/emulation/assessments/${workspace.assessment.id}/scores/${item.id}/evidence`, body), "Đã tải ảnh.");
            }} />
            <input type="file" accept="application/pdf" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.set("kind", "PDF");
              body.set("file", file);
              void onAct(() => apiFetchUpload(`/me/emulation/assessments/${workspace.assessment.id}/scores/${item.id}/evidence`, body), "Đã tải PDF.");
            }} />
          </>
        ) : null}
        {score?.boardNote ? <p className="mt-1 text-muted-foreground">Ghi chú ban chấm: {score.boardNote}</p> : null}
      </td>
      <td className="p-2 text-center">{score?.boardScore ?? "—"}</td>
    </tr>
  );
}

const SIGNED_KINDS = [
  { kind: "MEETING_MINUTES", label: "Biên bản họp đã ký số" },
  { kind: "AWARD_LIST", label: "Danh sách khen thưởng đã ký số" },
  { kind: "ACHIEVEMENT_REPORT", label: "Báo cáo thành tích đã ký số" }
] as const;

function SignedUpload({
  label,
  kind,
  files,
  assessmentId,
  onAct
}: {
  label: string;
  kind: string;
  files: EmulationDossierFileDto[];
  assessmentId: string;
  onAct: (action: () => Promise<unknown>, success: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const latest = files[files.length - 1];
  return (
    <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
      {latest ? <CircleCheck className="size-5 shrink-0 text-primary" /> : <FileText className="size-5 shrink-0 text-muted-foreground" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        {latest ? (
          <a href={latest.fileUrl} target="_blank" rel="noreferrer" className="block truncate text-xs text-primary hover:underline">
            {latest.fileName}
          </a>
        ) : (
          <p className="text-xs text-muted-foreground">Chưa tải tệp</p>
        )}
      </div>
      <label className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <Upload className="size-4" />
        {busy ? "Đang tải..." : latest ? "Tải tệp khác" : "Chọn tệp PDF"}
        <input
          type="file"
          accept="application/pdf"
          className="sr-only"
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            const body = new FormData();
            body.set("kind", kind);
            body.set("digitallySigned", "true");
            body.set("file", file);
            setBusy(true);
            void onAct(() => apiFetchUpload(`/me/emulation/assessments/${assessmentId}/dossier`, body), "Đã tải hồ sơ ký số.").finally(() => {
              setBusy(false);
              input.value = "";
            });
          }}
        />
      </label>
    </div>
  );
}
