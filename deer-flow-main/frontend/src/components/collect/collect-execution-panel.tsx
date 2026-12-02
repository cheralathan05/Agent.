"use client";

import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Send,
  Square,
  XCircle,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { collectApi } from "@/core/collect/api";
import type {
  CollectAgentTask,
  CollectEvent,
  CollectJob,
  CollectSource,
} from "@/core/collect/types";
import { cn } from "@/lib/utils";

import { CollectStatusPill } from "./collect-shell";

interface CollectExecutionPanelProps {
  collectionId: string;
  job: CollectJob | null;
  agentTasks: CollectAgentTask[];
  sources: CollectSource[];
  events: CollectEvent[];
  onRefreshBundle: () => Promise<void>;
  onStartJob: () => Promise<void>;
  onOpenResults: () => void;
  onGenerateReport: () => Promise<void>;
}

const DEFAULT_STAGE_LABELS: Array<{
  key: string;
  label: string;
  agent: string;
}> = [
  {
    key: "understanding",
    label: "Understanding request",
    agent: "Intent Agent",
  },
  {
    key: "planning",
    label: "Preparing research plan",
    agent: "Planning Agent",
  },
  {
    key: "discovering",
    label: "Discovering sources",
    agent: "Discovery Agent",
  },
  {
    key: "reading",
    label: "Reading source content",
    agent: "Extraction Agent",
  },
  {
    key: "extracting",
    label: "Extracting information",
    agent: "Extraction Agent",
  },
  {
    key: "verifying",
    label: "Verifying findings",
    agent: "Verification Agent",
  },
  {
    key: "organizing",
    label: "Organizing records",
    agent: "Organization Agent",
  },
  { key: "reporting", label: "Generating report", agent: "Reporting Agent" },
];

export function CollectExecutionPanel({
  job,
  agentTasks,
  sources,
  events,
  onRefreshBundle,
  onStartJob,
  onOpenResults,
  onGenerateReport,
}: CollectExecutionPanelProps) {
  const [liveInput, setLiveInput] = useState("");
  const [sendingLive, setSendingLive] = useState(false);
  const [liveReply, setLiveReply] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    instruction: string;
    consequence: string;
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<
    "all" | "fetched" | "failed"
  >("all");

  const stages =
    job && job.stages_json.length > 0
      ? job.stages_json
      : DEFAULT_STAGE_LABELS.map((s) => ({
          ...s,
          status: "pending",
          detail: "",
        }));

  const completedStages = stages.filter((s) => s.status === "completed").length;
  const progressPct = job
    ? job.status === "completed"
      ? 100
      : Math.max(8, Math.round((completedStages / stages.length) * 100))
    : 0;

  const isRunning = job?.status === "running" || job?.status === "queued";
  const isPaused = job?.status === "paused";
  const failedSourcesCount = sources.filter(
    (s) => s.status === "failed",
  ).length;

  const runJobAction = async (name: string, fn: () => Promise<unknown>) => {
    setBusyAction(name);
    setError(null);
    try {
      await fn();
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${name}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendLiveInstruction = async (confirmed = false) => {
    const instr = confirmed
      ? (confirmState?.instruction ?? "")
      : liveInput.trim();
    if (!job || !instr) return;
    setSendingLive(true);
    setError(null);
    try {
      const res = await collectApi.sendLiveInstruction(
        job.id,
        instr,
        confirmed,
      );
      if (res.classification === "confirm_required" && !confirmed) {
        setConfirmState({
          instruction: instr,
          consequence:
            res.consequence ??
            "This change restarts discovery using the active specification.",
        });
      } else {
        setConfirmState(null);
        setLiveInput("");
        setLiveReply(res.reply);
        await onRefreshBundle();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to apply live instruction",
      );
    } finally {
      setSendingLive(false);
    }
  };

  const filteredSources =
    sourceFilter === "all"
      ? sources
      : sources.filter((s) => s.status === sourceFilter);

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

      {/* Control Header */}
      <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-semibold text-white">
                Autonomous Execution Pipeline
              </span>
              {job ? (
                <CollectStatusPill status={job.status} />
              ) : (
                <CollectStatusPill status="idle" />
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {job
                ? `${job.current_agent}: ${job.current_activity}`
                : "No research job has been started for this collection yet."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!job && (
              <Button
                size="sm"
                disabled={busyAction !== null}
                onClick={() => void runJobAction("start", onStartJob)}
                className="h-8 bg-white text-xs text-black hover:bg-zinc-200"
              >
                {busyAction === "start" ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                )}
                Start Research
              </Button>
            )}

            {job && isRunning && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() =>
                  void runJobAction("pause", () => collectApi.pauseJob(job.id))
                }
                className="h-8 border-white/12 bg-white/[0.04] text-xs"
              >
                <Pause className="mr-1.5 h-3.5 w-3.5" />
                Pause
              </Button>
            )}

            {job && isPaused && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() =>
                  void runJobAction("resume", () =>
                    collectApi.resumeJob(job.id),
                  )
                }
                className="h-8 border-white/12 bg-white/[0.04] text-xs"
              >
                <Play className="mr-1.5 h-3.5 w-3.5" />
                Resume
              </Button>
            )}

            {job && (isRunning || isPaused) && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() =>
                  void runJobAction("cancel", () =>
                    collectApi.cancelJob(job.id),
                  )
                }
                className="h-8 border-red-500/30 bg-red-500/10 text-xs text-red-300 hover:bg-red-500/20"
              >
                <Square className="mr-1.5 h-3 w-3" />
                Cancel
              </Button>
            )}

            {job && failedSourcesCount > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() =>
                  void runJobAction("retry", () =>
                    collectApi.retryFailedSources(job.id),
                  )
                }
                className="h-8 border-white/12 bg-white/[0.04] text-xs"
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Retry Failed ({failedSourcesCount})
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={onOpenResults}
              className="h-8 border-white/12 bg-white/[0.04] text-xs"
            >
              View Results
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busyAction !== null}
              onClick={() => void runJobAction("report", onGenerateReport)}
              className="h-8 border-white/12 bg-white/[0.04] text-xs"
            >
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              Generate Report
            </Button>
          </div>
        </div>

        {/* Progress Bar + Live Metrics */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-zinc-400">
            <span>Pipeline Progress</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className={cn(
                "h-full transition-all duration-300",
                job?.status === "failed"
                  ? "bg-red-500"
                  : job?.status === "completed"
                    ? "bg-emerald-400"
                    : "bg-white",
              )}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-6">
          {[
            {
              label: "Discovered",
              value: job?.sources_discovered ?? sources.length,
            },
            { label: "Processed", value: job?.sources_processed ?? 0 },
            { label: "Extracted", value: job?.records_extracted ?? 0 },
            { label: "Verified", value: job?.records_verified ?? 0 },
            { label: "Merged Dupes", value: job?.duplicates_detected ?? 0 },
            {
              label: "Failed Ops",
              value: job?.failed_operations ?? failedSourcesCount,
            },
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-md border border-white/[0.06] bg-[#090a0c] px-3 py-2"
            >
              <div className="text-[10px] tracking-wider text-zinc-500 uppercase">
                {m.label}
              </div>
              <div className="mt-0.5 font-mono text-base font-semibold text-white">
                {m.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Steering Box */}
      {job && (
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-white">
              Live Instruction Steering
            </span>
            <span className="text-[11px] text-zinc-500">
              Examples: “Focus on official sites only”, “Prioritize Chennai”,
              “Add LinkedIn pages”
            </span>
          </div>
          <div className="flex gap-2">
            <Input
              value={liveInput}
              onChange={(e) => setLiveInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendLiveInstruction(false);
                }
              }}
              placeholder="Steer active or completed pipeline in natural language..."
              className="h-9 border-white/10 bg-[#08090a] text-xs text-zinc-100 placeholder:text-zinc-500"
            />
            <Button
              size="sm"
              disabled={sendingLive || !liveInput.trim()}
              onClick={() => void handleSendLiveInstruction(false)}
              className="h-9 bg-white px-4 text-xs text-black hover:bg-zinc-200"
            >
              {sendingLive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <>
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  Apply
                </>
              )}
            </Button>
          </div>
          {liveReply && (
            <div className="mt-2.5 rounded border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-200">
              {liveReply}
            </div>
          )}
        </div>
      )}

      {/* 8-Stage Timeline + Agent Activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-medium text-white">
            <Activity className="h-4 w-4 text-zinc-400" />
            8-Stage Execution Timeline
          </div>
          <div className="space-y-2">
            {stages.map((st, idx) => (
              <div
                key={st.key}
                className="flex items-start justify-between gap-3 rounded-md border border-white/[0.06] bg-[#090a0c] px-3 py-2.5"
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5">
                    {st.status === "completed" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : st.status === "running" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                    ) : st.status === "failed" ? (
                      <XCircle className="h-4 w-4 text-red-400" />
                    ) : (
                      <Clock className="h-4 w-4 text-zinc-600" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-medium text-zinc-100">
                      {idx + 1}. {st.label}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {st.agent}
                      {st.detail ? ` · ${st.detail}` : ""}
                    </div>
                  </div>
                </div>
                <CollectStatusPill status={st.status} />
              </div>
            ))}
          </div>
        </div>

        {/* Agent Activity + Live SSE Event Log */}
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-medium text-white">
              <Bot className="h-4 w-4 text-zinc-400" />
              Agent Activity ({agentTasks.length})
            </div>
            {agentTasks.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">
                Agent tasks will appear once execution begins.
              </div>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {agentTasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-white/[0.06] bg-[#090a0c] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-100">
                        {t.agent_name}
                      </div>
                      <div className="truncate text-[11px] text-zinc-500">
                        {t.error ??
                          (Object.keys(t.output_json).length > 0
                            ? JSON.stringify(t.output_json)
                            : "Processing")}
                      </div>
                    </div>
                    <CollectStatusPill status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-white">
                Live Event Stream ({events.length})
              </span>
              <span className="font-mono text-[10px] text-zinc-500">SSE</span>
            </div>
            <div className="max-h-60 space-y-1.5 overflow-y-auto font-mono text-[11px]">
              {events.length === 0 ? (
                <div className="py-6 text-center font-sans text-xs text-zinc-500">
                  Waiting for execution events...
                </div>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded border border-white/[0.05] bg-[#090a0c] px-2.5 py-1.5 text-zinc-300"
                  >
                    <span className="text-zinc-500">
                      [{ev.agent_name || ev.event_type}]
                    </span>{" "}
                    {ev.message}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Source Discovery & Fetch Log */}
      <div className="rounded-lg border border-white/[0.08] bg-[#101114] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-white">
            <Globe className="h-4 w-4 text-zinc-400" />
            Discovered & Attached Sources ({sources.length})
          </div>
          <div className="flex items-center gap-1.5">
            {(["all", "fetched", "failed"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSourceFilter(tab)}
                className={cn(
                  "rounded px-2.5 py-1 text-[11px] capitalize transition-colors",
                  sourceFilter === tab
                    ? "bg-white text-black"
                    : "bg-white/[0.05] text-zinc-400 hover:text-white",
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        {filteredSources.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-500">
            No sources recorded under this filter yet.
          </div>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {filteredSources.map((src) => (
              <div
                key={src.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.06] bg-[#090a0c] px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-zinc-100">
                      {src.title || src.domain || src.url}
                    </span>
                    {src.is_official && (
                      <Badge
                        variant="outline"
                        className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-400"
                      >
                        Official
                      </Badge>
                    )}
                    <Badge
                      variant="outline"
                      className="border-white/10 text-[10px] text-zinc-400"
                    >
                      {src.source_type}
                    </Badge>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500">
                    {src.url.startsWith("http") ? (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 truncate underline hover:text-zinc-200"
                      >
                        {src.url}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="truncate">{src.url}</span>
                    )}
                    {src.error && (
                      <span className="text-red-400">· {src.error}</span>
                    )}
                  </div>
                </div>
                <CollectStatusPill status={src.status} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Destructive/Restart Live Instructions */}
      <Dialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
      >
        <DialogContent className="border-white/12 bg-[#0d0e11] text-zinc-100">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-white">
              Confirm Execution Change
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-400">
              {confirmState?.consequence}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setConfirmState(null)}
              className="border-white/12 bg-white/[0.04] text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={sendingLive}
              onClick={() => void handleSendLiveInstruction(true)}
              className="bg-white text-xs text-black hover:bg-zinc-200"
            >
              {sendingLive && (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              )}
              Confirm & Proceed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
