import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useList } from "@refinedev/core";
import type { EmulationCampaignDto, EmulationCampaignKind } from "@congdoan/types";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { ApiError, apiFetch } from "../../lib/api-client";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Nháp",
  OPEN: "Đang mở",
  CLOSED: "Đã đóng",
  FINALIZED: "Đã chốt"
};

const KIND_LABEL: Record<string, string> = {
  ANNUAL: "Tổng kết năm",
  CREATIVE_LABOR: "Bằng Lao động sáng tạo",
  THEMATIC: "Chuyên đề",
  MEDAL: "Kỷ niệm chương"
};

export function EmulationCampaignList() {
  const navigate = useNavigate();
  const { data, isLoading, refetch } = useList<EmulationCampaignDto>({ resource: "emulation-campaigns" });
  const [year, setYear] = useState(new Date().getFullYear());
  const [name, setName] = useState("");
  const [kind, setKind] = useState<EmulationCampaignKind>("ANNUAL");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const campaigns = data?.data ?? [];

  async function createCampaign() {
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<EmulationCampaignDto>("/admin/emulation/campaigns", {
        method: "POST",
        body: { year, name: name.trim() || `Thi đua khen thưởng năm ${year}`, kind }
      });
      await refetch();
      navigate(`/emulation-campaigns/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không tạo được đợt thi đua.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Thi đua khen thưởng</h1>
        <p className="text-muted-foreground">Tổng cộng {campaigns.length} đợt.</p>
      </div>

      <form
        className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          void createCampaign();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          Năm
          <input className="rounded-md border px-3 py-2" type="number" value={year} onChange={(event) => setYear(Number(event.target.value))} />
        </label>
        <label className="flex flex-col gap-1 text-sm md:col-span-2">
          Tên đợt
          <input className="rounded-md border px-3 py-2" value={name} onChange={(event) => setName(event.target.value)} placeholder="Tổng kết hoạt động công đoàn" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Loại
          <select className="rounded-md border px-3 py-2" value={kind} onChange={(event) => setKind(event.target.value as EmulationCampaignKind)}>
            {Object.entries(KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <div className="md:col-span-4">
          <Button type="submit" disabled={saving}>{saving ? "Đang tạo..." : "Mở đợt mới"}</Button>
        </div>
        {error ? <p className="text-sm text-destructive md:col-span-4">{error}</p> : null}
      </form>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Đợt</TableHead>
              <TableHead>Loại</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Hồ sơ</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={5}><Skeleton className="h-6 w-full" /></TableCell>
              </TableRow>
            )}
            {!isLoading && campaigns.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Chưa có đợt thi đua.</TableCell>
              </TableRow>
            )}
            {campaigns.map((campaign) => (
              <TableRow key={campaign.id}>
                <TableCell className="font-medium">{campaign.year} — {campaign.name}</TableCell>
                <TableCell>{KIND_LABEL[campaign.kind] ?? campaign.kind}</TableCell>
                <TableCell><Badge variant={campaign.status === "OPEN" ? "default" : "secondary"}>{STATUS_LABEL[campaign.status] ?? campaign.status}</Badge></TableCell>
                <TableCell>{campaign.assessmentCount}</TableCell>
                <TableCell className="text-right">
                  <Button variant="outline" size="sm" onClick={() => navigate(`/emulation-campaigns/${campaign.id}`)}>Mở</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
