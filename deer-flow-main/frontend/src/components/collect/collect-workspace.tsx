"use client";

import {
  AlertCircle,
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  Paperclip,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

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
import { Textarea } from "@/components/ui/textarea";
import { collectApi } from "@/core/collect/api";
import type {
  CollectCollection,
  CollectHealthSummary,
  CollectPlanField,
  CollectRecordsPage,
  CollectWorkspaceBundle,
} from "@/core/collect/types";

import { CollectExecutionPanel } from "./collect-execution-panel";
import { CollectReportPanel } from "./collect-report-panel";
import { CollectResultsPanel } from "./collect-results-panel";
import {
  CollectShell,
  CollectStatusPill,
  formatCollectValue,
  type CollectViewTab,
} from "./collect-shell";

const EXAMPLE_PROMPTS = [
  "Research 50 AI startups in India",
  "Find companies hiring Java developers",
  "Compare leading CRM platforms",
  "Research recent AI papers",
  "Analyze attached documents",
  "Find competitors of Anthropic",
];

interface CollectWorkspaceProps {
  initialCollectionId?: string | null;
}

export function CollectWorkspace({
  initialCollectionId = null,
}: CollectWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQueryPrompt = searchParams.get("q") ?? "";

  const [activeTab, setActiveTab] = useState<CollectViewTab>("workspace");
  const [health, setHealth] = useState<CollectHealthSummary | null>(null);
  const [collections, setCollections] = useState<CollectCollection[]>([]);
  const [bundle, setBundle] = useState<CollectWorkspaceBundle | null>(null);
  const [loadingPage, setLoadingPage] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Composer state
  const [promptInput, setPromptInput] = useState(initialQueryPrompt);
  const [pendingUrls, setPendingUrls] = useState<string[]>([]);
  const [urlInput, setUrlInput] = useState("");
  const [showUrlDialog, setShowUrlDialog] = useState(false);
  const [showAdvancedComposer, setShowAdvancedComposer] = useState(false);
  const [targetCountSetting, setTargetCountSetting] = useState(20);
  const [officialOnlySetting, setOfficialOnlySetting] = useState(false);
  const [recentOnlySetting, setRecentOnlySetting] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Copy & plan editing
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);
  const [startingResearch, setStartingResearch] = useState(false);

  // Results query state
  const [recordsQuery, setRecordsQuery] = useState({
    q: "",
    verification: "",
    location: "",
    sort_by: "created_at",
    sort_dir: "desc",
    page: 1,
    page_size: 25,
  });
  const [recordsPage, setRecordsPage] = useState<CollectRecordsPage>({
    items: [],
    total: 0,
    page: 1,
    page_size: 25,
  });
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [chatOpenRecordId, setChatOpenRecordId] = useState<string | null>(null);

  // Delete confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState<CollectCollection | null>(
    null,
  );
  const [deletingCollection, setDeletingCollection] = useState(false);

  const loadMetadata = useCallback(async () => {
    const [h, listRes] = await Promise.all([
      collectApi.health(),
      collectApi.listCollections(50),
    ]);
    setHealth(h);
    setCollections(listRes.items);
  }, []);

  const loadBundle = useCallback(async (collectionId: string) => {
    const b = await collectApi.getWorkspace(collectionId);
    setBundle(b);
    setRecordsPage(b.records);
    const cfg = b.collection.config_json ?? {};
    if (typeof cfg.default_target_count === "number") {
      setTargetCountSetting(cfg.default_target_count);
    }
    setOfficialOnlySetting(Boolean(cfg.official_only));
    setRecentOnlySetting(Boolean(cfg.recent_only));
    return b;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoadingPage(true);
      setPageError(null);
      try {
        await loadMetadata();
        if (initialCollectionId && !cancelled) {
          await loadBundle(initialCollectionId);
        }
      } catch (err) {
        if (!cancelled) {
          setPageError(
            err instanceof Error
              ? err.message
              : "Failed to load Collect workspace",
          );
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialCollectionId, loadBundle, loadMetadata]);

  // Real-time SSE stream for active collection
  const currentCollectionId = bundle?.collection.id ?? null;
  useEffect(() => {
    if (!currentCollectionId) return;
    const unsubscribe = collectApi.subscribeEvents(
      currentCollectionId,
      (eventType, ev) => {
        if (eventType === "connected") return;
        if (ev) {
          setBundle((prev) =>
            prev
              ? {
                  ...prev,
                  events: [ev, ...prev.events.slice(0, 79)],
                }
              : prev,
          );
        }
        if (
          eventType === "stage_update" ||
          eventType === "source_processed" ||
          eventType === "live_instruction_applied" ||
          eventType === "job_completed" ||
          eventType === "job_failed" ||
          eventType === "job_paused" ||
          eventType === "job_resumed" ||
          eventType === "job_cancelled"
        ) {
          void loadBundle(currentCollectionId);
          void loadMetadata();
        }
      },
    );
    return unsubscribe;
  }, [currentCollectionId, loadBundle, loadMetadata]);

  // Fetch filtered/sorted/paginated records when query changes
  useEffect(() => {
    if (!currentCollectionId) return;
    let cancelled = false;
    void (async () => {
      setLoadingRecords(true);
      try {
        const res = await collectApi.listRecords(
          currentCollectionId,
          recordsQuery,
        );
        if (!cancelled) setRecordsPage(res);
      } catch {
        // Keep last visible rows on transient failure
      } finally {
        if (!cancelled) setLoadingRecords(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentCollectionId, recordsQuery]);

  const ensureCollectionExists = useCallback(async (): Promise<string> => {
    if (bundle?.collection.id) return bundle.collection.id;
    const created = await collectApi.createCollection({
      title: "New Research Session",
      objective: promptInput.trim().slice(0, 200),
      model_name: health?.ollama?.model_tag ?? "qwen3:8b",
      config_json: {
        default_target_count: targetCountSetting,
        official_only: officialOnlySetting,
        recent_only: recentOnlySetting,
      },
    });
    setBundle(created);
    setRecordsPage(created.records);
    await loadMetadata();
    router.replace(`/workspace/collect/${created.collection.id}`);
    return created.collection.id;
  }, [
    bundle?.collection.id,
    health?.ollama?.model_tag,
    loadMetadata,
    officialOnlySetting,
    promptInput,
    recentOnlySetting,
    router,
    targetCountSetting,
  ]);

  const handleSendChat = async (overrideMessage?: string) => {
    const text = (overrideMessage ?? promptInput).trim();
    if (!text || sendingChat) return;

    setSendingChat(true);
    setPageError(null);
    setLastFailedPrompt(null);
    try {
      const colId = await ensureCollectionExists();
      if (!overrideMessage) {
        setPromptInput("");
      }
      const urlsToSend = [...pendingUrls];
      setPendingUrls([]);

      const res = await collectApi.chatTurn(colId, {
        message: text,
        urls: urlsToSend,
      });
      setBundle(res.bundle);
      setRecordsPage(res.bundle.records);
      await loadMetadata();

      const action = res.action_taken;
      if (action?.type === "job_started" || action?.type === "job_continued") {
        setActiveTab("execution");
      } else if (action?.type === "export_created" && action.download_url) {
        await collectApi.downloadExportFile(
          action.download_url,
          `collect-export.${action.format ?? "xlsx"}`,
        );
      } else if (action?.type === "apply_filter" && action.filters) {
        setRecordsQuery((prev) => ({
          ...prev,
          location: formatCollectValue(action.filters?.location, prev.location),
          page: 1,
        }));
        setActiveTab("results");
      } else if (action?.type === "open_record" && action.record_id) {
        setChatOpenRecordId(action.record_id);
        setActiveTab("results");
      } else if (
        action?.type === "report_generated" ||
        action?.type === "report_refined"
      ) {
        setActiveTab("report");
      }

      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Failed to process message",
      );
      setLastFailedPrompt(text);
    } finally {
      setSendingChat(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    setUploadingFile(true);
    setPageError(null);
    try {
      const colId = await ensureCollectionExists();
      await collectApi.attachFile(colId, file);
      await loadBundle(colId);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : "File upload failed");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleAddUrl = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setUrlInput("");
    if (bundle?.collection.id) {
      setPageError(null);
      try {
        await collectApi.attachUrls(bundle.collection.id, [trimmed]);
        await loadBundle(bundle.collection.id);
        setShowUrlDialog(false);
      } catch (err) {
        setPageError(
          err instanceof Error ? err.message : "Failed to attach URL",
        );
      }
    } else {
      setPendingUrls((prev) => Array.from(new Set([...prev, trimmed])));
      setShowUrlDialog(false);
    }
  };

  const handleAddPlanField = async () => {
    if (!bundle?.plan || !newFieldLabel.trim()) return;
    const label = newFieldLabel.trim();
    const slug = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    const nextFields: CollectPlanField[] = [
      ...bundle.plan.fields_json,
      { name: slug || `field_${Date.now()}`, label, required: false },
    ];
    setSavingPlan(true);
    try {
      await collectApi.updatePlan(bundle.collection.id, {
        fields_json: nextFields,
      });
      setNewFieldLabel("");
      await loadBundle(bundle.collection.id);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Failed to update plan fields",
      );
    } finally {
      setSavingPlan(false);
    }
  };

  const handleRemovePlanField = async (name: string) => {
    if (!bundle?.plan) return;
    setSavingPlan(true);
    try {
      await collectApi.updatePlan(bundle.collection.id, {
        fields_json: bundle.plan.fields_json.filter((f) => f.name !== name),
      });
      await loadBundle(bundle.collection.id);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Failed to remove field",
      );
    } finally {
      setSavingPlan(false);
    }
  };

  const handleApproveAndStart = async () => {
    if (!bundle?.collection.id) return;
    setStartingResearch(true);
    setPageError(null);
    try {
      if (bundle.plan) {
        await collectApi.approvePlan(bundle.collection.id, true);
      } else {
        await collectApi.startJob(bundle.collection.id);
      }
      await loadBundle(bundle.collection.id);
      await loadMetadata();
      setActiveTab("execution");
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Failed to start research",
      );
    } finally {
      setStartingResearch(false);
    }
  };

  const handleNewCollection = () => {
    setBundle(null);
    setPromptInput("");
    setPendingUrls([]);
    setActiveTab("workspace");
    router.push("/workspace/collect");
  };

  const handleSelectCollection = async (collectionId: string) => {
    setPageError(null);
    router.push(`/workspace/collect/${collectionId}`);
  };

  const handleDeleteCollection = async () => {
    if (!deleteTarget) return;
    setDeletingCollection(true);
    try {
      await collectApi.deleteCollection(deleteTarget.id);
      const deletingCurrent = deleteTarget.id === bundle?.collection.id;
      setDeleteTarget(null);
      await loadMetadata();
      if (deletingCurrent) {
        handleNewCollection();
      }
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Failed to delete collection",
      );
    } finally {
      setDeletingCollection(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!bundle?.collection.id) return;
    setPageError(null);
    try {
      await collectApi.updateCollection(bundle.collection.id, {
        config_json: {
          ...(bundle.collection.config_json ?? {}),
          default_target_count: targetCountSetting,
          official_only: officialOnlySetting,
          recent_only: recentOnlySetting,
        },
      });
      await loadBundle(bundle.collection.id);
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Failed to save settings",
      );
    }
  };

  const messages = bundle?.messages ?? [];
  const showWelcomeHome = activeTab === "workspace" && messages.length === 0;

  return (
    <CollectShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      collections={collections}
      currentCollection={bundle?.collection ?? null}
      onSelectCollection={(id) => void handleSelectCollection(id)}
      onNewCollection={handleNewCollection}
      health={health}
      counts={{
        records: bundle?.records.total ?? 0,
        sources: bundle?.sources.length ?? 0,
        reports: bundle?.reports.length ?? 0,
        isRunning: bundle?.job?.status === "running",
      }}
    >
      {pageError && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{pageError}</span>
          </div>
          <div className="flex items-center gap-3">
            {lastFailedPrompt && (
              <button
                type="button"
                onClick={() => void handleSendChat(lastFailedPrompt)}
                className="font-medium text-white underline"
              >
                Retry Last Instruction
              </button>
            )}
            <button
              type="button"
              onClick={() => setPageError(null)}
              className="text-red-200 underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loadingPage ? (
        <div className="flex flex-1 items-center justify-center py-24 text-xs text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading Collect intelligence workspace...
        </div>
      ) : (
        <>
          {/* Hidden shared file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.csv,.json,.xlsx,.html"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleUploadFile(file);
              e.target.value = "";
            }}
          />

          {/* TAB 1: WORKSPACE (Collect Home or Active Conversational Workspace) */}
          {activeTab === "workspace" && (
            <>
              {showWelcomeHome ? (
                <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center py-10">
                  <div className="mb-6 text-center">
                    <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-zinc-300">
                      <Cpu className="h-3 w-3 text-emerald-400" />
                      Powered by {health?.ollama?.model_tag ?? "qwen3:8b"}
                    </div>
                    <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                      Collect Intelligence Workspace
                    </h1>
                    <p className="mt-2 text-sm text-zinc-400">
                      Describe what to research or collect in natural language.
                      Collect plans sources, extracts structured records,
                      verifies evidence, and builds reports.
                    </p>
                  </div>

                  {/* Large Central Conversational Input */}
                  <div className="rounded-xl border border-white/12 bg-[#101114] p-3.5 shadow-2xl">
                    <Textarea
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendChat();
                        }
                      }}
                      rows={3}
                      placeholder="What would you like me to research or collect?"
                      className="min-h-[84px] resize-none border-0 bg-transparent p-1 text-sm text-white placeholder:text-zinc-500 focus-visible:ring-0"
                    />

                    {(pendingUrls.length > 0 ||
                      (bundle?.sources.length ?? 0) > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-2">
                        {pendingUrls.map((u) => (
                          <Badge
                            key={u}
                            variant="outline"
                            className="border-white/15 bg-white/[0.04] text-[11px] text-zinc-200"
                          >
                            {u}
                            <button
                              type="button"
                              onClick={() =>
                                setPendingUrls((prev) =>
                                  prev.filter((x) => x !== u),
                                )
                              }
                              className="ml-1.5 text-zinc-400 hover:text-white"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        ))}
                        {bundle?.sources.map((s) => (
                          <Badge
                            key={s.id}
                            variant="outline"
                            className="border-emerald-500/25 bg-emerald-500/10 text-[11px] text-emerald-300"
                          >
                            Attached: {s.title || s.url}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {showAdvancedComposer && (
                      <div className="mt-2 flex flex-wrap items-center gap-4 border-t border-white/[0.06] pt-2.5 text-xs text-zinc-300">
                        <label className="flex items-center gap-2">
                          <span>Target Count:</span>
                          <Input
                            type="number"
                            min={1}
                            max={200}
                            value={targetCountSetting}
                            onChange={(e) =>
                              setTargetCountSetting(
                                Math.max(1, Number(e.target.value) || 20),
                              )
                            }
                            className="h-7 w-16 border-white/10 bg-[#08090a] text-xs"
                          />
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={officialOnlySetting}
                            onChange={(e) =>
                              setOfficialOnlySetting(e.target.checked)
                            }
                            className="accent-white"
                          />
                          Official websites only
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={recentOnlySetting}
                            onChange={(e) =>
                              setRecentOnlySetting(e.target.checked)
                            }
                            className="accent-white"
                          />
                          Prioritize recent sources
                        </label>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={uploadingFile}
                          onClick={() => fileInputRef.current?.click()}
                          className="h-8 px-2.5 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                        >
                          {uploadingFile ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Paperclip className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          Attach File
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setShowUrlDialog(true)}
                          className="h-8 px-2.5 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                        >
                          <Link2 className="mr-1.5 h-3.5 w-3.5" />
                          Attach URL
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setShowAdvancedComposer((v) => !v)}
                          className="h-8 px-2.5 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                        >
                          <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                          Options
                        </Button>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        disabled={sendingChat || !promptInput.trim()}
                        onClick={() => void handleSendChat()}
                        className="h-8 bg-white px-4 text-xs font-medium text-black hover:bg-zinc-200"
                      >
                        {sendingChat ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Collect
                      </Button>
                    </div>
                  </div>

                  {/* Clickable Example Suggestions */}
                  <div className="mt-5">
                    <div className="mb-2 text-center text-[11px] tracking-wider text-zinc-500 uppercase">
                      Example Instructions
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      {EXAMPLE_PROMPTS.map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => setPromptInput(ex)}
                          className="rounded-lg border border-white/[0.08] bg-[#101114] px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid flex-1 gap-5 lg:grid-cols-12">
                  {/* Left: Conversational Research Thread */}
                  <div className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0e0f12] lg:col-span-7">
                    <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                      <div className="text-xs font-medium text-white">
                        Conversational Research Thread
                      </div>
                      <span className="font-mono text-[11px] text-zinc-500">
                        {messages.length} messages
                      </span>
                    </div>

                    <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:max-h-[58vh]">
                      {messages.map((m) => {
                        const isUser = m.role === "user";
                        const act = m.action_taken_json;
                        return (
                          <div
                            key={m.id}
                            className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                          >
                            <div
                              className={`max-w-[92%] rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                                isUser
                                  ? "border-white/15 bg-white/[0.08] text-white"
                                  : "border-white/[0.07] bg-[#14151a] text-zinc-200"
                              }`}
                            >
                              {m.content}

                              {!isUser && act?.type && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2">
                                  <Badge
                                    variant="outline"
                                    className="border-white/12 font-mono text-[10px] text-zinc-300"
                                  >
                                    {act.type.replace(/_/g, " ")}
                                  </Badge>
                                  {act.download_url && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void collectApi.downloadExportFile(
                                          act.download_url!,
                                          `collect-export.${act.format ?? "xlsx"}`,
                                        )
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] text-emerald-400 underline"
                                    >
                                      <Download className="h-3 w-3" />
                                      Download Export
                                    </button>
                                  )}
                                  {(act.type === "job_started" ||
                                    act.type === "job_continued" ||
                                    act.type === "retry_failed") && (
                                    <button
                                      type="button"
                                      onClick={() => setActiveTab("execution")}
                                      className="text-[11px] text-sky-400 underline"
                                    >
                                      Open Live Execution
                                    </button>
                                  )}
                                </div>
                              )}

                              {!isUser && m.citations_json.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                                  {m.citations_json.slice(0, 4).map((c, i) => {
                                    const url = formatCollectValue(c.url);
                                    const label = formatCollectValue(
                                      c.name ?? c.title,
                                      url,
                                    );
                                    return url ? (
                                      <a
                                        key={i}
                                        href={url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 rounded border border-white/10 bg-black/40 px-2 py-0.5 text-zinc-300 underline hover:text-white"
                                      >
                                        <span className="max-w-[160px] truncate">
                                          {label}
                                        </span>
                                        <ExternalLink className="h-2.5 w-2.5" />
                                      </a>
                                    ) : null;
                                  })}
                                </div>
                              )}
                            </div>

                            <div className="mt-1 flex items-center gap-2 px-1 text-[10px] text-zinc-500">
                              <button
                                type="button"
                                onClick={async () => {
                                  await navigator.clipboard.writeText(
                                    m.content,
                                  );
                                  setCopiedMsgId(m.id);
                                  setTimeout(() => setCopiedMsgId(null), 1400);
                                }}
                                className="inline-flex items-center gap-1 hover:text-zinc-300"
                              >
                                {copiedMsgId === m.id ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                Copy
                              </button>
                              {isUser && (
                                <button
                                  type="button"
                                  onClick={() => setPromptInput(m.content)}
                                  className="inline-flex items-center gap-1 hover:text-zinc-300"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Edit & Reuse
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>

                    {/* Follow-up Composer */}
                    <div className="border-t border-white/[0.08] p-3">
                      <div className="flex flex-col gap-2 rounded-lg border border-white/10 bg-[#08090a] p-2.5">
                        <Textarea
                          value={promptInput}
                          onChange={(e) => setPromptInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void handleSendChat();
                            }
                          }}
                          rows={2}
                          placeholder="Refine plan, add fields, start research, ask about results, or request an export..."
                          className="min-h-[52px] resize-none border-0 bg-transparent p-0.5 text-xs text-white placeholder:text-zinc-500 focus-visible:ring-0"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={uploadingFile}
                              onClick={() => fileInputRef.current?.click()}
                              className="h-7 px-2 text-[11px] text-zinc-400 hover:text-white"
                            >
                              <Paperclip className="mr-1 h-3 w-3" />
                              File
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setShowUrlDialog(true)}
                              className="h-7 px-2 text-[11px] text-zinc-400 hover:text-white"
                            >
                              <Link2 className="mr-1 h-3 w-3" />
                              URL
                            </Button>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            disabled={sendingChat || !promptInput.trim()}
                            onClick={() => void handleSendChat()}
                            className="h-7 bg-white px-3 text-xs text-black hover:bg-zinc-200"
                          >
                            {sendingChat ? (
                              <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                            ) : (
                              <Send className="mr-1.5 h-3 w-3" />
                            )}
                            Send
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Research Plan & Schema Specification */}
                  <div className="flex flex-col gap-4 lg:col-span-5">
                    <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
                      <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Active Research Plan
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {bundle?.plan
                              ? `Version ${bundle.plan.version} · Target ${bundle.plan.target_count}`
                              : "Waiting for research objective"}
                          </div>
                        </div>
                        {bundle?.plan && (
                          <CollectStatusPill
                            status={
                              bundle.plan.approved_at ? "approved" : "planned"
                            }
                          />
                        )}
                      </div>

                      {!bundle?.plan ? (
                        <div className="py-10 text-center text-xs text-zinc-500">
                          Tell Collect what to research in the chat to generate
                          a structured plan.
                        </div>
                      ) : (
                        <div className="mt-3 space-y-4 text-xs">
                          <div>
                            <div className="text-[10px] tracking-wider text-zinc-500 uppercase">
                              Objective
                            </div>
                            <div className="mt-1 font-medium text-zinc-100">
                              {bundle.plan.objective}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="rounded border border-white/[0.06] bg-[#090a0c] p-2.5">
                              <div className="text-[10px] text-zinc-500 uppercase">
                                Target Records
                              </div>
                              <div className="mt-0.5 font-mono text-sm font-semibold text-white">
                                {bundle.plan.target_count}
                              </div>
                            </div>
                            <div className="rounded border border-white/[0.06] bg-[#090a0c] p-2.5">
                              <div className="text-[10px] text-zinc-500 uppercase">
                                Scope
                              </div>
                              <div className="mt-0.5 truncate text-zinc-200">
                                {formatCollectValue(
                                  bundle.plan.scope_json?.region,
                                  "Global",
                                )}
                                {bundle.plan.scope_json?.official_only
                                  ? " · Official only"
                                  : ""}
                              </div>
                            </div>
                          </div>

                          <div>
                            <div className="mb-1.5 text-[10px] tracking-wider text-zinc-500 uppercase">
                              Fields To Collect (
                              {bundle.plan.fields_json.length})
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {bundle.plan.fields_json.map((f) => (
                                <Badge
                                  key={f.name}
                                  variant="outline"
                                  className="border-white/12 bg-white/[0.03] text-[11px] text-zinc-200"
                                >
                                  {f.label}
                                  <button
                                    type="button"
                                    disabled={savingPlan}
                                    onClick={() =>
                                      void handleRemovePlanField(f.name)
                                    }
                                    className="ml-1.5 text-zinc-500 hover:text-white"
                                    title="Remove field"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </Badge>
                              ))}
                            </div>

                            <div className="mt-2.5 flex gap-2">
                              <Input
                                value={newFieldLabel}
                                onChange={(e) =>
                                  setNewFieldLabel(e.target.value)
                                }
                                placeholder="Add custom field (e.g. LinkedIn URL)..."
                                className="h-8 border-white/10 bg-[#08090a] text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={savingPlan || !newFieldLabel.trim()}
                                onClick={() => void handleAddPlanField()}
                                className="h-8 border-white/12 bg-white/[0.04] text-xs"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>

                          <div className="rounded border border-white/[0.06] bg-[#090a0c] p-2.5 text-[11px] text-zinc-400">
                            <strong className="text-zinc-200">
                              Verification Strategy:
                            </strong>{" "}
                            {bundle.plan.verification_strategy}
                          </div>

                          <Button
                            type="button"
                            disabled={startingResearch}
                            onClick={() => void handleApproveAndStart()}
                            className="h-9 w-full bg-white text-xs font-medium text-black hover:bg-zinc-200"
                          >
                            {startingResearch ? (
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            {bundle.job
                              ? "Run Additional Collection Pass"
                              : "Approve Plan & Start Research"}
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Attached Sources Summary */}
                    {bundle && bundle.sources.length > 0 && (
                      <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
                        <div className="mb-2 text-xs font-medium text-white">
                          Sources ({bundle.sources.length})
                        </div>
                        <div className="max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
                          {bundle.sources.slice(0, 8).map((s) => (
                            <div
                              key={s.id}
                              className="flex items-center justify-between gap-2 truncate text-zinc-400"
                            >
                              <span className="truncate text-zinc-200">
                                {s.title || s.url}
                              </span>
                              <CollectStatusPill status={s.status} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: LIVE EXECUTION */}
          {activeTab === "execution" &&
            (bundle ? (
              <CollectExecutionPanel
                collectionId={bundle.collection.id}
                job={bundle.job}
                agentTasks={bundle.agent_tasks}
                sources={bundle.sources}
                events={bundle.events}
                onRefreshBundle={async () => {
                  await loadBundle(bundle.collection.id);
                  await loadMetadata();
                }}
                onStartJob={async () => {
                  await collectApi.startJob(bundle.collection.id);
                }}
                onOpenResults={() => setActiveTab("results")}
                onGenerateReport={async () => {
                  await collectApi.generateReport(bundle.collection.id, {});
                  await loadBundle(bundle.collection.id);
                  setActiveTab("report");
                }}
              />
            ) : (
              <EmptyCollectionPrompt
                onGoWorkspace={() => setActiveTab("workspace")}
              />
            ))}

          {/* TAB 3: RESULTS & VERIFICATION */}
          {activeTab === "results" &&
            (bundle ? (
              <CollectResultsPanel
                collectionId={bundle.collection.id}
                recordsPage={recordsPage}
                sources={bundle.sources}
                planFields={bundle.plan?.fields_json ?? []}
                query={recordsQuery}
                loading={loadingRecords}
                onQueryChange={(patch) =>
                  setRecordsQuery((prev) => ({ ...prev, ...patch }))
                }
                onRecordUpdated={(updated) => {
                  setRecordsPage((prev) => ({
                    ...prev,
                    items: prev.items.map((r) =>
                      r.id === updated.id ? { ...r, ...updated } : r,
                    ),
                  }));
                }}
                onRetryFailedSources={async () => {
                  if (bundle.job) {
                    await collectApi.retryFailedSources(bundle.job.id);
                    await loadBundle(bundle.collection.id);
                    setActiveTab("execution");
                  }
                }}
                onAskAboutRecord={(name) => {
                  setActiveTab("workspace");
                  setPromptInput(
                    `Explain ${name} and show the original source verification details`,
                  );
                }}
                selectedRecordIdFromChat={chatOpenRecordId}
                onClearChatSelectedRecord={() => setChatOpenRecordId(null)}
              />
            ) : (
              <EmptyCollectionPrompt
                onGoWorkspace={() => setActiveTab("workspace")}
              />
            ))}

          {/* TAB 4: REPORT & EXPORTS */}
          {activeTab === "report" &&
            (bundle ? (
              <CollectReportPanel
                collectionId={bundle.collection.id}
                reports={bundle.reports}
                exportsList={bundle.exports}
                recordsCount={bundle.records.total}
                onRefreshBundle={async () => {
                  await loadBundle(bundle.collection.id);
                }}
              />
            ) : (
              <EmptyCollectionPrompt
                onGoWorkspace={() => setActiveTab("workspace")}
              />
            ))}

          {/* TAB 5: HISTORY */}
          {activeTab === "history" && (
            <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Saved Collections & Research History
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Resume any saved research conversation, extracted records,
                    or reports.
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={handleNewCollection}
                  className="h-8 bg-white text-xs text-black hover:bg-zinc-200"
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  New Collection
                </Button>
              </div>

              {collections.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  No collections yet. Start your first research in Workspace.
                </div>
              ) : (
                <div className="space-y-2">
                  {collections.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#090a0c] px-4 py-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab("workspace");
                              void handleSelectCollection(c.id);
                            }}
                            className="truncate text-left text-sm font-medium text-white hover:underline"
                          >
                            {c.title}
                          </button>
                          <CollectStatusPill status={c.status} />
                        </div>
                        <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-zinc-500">
                          <span>{c.records_count ?? 0} records</span>
                          <span>{c.sources_count ?? 0} sources</span>
                          <span>
                            Updated {new Date(c.updated_at).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setActiveTab("workspace");
                            void handleSelectCollection(c.id);
                          }}
                          className="h-7 border-white/12 bg-white/[0.04] text-xs"
                        >
                          Open
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteTarget(c)}
                          className="h-7 px-2 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                          aria-label={`Delete ${c.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: SETTINGS */}
          {activeTab === "settings" && (
            <div className="mx-auto w-full max-w-2xl rounded-xl border border-white/[0.08] bg-[#101114] p-5">
              <h2 className="text-sm font-semibold text-white">
                Collection & Local AI Configuration
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Inspect live local Ollama status and configure collection-level
                sourcing defaults.
              </p>

              <div className="mt-4 rounded-lg border border-white/[0.06] bg-[#090a0c] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-white">
                    Local Ollama Model Health
                  </span>
                  <CollectStatusPill
                    status={health?.ollama?.available ? "online" : "offline"}
                  />
                </div>
                <div className="mt-2 space-y-1 font-mono text-[11px] text-zinc-400">
                  <div>
                    Model Tag: {health?.ollama?.model_tag ?? "qwen3:8b"}
                  </div>
                  <div>
                    Model ID:{" "}
                    {health?.ollama?.model_digest?.slice(0, 16) ??
                      "500a1f067a9f"}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadMetadata()}
                  className="mt-3 h-7 border-white/12 bg-white/[0.04] text-xs"
                >
                  <RefreshCw className="mr-1.5 h-3 w-3" />
                  Recheck Ollama
                </Button>
              </div>

              <div className="mt-4 space-y-3 rounded-lg border border-white/[0.06] bg-[#090a0c] p-4 text-xs">
                <label className="flex items-center justify-between">
                  <span className="text-zinc-200">Default Target Count</span>
                  <Input
                    type="number"
                    min={1}
                    max={200}
                    value={targetCountSetting}
                    onChange={(e) =>
                      setTargetCountSetting(
                        Math.max(1, Number(e.target.value) || 20),
                      )
                    }
                    className="h-8 w-24 border-white/10 bg-[#08090a] text-xs"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-zinc-200">
                    Restrict to Official Websites by Default
                  </span>
                  <input
                    type="checkbox"
                    checked={officialOnlySetting}
                    onChange={(e) => setOfficialOnlySetting(e.target.checked)}
                    className="accent-white"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-zinc-200">
                    Prioritize Recent Sources
                  </span>
                  <input
                    type="checkbox"
                    checked={recentOnlySetting}
                    onChange={(e) => setRecentOnlySetting(e.target.checked)}
                    className="accent-white"
                  />
                </label>

                {bundle && (
                  <Button
                    size="sm"
                    onClick={() => void handleSaveSettings()}
                    className="mt-2 h-8 bg-white text-xs text-black hover:bg-zinc-200"
                  >
                    Save Collection Settings
                  </Button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Attach URL Dialog */}
      <Dialog open={showUrlDialog} onOpenChange={setShowUrlDialog}>
        <DialogContent className="border-white/12 bg-[#0d0e11] text-zinc-100">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-white">
              Attach Reference URL
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-400">
              Add a public webpage URL to extract structured data from directly.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com/companies"
            className="border-white/10 bg-[#08090a] text-xs"
          />
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowUrlDialog(false)}
              className="border-white/12 bg-white/[0.04] text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!urlInput.trim()}
              onClick={() => void handleAddUrl()}
              className="bg-white text-xs text-black hover:bg-zinc-200"
            >
              Attach URL
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Collection Confirmation Dialog */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="border-white/12 bg-[#0d0e11] text-zinc-100">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-white">
              Delete Research Collection
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-400">
              Permanently delete <strong>{deleteTarget?.title}</strong> and all
              extracted records, sources, reports, and exports?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="border-white/12 bg-white/[0.04] text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={deletingCollection}
              onClick={() => void handleDeleteCollection()}
              className="bg-red-600 text-xs text-white hover:bg-red-500"
            >
              {deletingCollection && (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              )}
              Delete Forever
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CollectShell>
  );
}

function EmptyCollectionPrompt({
  onGoWorkspace,
}: {
  onGoWorkspace: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#101114] px-6 py-16 text-center">
      <Sparkles className="mb-3 h-6 w-6 text-zinc-500" />
      <p className="text-xs text-zinc-400">
        Start or select a research collection from Workspace or History first.
      </p>
      <Button
        size="sm"
        onClick={onGoWorkspace}
        className="mt-4 h-8 bg-white text-xs text-black hover:bg-zinc-200"
      >
        Go to Collect Workspace
      </Button>
    </div>
  );
}
