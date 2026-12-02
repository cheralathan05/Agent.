"use client";

import {
  AlertCircle,
  Bot,
  Check,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FolderKanban,
  KeyRound,
  Layers,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Play,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { WorkspaceSidebarTrigger } from "@/components/workspace/workspace-sidebar-trigger";
import { appBuilderApi } from "@/core/app-builder/api";
import type {
  BuilderAttachment,
  BuilderDesignSystem,
  BuilderHealthSummary,
  BuilderProject,
  BuilderWorkspaceBundle,
} from "@/core/app-builder/types";
import { cn } from "@/lib/utils";

import { BuilderDesignConfigurator } from "./builder-design-configurator";
import {
  ArchitecturePanel,
  BuilderStatusPill,
  BuildTasksPanel,
  FilesPanel,
  IntegrationsPanel,
  PreviewAndDownloadPanel,
  TestingSecurityPanel,
} from "./builder-ide-panels";

type BuilderSection =
  | "overview"
  | "requirements"
  | "architecture"
  | "files"
  | "tasks"
  | "testing"
  | "preview"
  | "integrations"
  | "settings";

const SUGGESTION_CARDS = [
  {
    title: "AI Chatbot",
    subtitle: "Streaming assistant with document RAG & saved threads",
    prompt:
      "Build a complete AI chatbot web application with conversation history, streaming responses, document upload, and model selection",
    icon: Bot,
  },
  {
    title: "E-commerce",
    subtitle: "Storefront with catalog, cart, checkout & order tracking",
    prompt:
      "Build an e-commerce website with product catalog, shopping cart, wishlist, Stripe checkout, order tracking, and admin inventory dashboard",
    icon: ShoppingBag,
  },
  {
    title: "CRM",
    subtitle: "Leads, deals pipeline, follow-ups & revenue analytics",
    prompt:
      "Create a CRM application for tracking leads, customers, sales pipeline stages, tasks, and conversion reports",
    icon: Users,
  },
  {
    title: "SaaS Platform",
    subtitle: "Multi-tenant analytics portal, plans & API keys",
    prompt:
      "Build a SaaS dashboard platform with subscription plans, KPI analytics, team permissions, API keys, and audit logs",
    icon: Layers,
  },
  {
    title: "Project Management",
    subtitle: "Kanban boards, sprints, deadlines & team comments",
    prompt:
      "Build a project management system with projects, Kanban task boards, priorities, deadlines, and team activity tracking",
    icon: FolderKanban,
  },
  {
    title: "Custom Application",
    subtitle: "Tailored full-stack app shaped by AI discovery",
    prompt:
      "Build an appointment booking and client portal application with service catalog, time slots, confirmations, and admin calendar",
    icon: Sparkles,
  },
];

interface BuilderWorkspaceProps {
  initialProjectId?: string | null;
}

export function BuilderWorkspace({
  initialProjectId = null,
}: BuilderWorkspaceProps) {
  const router = useRouter();

  const [section, setSection] = useState<BuilderSection>("requirements");
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileAiOpen, setMobileAiOpen] = useState(false);

  const [health, setHealth] = useState<BuilderHealthSummary | null>(null);
  const [projects, setProjects] = useState<BuilderProject[]>([]);
  const [bundle, setBundle] = useState<BuilderWorkspaceBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Landing composer state
  const [heroPrompt, setHeroPrompt] = useState("");
  const [heroMode, setHeroMode] = useState<
    "full_stack" | "rapid" | "enterprise"
  >("full_stack");
  const [heroModel, setHeroModel] = useState("qwen3:8b");
  const [attachments, setAttachments] = useState<BuilderAttachment[]>([]);
  const [creating, setCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Assistant chat state
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [selectedCardOptions, setSelectedCardOptions] = useState<string[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Editable requirements / stack / design
  const [specName, setSpecName] = useState("");
  const [specDesc, setSpecDesc] = useState("");
  const [specFeatures, setSpecFeatures] = useState<string[]>([]);
  const [newFeature, setNewFeature] = useState("");
  const [designDraft, setDesignDraft] = useState<Partial<BuilderDesignSystem>>(
    {},
  );
  const [stackDraft, setStackDraft] = useState<Record<string, unknown>>({});
  const [savingSpec, setSavingSpec] = useState(false);

  // AI Improver & Advisor
  const [improverData, setImproverData] = useState<{
    missing_features: string[];
    security_recommendations: string[];
    ux_recommendations: string[];
  } | null>(null);
  const [advisorData, setAdvisorData] = useState<{
    recommended: Record<string, string>;
    reasoning: string;
  } | null>(null);
  const [startingBuild, setStartingBuild] = useState(false);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<BuilderProject | null>(null);
  const [deleting, setDeleting] = useState(false);

  const syncDraftsFromProject = useCallback((p: BuilderProject) => {
    setSpecName(p.name);
    setSpecDesc(p.description);
    setSpecFeatures(p.requirements_json?.features ?? []);
    setDesignDraft(p.design_system_json ?? {});
    setStackDraft(p.tech_stack_json ?? {});
  }, []);

  const loadMetadata = useCallback(async () => {
    const [h, listRes] = await Promise.all([
      appBuilderApi.health(),
      appBuilderApi.listProjects(50),
    ]);
    setHealth(h);
    setProjects(listRes.items);
  }, []);

  const loadBundle = useCallback(
    async (projectId: string) => {
      const b = await appBuilderApi.getWorkspace(projectId);
      setBundle(b);
      syncDraftsFromProject(b.project);
      return b;
    },
    [syncDraftsFromProject],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        await loadMetadata();
        if (initialProjectId && !cancelled) {
          const b = await loadBundle(initialProjectId);
          if (b.project.status === "preview_ready") setSection("preview");
          else if (b.project.status === "building") setSection("tasks");
          else setSection("requirements");
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load Universal AI App Builder",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialProjectId, loadBundle, loadMetadata]);

  const activeProjectId = bundle?.project.id ?? null;
  useEffect(() => {
    if (!activeProjectId) return;
    const unsubscribe = appBuilderApi.subscribeEvents(
      activeProjectId,
      (evType, payload) => {
        if (evType === "connected") return;
        if (evType === "log_line" && typeof payload?.line === "string") {
          setBundle((prev) => {
            if (!prev || prev.builds.length === 0) return prev;
            const [first, ...rest] = prev.builds;
            if (!first) return prev;
            return {
              ...prev,
              builds: [
                {
                  ...first,
                  logs_text: first.logs_text
                    ? `${first.logs_text}\n${payload.line as string}`
                    : (payload.line as string),
                },
                ...rest,
              ],
            };
          });
        }
        if (
          evType === "stage_update" ||
          evType === "preview_ready" ||
          evType === "build_completed" ||
          evType === "build_failed"
        ) {
          void loadBundle(activeProjectId);
          void loadMetadata();
          if (evType === "build_completed") {
            setSection("preview");
          }
        }
      },
    );
    return unsubscribe;
  }, [activeProjectId, loadBundle, loadMetadata]);

  const handleAttachFile = async (file: File) => {
    const isImage = file.type.startsWith("image/");
    let excerpt = "";
    if (!isImage && file.size < 200_000) {
      excerpt = (await file.text()).slice(0, 1500);
    }
    setAttachments((prev) => [
      ...prev,
      {
        name: file.name,
        mime_type: file.type || "application/octet-stream",
        size_bytes: file.size,
        content_excerpt: excerpt,
        is_image: isImage,
      },
    ]);
  };

  const handleCreateProject = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? heroPrompt).trim();
    if (prompt.length < 3 || creating) return;
    setCreating(true);
    setError(null);
    try {
      const created = await appBuilderApi.createProject({
        prompt,
        build_mode: heroMode,
        model_name: heroModel,
        attachments,
      });
      setHeroPrompt("");
      setAttachments([]);
      setBundle(created);
      syncDraftsFromProject(created.project);
      setSection("requirements");
      await loadMetadata();
      router.replace(`/workspace/builder/${created.project.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to initialize project",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSendChat = async (opts?: {
    questionKey?: string;
    selectedOption?: string;
    decisionMode?:
      | "answer"
      | "decide"
      | "recommend"
      | "skip"
      | "unknown"
      | "change";
    multiSelected?: string[];
  }) => {
    if (!bundle || sendingChat) return;
    const msg = chatInput.trim();
    if (
      !msg &&
      !opts?.selectedOption &&
      !opts?.decisionMode &&
      !(opts?.multiSelected && opts.multiSelected.length > 0)
    ) {
      return;
    }
    setSendingChat(true);
    setError(null);
    try {
      if (!opts?.selectedOption && !opts?.decisionMode) {
        setChatInput("");
      }
      const res = await appBuilderApi.chatTurn(bundle.project.id, {
        message: msg,
        question_key: opts?.questionKey ?? null,
        selected_option: opts?.selectedOption ?? null,
        decision_mode: opts?.decisionMode ?? "answer",
        answer_payload:
          opts?.multiSelected && opts.multiSelected.length > 0
            ? { selected: opts.multiSelected }
            : {},
      });
      setSelectedCardOptions([]);
      setBundle(res.bundle);
      syncDraftsFromProject(res.bundle.project);
      await loadMetadata();
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to process message",
      );
    } finally {
      setSendingChat(false);
    }
  };

  const handleSaveSpec = async () => {
    if (!bundle) return;
    setSavingSpec(true);
    setError(null);
    try {
      const updated = await appBuilderApi.updateSpec(bundle.project.id, {
        name: specName.trim() || bundle.project.name,
        description: specDesc,
        requirements_json: {
          ...bundle.project.requirements_json,
          features: specFeatures,
        },
        tech_stack_json: stackDraft,
        design_system_json: designDraft,
      });
      setBundle(updated);
      syncDraftsFromProject(updated.project);
      await loadMetadata();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save specification",
      );
    } finally {
      setSavingSpec(false);
    }
  };

  const handleConfirmAndBuild = async () => {
    if (!bundle || startingBuild) return;
    setStartingBuild(true);
    setError(null);
    try {
      await handleSaveSpec();
      await appBuilderApi.startBuild(bundle.project.id);
      await loadBundle(bundle.project.id);
      setSection("tasks");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start build");
    } finally {
      setStartingBuild(false);
    }
  };

  const handleDuplicate = async () => {
    if (!bundle) return;
    const dup = await appBuilderApi.duplicateProject(bundle.project.id);
    await loadMetadata();
    router.push(`/workspace/builder/${dup.project.id}`);
  };

  const handleDeleteProject = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await appBuilderApi.deleteProject(deleteTarget.id);
      const wasCurrent = deleteTarget.id === bundle?.project.id;
      setDeleteTarget(null);
      await loadMetadata();
      if (wasCurrent) {
        setBundle(null);
        router.push("/workspace/builder");
      }
    } finally {
      setDeleting(false);
    }
  };

  const sidebarNav: Array<{
    id: BuilderSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: string;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "requirements", label: "Requirements", icon: ListChecks },
    { id: "architecture", label: "Architecture", icon: Layers },
    {
      id: "files",
      label: "Files",
      icon: FileCode2,
      badge: bundle?.files.length ? String(bundle.files.length) : undefined,
    },
    { id: "tasks", label: "Build Tasks", icon: Cpu },
    { id: "testing", label: "Testing", icon: ShieldCheck },
    {
      id: "preview",
      label: "Preview",
      icon: Play,
      badge: bundle?.project.preview_status === "running" ? "LIVE" : undefined,
    },
    {
      id: "integrations",
      label: "Integrations",
      icon: KeyRound,
      badge: bundle?.integrations.length
        ? String(bundle.integrations.length)
        : undefined,
    },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const ollamaOnline = Boolean(health?.ollama?.available);

  /* ── RENDER 1: LANDING SCREEN ("Hello, what are we building today?") ─────── */
  if (!bundle && !loading) {
    return (
      <div className="flex min-h-dvh w-full flex-col bg-[#060709] text-zinc-100">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleAttachFile(f);
            e.target.value = "";
          }}
        />

        <header className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white sm:gap-2.5">
            <WorkspaceSidebarTrigger className="shrink-0 text-zinc-300 hover:text-white md:hidden" />
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/[0.06] font-mono text-xs">
              B
            </span>
            <span className="truncate">Universal App Builder</span>
          </div>
          <div className="flex items-center gap-2.5">
            <div
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px]",
                ollamaOnline
                  ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-400"
                  : "border-amber-500/25 bg-amber-500/5 text-amber-400",
              )}
            >
              <Cpu className="h-3 w-3" />
              <span>{health?.ollama?.model_tag ?? "qwen3:8b"}</span>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-12 sm:px-6">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              <AlertCircle className="h-4 w-4" />
              <span>{error}</span>
            </div>
          )}

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28 }}
            className="text-center"
          >
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Hello, what are we building today?
            </h1>
            <p className="mt-2.5 text-sm text-zinc-400">
              Describe your idea. I&apos;ll help you turn it into a complete
              working application.
            </p>
          </motion.div>

          {/* Animated Prompt Composer */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: 0.05 }}
            className="mt-7 rounded-2xl border border-white/12 bg-[#0d0e12] p-4 shadow-2xl"
          >
            <Textarea
              value={heroPrompt}
              onChange={(e) => setHeroPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleCreateProject();
                }
              }}
              rows={3}
              placeholder="Describe any website or application you want to create..."
              className="min-h-[88px] resize-none border-0 bg-transparent p-1 text-sm text-white placeholder:text-zinc-500 focus-visible:ring-0"
            />

            {attachments.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-2">
                {attachments.map((att, idx) => (
                  <Badge
                    key={`${att.name}-${idx}`}
                    variant="outline"
                    className="border-white/15 bg-white/[0.04] text-[11px] text-zinc-200"
                  >
                    {att.name}
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                      className="ml-1.5 text-zinc-400 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-2.5 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                >
                  <Paperclip className="mr-1.5 h-3.5 w-3.5" />
                  Attach File / Image
                </Button>

                <Select
                  value={heroMode}
                  onValueChange={(v) =>
                    setHeroMode(v as "full_stack" | "rapid" | "enterprise")
                  }
                >
                  <SelectTrigger className="h-8 w-[125px] border-white/10 bg-[#08090a] text-xs text-zinc-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                    <SelectItem value="full_stack">Full Stack</SelectItem>
                    <SelectItem value="rapid">Rapid MVP</SelectItem>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={heroModel} onValueChange={setHeroModel}>
                  <SelectTrigger className="h-8 w-[120px] border-white/10 bg-[#08090a] font-mono text-[11px] text-zinc-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                    <SelectItem value="qwen3:8b">qwen3:8b</SelectItem>
                    {(health?.ollama?.models ?? [])
                      .filter((m) => m !== "qwen3:8b")
                      .map((m) => (
                        <SelectItem key={m} value={m}>
                          {m}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>

                {heroPrompt && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setHeroPrompt("")}
                    className="h-8 px-2 text-xs text-zinc-400 hover:text-white"
                  >
                    Clear
                  </Button>
                )}
              </div>

              <Button
                type="button"
                size="sm"
                disabled={creating || heroPrompt.trim().length < 3}
                onClick={() => void handleCreateProject()}
                className="h-9 bg-white px-4 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                {creating ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                )}
                Start Architecting
              </Button>
            </div>
          </motion.div>

          {/* Suggestion Cards */}
          <div className="mt-7 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {SUGGESTION_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => setHeroPrompt(card.prompt)}
                  className="group rounded-xl border border-white/[0.07] bg-[#0c0d10] p-3.5 text-left transition-all hover:border-white/25 hover:bg-[#121318]"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs font-medium text-white">
                      <Icon className="h-3.5 w-3.5 text-zinc-400 group-hover:text-white" />
                      {card.title}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-600 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300" />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500">
                    {card.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Multi-project History List */}
          {projects.length > 0 && (
            <div className="mt-10 border-t border-white/[0.08] pt-6">
              <div className="mb-3 flex items-center justify-between text-xs">
                <span className="font-semibold text-white">
                  Recent Applications ({projects.length})
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {projects.slice(0, 6).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0c0d10] px-3.5 py-2.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => router.push(`/workspace/builder/${p.id}`)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-white hover:underline">
                          {p.name}
                        </span>
                        <BuilderStatusPill status={p.status} />
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        v{p.active_version} · {p.files_count ?? 0} files
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label={`Delete ${p.name}`}
                      className="p-1 text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>

        <Dialog
          open={deleteTarget !== null}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
        >
          <DialogContent className="border-white/12 bg-[#0d0e11] text-zinc-100">
            <DialogHeader>
              <DialogTitle className="text-sm font-semibold text-white">
                Delete Application Project
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-400">
                Permanently remove <strong>{deleteTarget?.name}</strong> and its
                generated source workspace?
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
                disabled={deleting}
                onClick={() => void handleDeleteProject()}
                className="bg-red-600 text-xs text-white hover:bg-red-500"
              >
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  /* ── LOADING STATE ─────────────────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#060709] text-xs text-zinc-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading AI Software Engineering Workspace...
      </div>
    );
  }

  if (!bundle) {
    return null;
  }

  const proj = bundle.project;
  const lastAssistantWithCard = [...bundle.messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.question_card_json);
  const activeCard =
    bundle.messages.at(-1)?.question_card_json ??
    (proj.status === "clarifying"
      ? (lastAssistantWithCard?.question_card_json ?? null)
      : null);

  const aiArchitectPanelContent = (
    <>
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-white">
          <MessageSquare className="h-3.5 w-3.5 text-zinc-400" />
          AI Architect
        </div>
        <span className="font-mono text-[10px] text-zinc-500">
          {proj.model_name}
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {bundle.messages.map((m) => {
          const isUser = m.role === "user";
          return (
            <div
              key={m.id}
              className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
            >
              <div
                className={cn(
                  "max-w-[94%] rounded-lg border px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap",
                  isUser
                    ? "border-white/15 bg-white/[0.08] text-white"
                    : "border-white/[0.07] bg-[#121318] text-zinc-200",
                )}
              >
                {m.content}
              </div>
            </div>
          );
        })}

        {/* Interactive Question Card */}
        {activeCard && (
          <div className="rounded-xl border border-white/15 bg-[#121318] p-3 text-xs">
            <div className="font-semibold text-white">{activeCard.title}</div>
            <p className="mt-1 text-[11px] text-zinc-400">
              {activeCard.explanation}
            </p>
            <div className="mt-2.5 space-y-1.5">
              {activeCard.options.map((opt) => {
                const selected = selectedCardOptions.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={sendingChat}
                    onClick={() => {
                      if (activeCard.multi_select) {
                        setSelectedCardOptions((prev) =>
                          prev.includes(opt.value)
                            ? prev.filter((x) => x !== opt.value)
                            : [...prev, opt.value],
                        );
                      } else {
                        void handleSendChat({
                          questionKey: activeCard.key,
                          selectedOption: opt.value,
                          decisionMode: "answer",
                        });
                      }
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-left text-[11px] transition-colors",
                      selected
                        ? "border-white bg-white/10 text-white"
                        : "border-white/10 bg-[#08090a] text-zinc-300 hover:border-white/25",
                    )}
                  >
                    <span>{opt.label}</span>
                    {opt.recommended && (
                      <span className="ml-1 shrink-0 font-mono text-[9px] text-emerald-400">
                        REC
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {activeCard.multi_select && selectedCardOptions.length > 0 && (
                <Button
                  size="sm"
                  disabled={sendingChat}
                  onClick={() =>
                    void handleSendChat({
                      questionKey: activeCard.key,
                      multiSelected: selectedCardOptions,
                      selectedOption: selectedCardOptions.join(", "),
                      decisionMode: "answer",
                    })
                  }
                  className="h-7 bg-white text-[11px] text-black hover:bg-zinc-200"
                >
                  <Check className="mr-1 h-3 w-3" />
                  Apply Selected
                </Button>
              )}
              {activeCard.allow_decide && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={sendingChat}
                  onClick={() =>
                    void handleSendChat({
                      questionKey: activeCard.key,
                      decisionMode: "recommend",
                    })
                  }
                  className="h-7 border-white/12 bg-[#08090a] text-[11px]"
                >
                  You decide
                </Button>
              )}
              {activeCard.allow_skip && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={sendingChat}
                  onClick={() =>
                    void handleSendChat({
                      questionKey: activeCard.key,
                      decisionMode: "skip",
                    })
                  }
                  className="h-7 text-[11px] text-zinc-400"
                >
                  Skip
                </Button>
              )}
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      <div className="border-t border-white/[0.08] p-3">
        <div className="rounded-lg border border-white/10 bg-[#0d0e12] p-2">
          <Textarea
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSendChat();
              }
            }}
            rows={2}
            placeholder={
              bundle.files.length > 0
                ? "Modify app (e.g. 'Change theme to black and purple')..."
                : "Answer, ask, or say 'You decide'..."
            }
            className="min-h-[48px] resize-none border-0 bg-transparent p-0.5 text-base text-white placeholder:text-zinc-500 focus-visible:ring-0 md:text-xs"
          />
          <div className="mt-1.5 flex justify-end">
            <Button
              size="sm"
              disabled={sendingChat || !chatInput.trim()}
              onClick={() => void handleSendChat()}
              className="h-7 bg-white px-3 text-[11px] text-black hover:bg-zinc-200"
            >
              {sendingChat ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <Send className="mr-1 h-3 w-3" />
              )}
              Send
            </Button>
          </div>
        </div>
      </div>
    </>
  );

  /* ── RENDER 2: 3-PANE AI DEVELOPMENT ENVIRONMENT ───────────────────────── */
  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#060709] text-zinc-100">
      {/* Top IDE Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#08090c] px-3 py-2.5 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <WorkspaceSidebarTrigger className="shrink-0 text-zinc-300 hover:text-white md:hidden" />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="h-8 px-2 lg:hidden"
            aria-label="Toggle workspace menu"
          >
            <Menu className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setLeftCollapsed((v) => !v)}
            className="hidden h-8 px-2 text-zinc-400 hover:text-white lg:inline-flex"
            aria-label="Toggle left sidebar"
          >
            {leftCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>

          <button
            type="button"
            onClick={() => {
              setBundle(null);
              router.push("/workspace/builder");
            }}
            className="flex items-center gap-2 text-xs font-semibold text-white hover:opacity-80"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-white/[0.05] font-mono text-[11px]">
              B
            </span>
            <span className="hidden sm:inline">App Builder</span>
          </button>

          <span className="text-zinc-600">/</span>

          <Select
            value={proj.id}
            onValueChange={(id) => router.push(`/workspace/builder/${id}`)}
          >
            <SelectTrigger className="h-8 w-[115px] border-white/10 bg-[#101114] text-xs text-white sm:w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id} className="text-xs">
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="hidden md:block">
            <BuilderStatusPill status={proj.status} />
          </div>
          <Badge
            variant="outline"
            className="hidden border-white/12 font-mono text-[10px] text-zinc-400 sm:inline-flex"
          >
            v{proj.active_version}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-label="Export .ZIP"
            onClick={() =>
              void appBuilderApi.downloadZip(proj.id, "full", proj.slug)
            }
            className="h-8 border-white/12 bg-white/[0.04] px-2 text-xs sm:px-3"
          >
            <Download className="h-3.5 w-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">Export .ZIP</span>
          </Button>
          <Button
            size="sm"
            disabled={startingBuild || proj.status === "building"}
            onClick={() => void handleConfirmAndBuild()}
            className="h-8 bg-white px-2.5 text-xs font-semibold text-black hover:bg-zinc-200 sm:px-3"
          >
            {startingBuild || proj.status === "building" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin sm:mr-1.5" />
            ) : (
              <Play className="h-3.5 w-3.5 sm:mr-1.5" />
            )}
            <span className="hidden sm:inline">
              {proj.status === "building" ? "Building..." : "Confirm & Build"}
            </span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setMobileAiOpen(true)}
            className="relative h-8 border-white/12 bg-white/[0.04] px-2.5 text-xs text-zinc-100 xl:hidden"
            aria-label="Open AI Architect"
          >
            <MessageSquare className="h-3.5 w-3.5 sm:mr-1.5" />
            <span className="hidden sm:inline">AI Architect</span>
            {activeCard && (
              <span className="ml-1 size-1.5 rounded-full bg-emerald-400" />
            )}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRightCollapsed((v) => !v)}
            className="hidden h-8 px-2 text-zinc-400 hover:text-white xl:inline-flex"
            aria-label="Toggle AI assistant"
          >
            {rightCollapsed ? (
              <PanelRightOpen className="h-4 w-4" />
            ) : (
              <PanelRightClose className="h-4 w-4" />
            )}
          </Button>
        </div>
      </header>

      {error && (
        <div className="flex items-center justify-between border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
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

      {/* 3-Pane Body */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {mobileMenuOpen && (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
        {/* LEFT SIDEBAR */}
        {(!leftCollapsed || mobileMenuOpen) && (
          <aside
            className={cn(
              "w-52 shrink-0 flex-col border-r border-white/[0.08] bg-[#08090c] p-2.5",
              mobileMenuOpen
                ? "fixed inset-y-12 left-0 z-40 flex"
                : "hidden lg:flex",
            )}
          >
            <div className="space-y-0.5">
              {sidebarNav.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors",
                      active
                        ? "bg-white/[0.09] font-medium text-white"
                        : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </span>
                    {item.badge && (
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[10px]",
                          item.badge === "LIVE"
                            ? "bg-emerald-500/20 text-emerald-400"
                            : "bg-white/[0.07] text-zinc-300",
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-auto border-t border-white/[0.06] pt-3">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setBundle(null);
                  router.push("/workspace/builder");
                }}
                className="h-8 w-full border-white/10 bg-[#0d0e12] text-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                New Application
              </Button>
            </div>
          </aside>
        )}

        {/* CENTER MAIN WORKSPACE */}
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {section === "overview" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
                  <div className="text-[11px] text-zinc-500 uppercase">
                    Category
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white capitalize">
                    {proj.category.replace(/_/g, " ")}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
                  <div className="text-[11px] text-zinc-500 uppercase">
                    Generated Files
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-white">
                    {bundle.files.length}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
                  <div className="text-[11px] text-zinc-500 uppercase">
                    Active Version
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-white">
                    v{proj.active_version}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
                  <div className="text-[11px] text-zinc-500 uppercase">
                    Preview Runtime
                  </div>
                  <div className="mt-2">
                    <BuilderStatusPill status={proj.preview_status} />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-5 text-xs">
                <h2 className="text-base font-semibold text-white">
                  {proj.name}
                </h2>
                <p className="mt-1.5 leading-relaxed text-zinc-400">
                  {proj.description}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => void handleConfirmAndBuild()}
                    className="h-8 bg-white text-xs text-black hover:bg-zinc-200"
                  >
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                    Build Application
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSection("preview")}
                    className="h-8 border-white/12 bg-[#08090a] text-xs"
                  >
                    Open Live Preview
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void appBuilderApi.downloadZip(proj.id, "full", proj.slug)
                    }
                    className="h-8 border-white/12 bg-[#08090a] text-xs"
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Download Complete ZIP
                  </Button>
                </div>
              </div>
            </div>
          )}

          {section === "requirements" && (
            <div className="space-y-4">
              {/* Editable Spec Header */}
              <div className="rounded-xl border border-white/[0.08] bg-[#101114] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Project Requirements & Stack Specification
                    </h2>
                    <p className="text-[11px] text-zinc-400">
                      Every section is editable. Review before launching
                      full-stack code generation.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const imp = await appBuilderApi.improveRequirements(
                          proj.id,
                        );
                        setImproverData(imp);
                      }}
                      className="h-8 border-white/12 bg-[#08090a] text-xs"
                    >
                      <Wand2 className="mr-1.5 h-3.5 w-3.5" />
                      Improve with AI
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const adv = await appBuilderApi.adviseStack(proj.id);
                        setAdvisorData(adv);
                      }}
                      className="h-8 border-white/12 bg-[#08090a] text-xs"
                    >
                      <Cpu className="mr-1.5 h-3.5 w-3.5" />
                      Tech Advisor
                    </Button>
                    <Button
                      size="sm"
                      disabled={savingSpec}
                      onClick={() => void handleSaveSpec()}
                      className="h-8 bg-white/10 text-xs text-white hover:bg-white/20"
                    >
                      {savingSpec ? "Saving..." : "Save Changes"}
                    </Button>
                  </div>
                </div>

                {improverData && (
                  <div className="mt-3 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 text-xs">
                    <div className="mb-2 flex items-center justify-between font-medium text-sky-300">
                      <span>AI Requirements Improver Suggestions</span>
                      <button
                        type="button"
                        onClick={() => setImproverData(null)}
                        className="text-zinc-400 hover:text-white"
                      >
                        Close
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {improverData.missing_features.map((mf) => (
                        <button
                          key={mf}
                          type="button"
                          onClick={() => {
                            if (!specFeatures.includes(mf)) {
                              setSpecFeatures((prev) => [...prev, mf]);
                            }
                          }}
                          className="rounded border border-sky-500/30 bg-[#08090a] px-2.5 py-1 text-[11px] text-sky-200 hover:bg-sky-500/20"
                        >
                          + {mf}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {advisorData && (
                  <div className="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs">
                    <div className="mb-1 flex items-center justify-between font-medium text-emerald-300">
                      <span>AI Technology Advisor</span>
                      <button
                        type="button"
                        onClick={() => setAdvisorData(null)}
                        className="text-zinc-400 hover:text-white"
                      >
                        Close
                      </button>
                    </div>
                    <p className="text-zinc-300">{advisorData.reasoning}</p>
                  </div>
                )}

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Application Name
                    </label>
                    <Input
                      value={specName}
                      onChange={(e) => setSpecName(e.target.value)}
                      className="h-8 border-white/10 bg-[#08090a] text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Backend Runtime
                    </label>
                    <Select
                      value={
                        typeof stackDraft.backend_framework === "string"
                          ? stackDraft.backend_framework
                          : "FastAPI"
                      }
                      onValueChange={(v) =>
                        setStackDraft((prev) => ({
                          ...prev,
                          backend_framework: v,
                        }))
                      }
                    >
                      <SelectTrigger className="h-8 border-white/10 bg-[#08090a] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                        <SelectItem value="FastAPI">
                          FastAPI (Python)
                        </SelectItem>
                        <SelectItem value="Node.js + Express">
                          Node.js + Express
                        </SelectItem>
                        <SelectItem value="Django">Django</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="mt-3">
                  <label className="mb-1 block text-[11px] text-zinc-400">
                    Purpose & Overview
                  </label>
                  <Textarea
                    value={specDesc}
                    onChange={(e) => setSpecDesc(e.target.value)}
                    rows={2}
                    className="border-white/10 bg-[#08090a] text-xs"
                  />
                </div>

                <div className="mt-4">
                  <label className="mb-1.5 block text-[11px] text-zinc-400">
                    Included Features ({specFeatures.length})
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {specFeatures.map((f) => (
                      <Badge
                        key={f}
                        variant="outline"
                        className="border-white/12 bg-[#090a0c] text-[11px] text-zinc-200"
                      >
                        {f}
                        <button
                          type="button"
                          onClick={() =>
                            setSpecFeatures((prev) =>
                              prev.filter((x) => x !== f),
                            )
                          }
                          className="ml-1.5 text-zinc-500 hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <Input
                      value={newFeature}
                      onChange={(e) => setNewFeature(e.target.value)}
                      placeholder="Add a custom feature..."
                      className="h-8 border-white/10 bg-[#08090a] text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!newFeature.trim()}
                      onClick={() => {
                        setSpecFeatures((prev) => [...prev, newFeature.trim()]);
                        setNewFeature("");
                      }}
                      className="h-8 border-white/12 bg-[#08090a] text-xs"
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Add Feature
                    </Button>
                  </div>
                </div>
              </div>

              <BuilderDesignConfigurator
                design={designDraft}
                onChange={setDesignDraft}
                onSave={() => void handleSaveSpec()}
                saving={savingSpec}
              />

              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={startingBuild}
                  onClick={() => void handleConfirmAndBuild()}
                  className="h-9 bg-white px-5 text-xs font-semibold text-black hover:bg-zinc-200"
                >
                  {startingBuild ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Confirm and Build Application
                </Button>
              </div>
            </div>
          )}

          {section === "architecture" && <ArchitecturePanel project={proj} />}

          {section === "files" && (
            <FilesPanel
              projectId={proj.id}
              files={bundle.files}
              onFilesUpdated={async () => {
                await loadBundle(proj.id);
              }}
            />
          )}

          {section === "tasks" && (
            <BuildTasksPanel
              builds={bundle.builds}
              tasks={bundle.tasks}
              onRecoverBuild={async () => {
                await appBuilderApi.recoverBuild(proj.id);
                await loadBundle(proj.id);
              }}
              onStartBuild={handleConfirmAndBuild}
            />
          )}

          {section === "testing" && (
            <TestingSecurityPanel reports={bundle.test_reports} />
          )}

          {section === "preview" && (
            <PreviewAndDownloadPanel
              project={proj}
              versions={bundle.versions}
              previewLogs={bundle.preview_logs}
              onRefreshBundle={async () => {
                await loadBundle(proj.id);
              }}
            />
          )}

          {section === "integrations" && (
            <IntegrationsPanel
              projectId={proj.id}
              integrations={bundle.integrations}
              onUpdated={async () => {
                await loadBundle(proj.id);
              }}
            />
          )}

          {section === "settings" && (
            <div className="max-w-xl space-y-4 rounded-xl border border-white/[0.08] bg-[#101114] p-5 text-xs">
              <h2 className="text-sm font-semibold text-white">
                Project Actions & Management
              </h2>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleDuplicate()}
                  className="h-8 border-white/12 bg-[#08090a] text-xs"
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Duplicate Project
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDeleteTarget(proj)}
                  className="h-8 border-red-500/30 bg-red-500/10 text-xs text-red-300"
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Delete Project
                </Button>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT PANEL: AI SOFTWARE ARCHITECT & ASSISTANT */}
        {!rightCollapsed && (
          <aside className="hidden w-88 shrink-0 flex-col border-l border-white/[0.08] bg-[#08090c] xl:flex">
            {aiArchitectPanelContent}
          </aside>
        )}
      </div>

      {/* Mobile / Tablet AI Architect Drawer */}
      <Sheet open={mobileAiOpen} onOpenChange={setMobileAiOpen}>
        <SheetContent
          side="right"
          className="flex w-full max-w-none flex-col gap-0 border-white/[0.08] bg-[#08090c] p-0 text-zinc-100 sm:max-w-md [&>button]:text-zinc-400"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>AI Architect</SheetTitle>
            <SheetDescription>
              Chat with AI Architect for this application project.
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col pt-2">
            {aiArchitectPanelContent}
          </div>
        </SheetContent>
      </Sheet>

      {/* Delete Project Modal */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="border-white/12 bg-[#0d0e11] text-zinc-100">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-white">
              Delete Project
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-400">
              Permanently delete <strong>{deleteTarget?.name}</strong> and stop
              any running preview server?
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
              disabled={deleting}
              onClick={() => void handleDeleteProject()}
              className="bg-red-600 text-xs text-white hover:bg-red-500"
            >
              Delete Forever
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
