"use client";

import {
  AlertTriangle,
  ArrowUpDown,
  Columns3,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { collectApi } from "@/core/collect/api";
import type {
  CollectPlanField,
  CollectRecord,
  CollectRecordsPage,
  CollectSource,
  ExportFormat,
} from "@/core/collect/types";

import { CollectStatusPill, formatCollectValue } from "./collect-shell";

interface CollectResultsPanelProps {
  collectionId: string;
  recordsPage: CollectRecordsPage;
  sources: CollectSource[];
  planFields: CollectPlanField[];
  query: {
    q: string;
    verification: string;
    location: string;
    sort_by: string;
    sort_dir: string;
    page: number;
    page_size: number;
  };
  loading: boolean;
  onQueryChange: (patch: Partial<CollectResultsPanelProps["query"]>) => void;
  onRecordUpdated: (record: CollectRecord) => void;
  onRetryFailedSources: () => Promise<void>;
  onAskAboutRecord: (recordName: string) => void;
  selectedRecordIdFromChat?: string | null;
  onClearChatSelectedRecord?: () => void;
}

export function CollectResultsPanel({
  collectionId,
  recordsPage,
  sources,
  planFields,
  query,
  loading,
  onQueryChange,
  onRecordUpdated,
  onRetryFailedSources,
  onAskAboutRecord,
  selectedRecordIdFromChat,
  onClearChatSelectedRecord,
}: CollectResultsPanelProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [visibleDynamicCols, setVisibleDynamicCols] = useState<string[]>(() =>
    planFields.slice(0, 4).map((f) => f.name),
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const [showFailedSources, setShowFailedSources] = useState(false);

  const [detailRecord, setDetailRecord] = useState<CollectRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<ExportFormat | null>(null);
  const [retryingSources, setRetryingSources] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const failedSources = useMemo(
    () => sources.filter((s) => s.status === "failed"),
    [sources],
  );

  const dynamicFieldDefs = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of planFields) {
      map.set(f.name, f.label);
    }
    for (const rec of recordsPage.items) {
      for (const f of rec.fields ?? []) {
        if (!map.has(f.field_name)) {
          map.set(f.field_name, f.field_label || f.field_name);
        }
      }
    }
    return Array.from(map.entries()).map(([name, label]) => ({ name, label }));
  }, [planFields, recordsPage.items]);

  const activeDynamicCols = useMemo(() => {
    if (visibleDynamicCols.length > 0) return visibleDynamicCols;
    return dynamicFieldDefs.slice(0, 3).map((d) => d.name);
  }, [visibleDynamicCols, dynamicFieldDefs]);

  const verifiedCount = useMemo(
    () =>
      recordsPage.items.filter((r) => r.verification_status === "verified")
        .length,
    [recordsPage.items],
  );
  const conflictingCount = useMemo(
    () =>
      recordsPage.items.filter(
        (r) =>
          r.verification_status === "conflicting" ||
          r.verification_status === "partially_verified",
      ).length,
    [recordsPage.items],
  );
  const avgConfidence = useMemo(() => {
    if (recordsPage.items.length === 0) return 0;
    const sum = recordsPage.items.reduce(
      (acc, r) => acc + Number(r.confidence_score ?? 0),
      0,
    );
    return Math.round((sum / recordsPage.items.length) * 100);
  }, [recordsPage.items]);

  const openDetail = async (recordId: string) => {
    setDetailLoading(true);
    setActionError(null);
    try {
      const res = await collectApi.getRecordDetail(recordId);
      setDetailRecord(res.record);
      setNotesDraft(res.record.notes ?? "");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to load record",
      );
    } finally {
      setDetailLoading(false);
    }
  };

  if (
    selectedRecordIdFromChat &&
    !detailLoading &&
    detailRecord?.id !== selectedRecordIdFromChat
  ) {
    void openDetail(selectedRecordIdFromChat);
    onClearChatSelectedRecord?.();
  }

  const handleSaveNotes = async () => {
    if (!detailRecord) return;
    setSavingNotes(true);
    setActionError(null);
    try {
      const res = await collectApi.updateRecordNotes(
        detailRecord.id,
        notesDraft,
      );
      setDetailRecord(res.record);
      onRecordUpdated(res.record);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to save notes",
      );
    } finally {
      setSavingNotes(false);
    }
  };

  const handleExport = async (fmt: ExportFormat) => {
    setExportingFmt(fmt);
    setActionError(null);
    try {
      const res = await collectApi.createExport(collectionId, {
        format: fmt,
        record_ids: selectedIds.length > 0 ? selectedIds : null,
      });
      await collectApi.downloadExportFile(
        res.download_url,
        res.export.filename,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExportingFmt(null);
    }
  };

  const toggleAllVisible = () => {
    const visibleIds = recordsPage.items.map((r) => r.id);
    const allSelected =
      visibleIds.length > 0 &&
      visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const totalPages = Math.max(
    1,
    Math.ceil(recordsPage.total / Math.max(1, recordsPage.page_size)),
  );

  return (
    <div className="flex flex-col gap-4">
      {actionError && (
        <div className="flex items-center justify-between rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          <span>{actionError}</span>
          <button
            type="button"
            className="text-red-200 underline"
            onClick={() => setActionError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Insights Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-3.5">
          <div className="text-[11px] tracking-wider text-zinc-500 uppercase">
            Total Records
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-white">
            {recordsPage.total}
          </div>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-3.5">
          <div className="text-[11px] tracking-wider text-zinc-500 uppercase">
            Verified (Page)
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-emerald-400">
            {verifiedCount}
          </div>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-3.5">
          <div className="text-[11px] tracking-wider text-zinc-500 uppercase">
            Partial / Conflicts
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-amber-400">
            {conflictingCount}
          </div>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-3.5">
          <div className="text-[11px] tracking-wider text-zinc-500 uppercase">
            Avg Confidence
          </div>
          <div className="mt-1 font-mono text-xl font-semibold text-zinc-100">
            {avgConfidence}%
          </div>
        </div>
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-3.5">
          <div className="text-[11px] tracking-wider text-zinc-500 uppercase">
            Failed Sources
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="font-mono text-xl font-semibold text-red-400">
              {failedSources.length}
            </span>
            {failedSources.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFailedSources((v) => !v)}
                className="text-[11px] text-zinc-300 underline hover:text-white"
              >
                {showFailedSources ? "Hide" : "Inspect"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Failed Sources Explorer */}
      {showFailedSources && failedSources.length > 0 && (
        <div className="rounded-lg border border-red-500/20 bg-[#101114] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-red-300">
              <XCircle className="h-4 w-4" />
              Failed Sources ({failedSources.length})
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={retryingSources}
              onClick={async () => {
                setRetryingSources(true);
                try {
                  await onRetryFailedSources();
                } finally {
                  setRetryingSources(false);
                }
              }}
              className="h-7 border-white/12 bg-white/[0.04] text-xs"
            >
              {retryingSources ? (
                <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3 w-3" />
              )}
              Retry Failed Sources
            </Button>
          </div>
          <div className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
            {failedSources.map((src) => (
              <div
                key={src.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/[0.06] bg-black/40 px-3 py-2"
              >
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="max-w-lg truncate text-zinc-200 underline hover:text-white"
                >
                  {src.url}
                </a>
                <span className="font-mono text-[11px] text-red-400">
                  {src.error ?? `HTTP ${src.http_status ?? "error"}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search, Filter, Column Picker & Quick Export Toolbar */}
      <div className="flex flex-col gap-3 rounded-lg border border-white/[0.08] bg-[#101114] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-500" />
            <Input
              value={query.q}
              onChange={(e) => onQueryChange({ q: e.target.value, page: 1 })}
              placeholder="Search extracted records, summaries, fields..."
              className="h-8 border-white/10 bg-[#08090a] pl-8 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <Input
            value={query.location}
            onChange={(e) =>
              onQueryChange({ location: e.target.value, page: 1 })
            }
            placeholder="Location filter..."
            className="h-8 w-full border-white/10 bg-[#08090a] text-xs text-zinc-100 placeholder:text-zinc-500 sm:w-[140px]"
          />

          <Select
            value={query.verification || "all"}
            onValueChange={(v) =>
              onQueryChange({
                verification: v === "all" ? "" : v,
                page: 1,
              })
            }
          >
            <SelectTrigger className="h-8 w-full border-white/10 bg-[#08090a] text-xs sm:w-[145px]">
              <Filter className="mr-1.5 h-3 w-3 text-zinc-400" />
              <SelectValue placeholder="Verification" />
            </SelectTrigger>
            <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="verified">Verified</SelectItem>
              <SelectItem value="partially_verified">
                Partially Verified
              </SelectItem>
              <SelectItem value="conflicting">Conflicting</SelectItem>
              <SelectItem value="unverified">Unverified</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={`${query.sort_by}:${query.sort_dir}`}
            onValueChange={(v) => {
              const [sb, sd] = v.split(":");
              onQueryChange({
                sort_by: sb ?? "created_at",
                sort_dir: sd ?? "desc",
                page: 1,
              });
            }}
          >
            <SelectTrigger className="h-8 w-full border-white/10 bg-[#08090a] text-xs sm:w-[165px]">
              <ArrowUpDown className="mr-1.5 h-3 w-3 text-zinc-400" />
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
              <SelectItem value="created_at:desc">Newest First</SelectItem>
              <SelectItem value="confidence_score:desc">
                Highest Confidence
              </SelectItem>
              <SelectItem value="primary_name:asc">Name (A-Z)</SelectItem>
              <SelectItem value="location:asc">Location (A-Z)</SelectItem>
            </SelectContent>
          </Select>

          <div className="relative">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowColPicker((v) => !v)}
              className="h-8 border-white/10 bg-[#08090a] text-xs text-zinc-200"
            >
              <Columns3 className="mr-1.5 h-3.5 w-3.5" />
              Columns
            </Button>
            {showColPicker && (
              <div className="absolute top-10 right-0 z-20 w-56 rounded-lg border border-white/12 bg-[#141519] p-3 shadow-xl">
                <div className="mb-2 text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                  Extracted Columns
                </div>
                <div className="max-h-56 space-y-1.5 overflow-y-auto">
                  {dynamicFieldDefs.map((col) => {
                    const checked = activeDynamicCols.includes(col.name);
                    return (
                      <label
                        key={col.name}
                        className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setVisibleDynamicCols((prev) => {
                              const base =
                                prev.length > 0 ? prev : activeDynamicCols;
                              return base.includes(col.name)
                                ? base.filter((x) => x !== col.name)
                                : [...base, col.name];
                            });
                          }}
                          className="accent-white"
                        />
                        <span className="truncate">{col.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs">
          <div className="text-zinc-400">
            {selectedIds.length > 0 ? (
              <span>
                <strong className="text-white">{selectedIds.length}</strong>{" "}
                selected —{" "}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="underline hover:text-white"
                >
                  Clear
                </button>
              </span>
            ) : (
              <span>
                Click any row to inspect verification evidence & sources.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["xlsx", "csv", "pdf", "docx"] as ExportFormat[]).map((fmt) => (
              <Button
                key={fmt}
                size="sm"
                variant="outline"
                disabled={exportingFmt !== null || recordsPage.total === 0}
                onClick={() => void handleExport(fmt)}
                className="h-7 border-white/10 bg-[#08090a] px-2.5 font-mono text-[11px] text-zinc-200 uppercase hover:bg-white/[0.08]"
              >
                {exportingFmt === fmt ? (
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                ) : (
                  <Download className="mr-1 h-3 w-3" />
                )}
                {selectedIds.length > 0 ? `Selected ${fmt}` : fmt}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* Records Data Table */}
      <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#101114]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02] text-[11px] tracking-wider text-zinc-400 uppercase">
                <th className="w-9 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all visible records"
                    checked={
                      recordsPage.items.length > 0 &&
                      recordsPage.items.every((r) => selectedIds.includes(r.id))
                    }
                    onChange={toggleAllVisible}
                    className="accent-white"
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">Entity / Title</th>
                <th className="px-3 py-2.5 font-medium">Location</th>
                <th className="px-3 py-2.5 font-medium">Website</th>
                {activeDynamicCols.map((colName) => {
                  const label =
                    dynamicFieldDefs.find((d) => d.name === colName)?.label ??
                    colName;
                  return (
                    <th key={colName} className="px-3 py-2.5 font-medium">
                      {label}
                    </th>
                  );
                })}
                <th className="px-3 py-2.5 font-medium">Verification</th>
                <th className="px-3 py-2.5 font-medium">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading && recordsPage.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6 + activeDynamicCols.length}
                    className="px-4 py-12 text-center text-zinc-400"
                  >
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    Loading extracted records...
                  </td>
                </tr>
              ) : recordsPage.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6 + activeDynamicCols.length}
                    className="px-4 py-12 text-center text-zinc-400"
                  >
                    <FileSpreadsheet className="mx-auto mb-2 h-6 w-6 text-zinc-600" />
                    No records match your current query. Start research from
                    Workspace or adjust filters.
                  </td>
                </tr>
              ) : (
                recordsPage.items.map((rec) => {
                  const fieldMap = rec.field_map ?? {};
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => void openDetail(rec.id)}
                      className="cursor-pointer transition-colors hover:bg-white/[0.03]"
                    >
                      <td
                        className="px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${rec.primary_name}`}
                          checked={selectedIds.includes(rec.id)}
                          onChange={() => toggleOne(rec.id)}
                          className="accent-white"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-medium text-white">
                        <div className="max-w-[240px] truncate">
                          {rec.primary_name}
                        </div>
                        {rec.category && (
                          <div className="text-[11px] text-zinc-500">
                            {rec.category}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[140px] truncate px-3 py-2.5 text-zinc-300">
                        {rec.location || "—"}
                      </td>
                      <td
                        className="max-w-[170px] truncate px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {rec.website_url ? (
                          <a
                            href={rec.website_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-zinc-300 underline hover:text-white"
                          >
                            <span className="truncate">
                              {rec.website_url.replace(/^https?:\/\//, "")}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                      {activeDynamicCols.map((colName) => {
                        const text = formatCollectValue(fieldMap[colName], "—");
                        return (
                          <td
                            key={colName}
                            className="max-w-[200px] truncate px-3 py-2.5 text-zinc-300"
                            title={text}
                          >
                            {text}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5">
                        <CollectStatusPill status={rec.verification_status} />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-zinc-200">
                        {Math.round((rec.confidence_score ?? 0) * 100)}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5 text-xs text-zinc-400">
          <span>
            Showing page <strong className="text-white">{query.page}</strong> of{" "}
            <strong className="text-white">{totalPages}</strong> (
            {recordsPage.total} total)
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={query.page <= 1}
              onClick={() =>
                onQueryChange({ page: Math.max(1, query.page - 1) })
              }
              className="h-7 border-white/10 bg-[#08090a] text-xs"
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={query.page >= totalPages}
              onClick={() =>
                onQueryChange({ page: Math.min(totalPages, query.page + 1) })
              }
              className="h-7 border-white/10 bg-[#08090a] text-xs"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {/* Record Details & Verification Evidence Drawer/Modal */}
      <Dialog
        open={detailRecord !== null || detailLoading}
        onOpenChange={(open) => {
          if (!open) setDetailRecord(null);
        }}
      >
        <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto border-white/12 bg-[#0d0e11] text-zinc-100">
          {detailLoading && !detailRecord ? (
            <div className="flex items-center justify-center py-12 text-xs text-zinc-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading verification evidence...
            </div>
          ) : detailRecord ? (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                  <DialogTitle className="text-base font-semibold text-white">
                    {detailRecord.primary_name}
                  </DialogTitle>
                  <div className="flex items-center gap-2">
                    <CollectStatusPill
                      status={detailRecord.verification_status}
                    />
                    <Badge
                      variant="outline"
                      className="border-white/12 font-mono text-[11px] text-zinc-200"
                    >
                      {Math.round((detailRecord.confidence_score ?? 0) * 100)}%
                      confidence
                    </Badge>
                  </div>
                </div>
                <DialogDescription className="text-xs text-zinc-400">
                  {detailRecord.category && `${detailRecord.category} · `}
                  {detailRecord.location || "Location unspecified"}
                  {detailRecord.website_url && (
                    <>
                      {" · "}
                      <a
                        href={detailRecord.website_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-zinc-200 underline hover:text-white"
                      >
                        {detailRecord.website_url}
                      </a>
                    </>
                  )}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-2 space-y-5 text-xs">
                {/* Verification Breakdown */}
                <div className="rounded-lg border border-white/[0.08] bg-[#14151a] p-3.5">
                  <div className="mb-1.5 flex items-center gap-2 font-medium text-white">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    Cross-Source Verification Assessment
                  </div>
                  <p className="leading-relaxed text-zinc-300">
                    {detailRecord.verification_detail?.explanation ??
                      (detailRecord.verification_summary ||
                        "Fields are evaluated against official domain provenance and cross-source corroboration.")}
                  </p>
                  {detailRecord.verification_detail && (
                    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-zinc-400">
                      <span>
                        Verified fields:{" "}
                        <strong className="text-white">
                          {
                            detailRecord.verification_detail
                              .verified_fields_count
                          }
                          /{detailRecord.verification_detail.total_fields_count}
                        </strong>
                      </span>
                      {detailRecord.missing_fields_json.length > 0 && (
                        <span>
                          Missing:{" "}
                          <span className="text-amber-300">
                            {detailRecord.missing_fields_json.join(", ")}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                  {(detailRecord.verification_detail?.conflicts_json?.length ??
                    0) > 0 && (
                    <div className="mt-2.5 rounded border border-amber-500/25 bg-amber-500/10 p-2.5 text-amber-200">
                      <div className="mb-1 flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Conflicting Field Signals Detected
                      </div>
                      <ul className="list-inside list-disc space-y-0.5 text-[11px]">
                        {detailRecord.verification_detail?.conflicts_json.map(
                          (c, idx) => (
                            <li key={idx}>{JSON.stringify(c)}</li>
                          ),
                        )}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Extracted Fields & Provenance Excerpts */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                    Extracted Fields & Supporting Evidence (
                    {detailRecord.fields.length})
                  </div>
                  {detailRecord.fields.map((f) => {
                    const valText = formatCollectValue(f.value, "—");
                    return (
                      <div
                        key={f.id}
                        className="rounded-lg border border-white/[0.08] bg-[#121318] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-zinc-200">
                            {f.field_label}
                          </span>
                          <CollectStatusPill status={f.verification_status} />
                        </div>
                        <div className="mt-1.5 text-sm text-white">
                          {valText}
                        </div>
                        {f.evidence_excerpt && (
                          <blockquote className="mt-2 border-l-2 border-white/15 pl-2.5 text-[11px] text-zinc-400 italic">
                            “{f.evidence_excerpt}”
                          </blockquote>
                        )}
                        {f.source_url && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400">
                            <span>Source:</span>
                            <a
                              href={f.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 truncate text-zinc-200 underline hover:text-white"
                            >
                              {f.source_title || f.source_url}
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Persistent Notes + Ask AI */}
                <div className="rounded-lg border border-white/[0.08] bg-[#121318] p-3.5">
                  <label className="mb-1.5 block text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                    Analyst Notes
                  </label>
                  <Textarea
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Add review notes, verification comments, or follow-up markers..."
                    rows={3}
                    className="border-white/10 bg-[#08090a] text-xs text-zinc-100"
                  />
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onAskAboutRecord(detailRecord.primary_name);
                        setDetailRecord(null);
                      }}
                      className="h-8 border-white/12 bg-white/[0.04] text-xs"
                    >
                      Ask Collect About This Record
                    </Button>
                    <Button
                      size="sm"
                      disabled={savingNotes}
                      onClick={() => void handleSaveNotes()}
                      className="h-8 bg-white text-xs text-black hover:bg-zinc-200"
                    >
                      {savingNotes && (
                        <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                      )}
                      Save Notes
                    </Button>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
