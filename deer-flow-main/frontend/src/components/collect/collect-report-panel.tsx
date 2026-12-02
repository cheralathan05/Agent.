"use client";

import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Send,
  Sparkles,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { collectApi } from "@/core/collect/api";
import type {
  CollectExport,
  CollectReport,
  ExportFormat,
} from "@/core/collect/types";

import { formatCollectValue } from "./collect-shell";

interface CollectReportPanelProps {
  collectionId: string;
  reports: CollectReport[];
  exportsList: CollectExport[];
  recordsCount: number;
  onRefreshBundle: () => Promise<void>;
}

const REFINEMENT_PRESETS = [
  "Make the summary shorter",
  "Add a comparison table",
  "Include all sources",
  "Highlight the top 5 findings",
  "Include limitations",
];

export function CollectReportPanel({
  collectionId,
  reports,
  exportsList,
  recordsCount,
  onRefreshBundle,
}: CollectReportPanelProps) {
  const [summaryLength, setSummaryLength] = useState<
    "short" | "standard" | "detailed"
  >("standard");
  const [includeComparison, setIncludeComparison] = useState(true);
  const [includeSources, setIncludeSources] = useState(true);
  const [includeLimitations, setIncludeLimitations] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [refineInput, setRefineInput] = useState("");
  const [refining, setRefining] = useState(false);
  const [viewMarkdown, setViewMarkdown] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  const latestReport = reports[0] ?? null;
  const rJson = latestReport?.report_json ?? {};

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      await collectApi.generateReport(collectionId, {
        summary_length: summaryLength,
        include_comparison: includeComparison,
        include_sources: includeSources,
        include_limitations: includeLimitations,
      });
      await onRefreshBundle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate report",
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleRefine = async (instruction?: string) => {
    const text = (instruction ?? refineInput).trim();
    if (!latestReport || !text) return;
    setRefining(true);
    setError(null);
    try {
      await collectApi.refineReport(latestReport.id, text);
      if (!instruction) setRefineInput("");
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refine report");
    } finally {
      setRefining(false);
    }
  };

  const handleExport = async (fmt: ExportFormat) => {
    setExportingFmt(fmt);
    setError(null);
    try {
      const res = await collectApi.createExport(collectionId, {
        format: fmt,
        report_id: latestReport?.id ?? null,
      });
      await collectApi.downloadExportFile(
        res.download_url,
        res.export.filename,
      );
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExportingFmt(null);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!latestReport) return;
    await navigator.clipboard.writeText(latestReport.markdown_body);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };

  const mainFindings = Array.isArray(rJson.main_findings)
    ? (rJson.main_findings as string[])
    : [];
  const comparisons = Array.isArray(rJson.comparisons)
    ? (rJson.comparisons as Array<Record<string, unknown>>)
    : [];
  const detailedResults = Array.isArray(rJson.detailed_results)
    ? (rJson.detailed_results as Array<Record<string, unknown>>)
    : [];
  const sourcesBlock = Array.isArray(rJson.sources)
    ? (rJson.sources as Array<Record<string, unknown>>)
    : [];
  const limitations = Array.isArray(rJson.limitations)
    ? (rJson.limitations as string[])
    : [];
  const references = Array.isArray(rJson.references)
    ? (rJson.references as string[])
    : [];
  const verStats = (rJson.verification_results ?? {}) as Record<string, number>;
  const missingMap = (rJson.missing_information ?? {}) as Record<
    string,
    number
  >;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="flex items-center justify-between rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Report Configuration & Generation Toolbar */}
      <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileText className="h-4 w-4 text-zinc-400" />
              Report Workspace & Exports
              {latestReport && (
                <Badge
                  variant="outline"
                  className="border-white/12 font-mono text-[10px] text-zinc-300"
                >
                  v{latestReport.version}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Generate grounded multi-section intelligence reports directly from{" "}
              <strong className="text-white">{recordsCount}</strong> collected
              records and export to Excel, PDF, Word, CSV, or JSON.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["xlsx", "pdf", "docx", "csv", "json"] as ExportFormat[]).map(
              (fmt) => (
                <Button
                  key={fmt}
                  size="sm"
                  variant="outline"
                  disabled={exportingFmt !== null || recordsCount === 0}
                  onClick={() => void handleExport(fmt)}
                  className="h-8 border-white/12 bg-[#08090a] px-2.5 font-mono text-[11px] text-zinc-200 uppercase hover:bg-white/[0.08]"
                >
                  {exportingFmt === fmt ? (
                    <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                  ) : (
                    <Download className="mr-1.5 h-3 w-3" />
                  )}
                  {fmt}
                </Button>
              ),
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-white/[0.06] pt-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-zinc-400">Summary:</span>
            <Select
              value={summaryLength}
              onValueChange={(v) =>
                setSummaryLength(v as "short" | "standard" | "detailed")
              }
            >
              <SelectTrigger className="h-8 w-[125px] border-white/10 bg-[#08090a] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                <SelectItem value="short">Short</SelectItem>
                <SelectItem value="standard">Standard</SelectItem>
                <SelectItem value="detailed">Detailed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 text-zinc-300">
            <input
              type="checkbox"
              checked={includeComparison}
              onChange={(e) => setIncludeComparison(e.target.checked)}
              className="accent-white"
            />
            Comparison Table
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-zinc-300">
            <input
              type="checkbox"
              checked={includeSources}
              onChange={(e) => setIncludeSources(e.target.checked)}
              className="accent-white"
            />
            Source Appendix
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-zinc-300">
            <input
              type="checkbox"
              checked={includeLimitations}
              onChange={(e) => setIncludeLimitations(e.target.checked)}
              className="accent-white"
            />
            Limitations
          </label>

          <Button
            size="sm"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className="ml-auto h-8 bg-white text-xs text-black hover:bg-zinc-200"
          >
            {generating ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
            )}
            {latestReport ? "Regenerate Report" : "Generate Report"}
          </Button>
        </div>
      </div>

      {/* Conversational Report Refinement */}
      {latestReport && (
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-white">
              Conversational Report Refinement
            </span>
            <div className="flex flex-wrap gap-1.5">
              {REFINEMENT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={refining}
                  onClick={() => void handleRefine(preset)}
                  className="rounded border border-white/10 bg-[#08090a] px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <Input
              value={refineInput}
              onChange={(e) => setRefineInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleRefine();
                }
              }}
              placeholder="Tell Collect how to adjust this report (e.g. 'Make the summary shorter')..."
              className="h-9 border-white/10 bg-[#08090a] text-xs text-zinc-100 placeholder:text-zinc-500"
            />
            <Button
              size="sm"
              disabled={refining || !refineInput.trim()}
              onClick={() => void handleRefine()}
              className="h-9 bg-white px-4 text-xs text-black hover:bg-zinc-200"
            >
              {refining ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <>
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  Refine
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Report Preview */}
      {!latestReport ? (
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] px-6 py-12 text-center text-xs text-zinc-400">
          No report generated yet. Click <strong>Generate Report</strong> above
          or ask Collect in Workspace to generate a report.
        </div>
      ) : (
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                {latestReport.title}
              </h2>
              <div className="mt-1 text-[11px] text-zinc-500">
                Version {latestReport.version} · Generated{" "}
                {new Date(latestReport.created_at).toLocaleString()}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setViewMarkdown((v) => !v)}
                className="h-8 border-white/12 bg-[#08090a] text-xs"
              >
                {viewMarkdown ? "Structured View" : "Markdown Source"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCopyMarkdown()}
                className="h-8 border-white/12 bg-[#08090a] text-xs"
              >
                {copiedMd ? (
                  <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                )}
                {copiedMd ? "Copied" : "Copy MD"}
              </Button>
            </div>
          </div>

          {viewMarkdown ? (
            <pre className="max-h-[600px] overflow-auto rounded-md border border-white/[0.06] bg-[#08090a] p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-zinc-300">
              {latestReport.markdown_body}
            </pre>
          ) : (
            <div className="space-y-6 text-xs leading-relaxed text-zinc-300">
              <section>
                <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                  1. Research Objective
                </h3>
                <p className="text-zinc-100">
                  {formatCollectValue(rJson.objective)}
                </p>
              </section>

              <section>
                <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                  2. Executive Summary
                </h3>
                <p className="rounded-md border border-white/[0.06] bg-[#090a0c] p-3.5 text-zinc-100">
                  {formatCollectValue(rJson.executive_summary)}
                </p>
              </section>

              <div className="grid gap-4 sm:grid-cols-2">
                <section className="rounded-md border border-white/[0.06] bg-[#090a0c] p-3.5">
                  <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    3. Scope
                  </h3>
                  <pre className="font-mono text-[11px] whitespace-pre-wrap text-zinc-300">
                    {JSON.stringify(rJson.scope ?? {}, null, 2)}
                  </pre>
                </section>
                <section className="rounded-md border border-white/[0.06] bg-[#090a0c] p-3.5">
                  <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    4. Methodology
                  </h3>
                  <p>{formatCollectValue(rJson.methodology)}</p>
                </section>
              </div>

              <section>
                <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                  5. Main Findings
                </h3>
                <ul className="list-inside list-disc space-y-1 text-zinc-200">
                  {mainFindings.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </section>

              <section>
                <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                  6. Verification Results & Coverage
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {Object.entries(verStats).map(([k, v]) => (
                    <div
                      key={k}
                      className="rounded border border-white/[0.06] bg-[#090a0c] px-3 py-2"
                    >
                      <div className="text-[10px] text-zinc-500 uppercase">
                        {k.replace(/_/g, " ")}
                      </div>
                      <div className="font-mono text-base font-semibold text-white">
                        {v}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {comparisons.length > 0 && (
                <section>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    7. Comparison Matrix ({comparisons.length})
                  </h3>
                  <div className="overflow-x-auto rounded border border-white/[0.06]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-white/[0.06] bg-white/[0.02] text-[11px] text-zinc-400">
                        <tr>
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">Location</th>
                          <th className="px-3 py-2">Website</th>
                          <th className="px-3 py-2">Verification</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {comparisons.map((row, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-medium text-white">
                              {formatCollectValue(row.name)}
                            </td>
                            <td className="px-3 py-2 text-zinc-300">
                              {formatCollectValue(row.location, "—")}
                            </td>
                            <td className="max-w-[200px] truncate px-3 py-2 text-zinc-300">
                              {formatCollectValue(row.website, "—")}
                            </td>
                            <td className="px-3 py-2 text-zinc-300">
                              {formatCollectValue(row.verification)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <section>
                <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                  8. Detailed Extracted Records ({detailedResults.length})
                </h3>
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {detailedResults.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded border border-white/[0.06] bg-[#090a0c] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-white">
                        <span>{formatCollectValue(item.name)}</span>
                        <span className="font-mono text-[11px] text-zinc-400">
                          {formatCollectValue(item.verification_status)}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-400">
                        {formatCollectValue(item.location)}
                        {item.website
                          ? ` · ${formatCollectValue(item.website)}`
                          : ""}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {Object.keys(missingMap).length > 0 && (
                <section>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    9. Missing Information Gaps
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(missingMap).map(([field, count]) => (
                      <Badge
                        key={field}
                        variant="outline"
                        className="border-amber-500/25 bg-amber-500/10 text-xs text-amber-300"
                      >
                        {field}: {count} record(s)
                      </Badge>
                    ))}
                  </div>
                </section>
              )}

              {limitations.length > 0 && (
                <section>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    10. Limitations & Transparency Notes
                  </h3>
                  <ul className="list-inside list-disc space-y-1 text-zinc-300">
                    {limitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </section>
              )}

              {sourcesBlock.length > 0 && (
                <section>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    11. Source Discovery Log ({sourcesBlock.length})
                  </h3>
                  <div className="max-h-48 space-y-1 overflow-y-auto text-[11px]">
                    {sourcesBlock.map((s, idx) => (
                      <div key={idx} className="truncate text-zinc-400">
                        [{formatCollectValue(s.status)}]{" "}
                        {formatCollectValue(s.title)} —{" "}
                        {formatCollectValue(s.url)}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {references.length > 0 && (
                <section>
                  <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                    12. Verified References ({references.length})
                  </h3>
                  <ul className="max-h-40 space-y-1 overflow-y-auto text-[11px]">
                    {references.map((url, idx) => (
                      <li key={idx} className="truncate">
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-zinc-300 underline hover:text-white"
                        >
                          {url}
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Export History */}
      <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
        <div className="mb-3 text-xs font-medium text-white">
          Generated Downloads ({exportsList.length})
        </div>
        {exportsList.length === 0 ? (
          <div className="py-4 text-center text-xs text-zinc-500">
            No exports generated yet. Click XLSX, PDF, DOCX, CSV, or JSON above
            to download.
          </div>
        ) : (
          <div className="space-y-2">
            {exportsList.map((exp) => (
              <div
                key={exp.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.06] bg-[#090a0c] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <Badge
                    variant="outline"
                    className="border-white/12 font-mono text-[10px] text-zinc-200 uppercase"
                  >
                    {exp.format}
                  </Badge>
                  <span className="font-medium text-zinc-100">
                    {exp.filename}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {exp.record_count} records ·{" "}
                    {Math.max(1, Math.round(exp.size_bytes / 1024))} KB
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void collectApi.downloadExportFile(
                      `/api/collect/exports/${exp.id}/download`,
                      exp.filename,
                    )
                  }
                  className="h-7 border-white/12 bg-white/[0.04] text-xs"
                >
                  <Download className="mr-1.5 h-3 w-3" />
                  Download
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
