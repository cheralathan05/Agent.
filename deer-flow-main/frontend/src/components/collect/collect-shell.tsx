"use client";

import {
  Activity,
  CheckCircle2,
  Cpu,
  FileText,
  History,
  MessageSquare,
  Plus,
  Settings,
  Table2,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  CollectCollection,
  CollectHealthSummary,
} from "@/core/collect/types";
import { cn } from "@/lib/utils";

import { WorkspaceSidebarTrigger } from "../workspace/workspace-sidebar-trigger";

export type CollectViewTab =
  | "workspace"
  | "execution"
  | "results"
  | "report"
  | "history"
  | "settings";

export function formatCollectValue(value: unknown, fallback = ""): string {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    const joined = value
      .map((item) => formatCollectValue(item))
      .filter(Boolean)
      .join(", ");
    return joined || fallback;
  }
  return JSON.stringify(value);
}

export function CollectStatusPill({ status }: { status: string }) {
  const norm = status.toLowerCase();
  let cls = "border-white/10 bg-white/[0.04] text-zinc-400";
  let dot = "bg-zinc-500";
  if (
    norm === "completed" ||
    norm === "verified" ||
    norm === "fetched" ||
    norm === "online" ||
    norm === "succeeded"
  ) {
    cls = "border-emerald-500/25 bg-emerald-500/10 text-emerald-400";
    dot = "bg-emerald-400";
  } else if (norm === "running" || norm === "queued" || norm === "planned") {
    cls = "border-sky-500/25 bg-sky-500/10 text-sky-400";
    dot = "bg-sky-400";
  } else if (
    norm === "paused" ||
    norm === "partial" ||
    norm === "partially_verified" ||
    norm === "pending" ||
    norm === "unverified"
  ) {
    cls = "border-amber-500/25 bg-amber-500/10 text-amber-400";
    dot = "bg-amber-400";
  } else if (
    norm === "failed" ||
    norm === "conflicting" ||
    norm === "cancelled" ||
    norm === "error"
  ) {
    cls = "border-red-500/25 bg-red-500/10 text-red-400";
    dot = "bg-red-400";
  }

  return (
    <Badge
      variant="outline"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[11px] font-medium tracking-wide uppercase",
        cls,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {status.replace(/_/g, " ")}
    </Badge>
  );
}

interface CollectShellProps {
  activeTab: CollectViewTab;
  onTabChange: (tab: CollectViewTab) => void;
  collections: CollectCollection[];
  currentCollection: CollectCollection | null;
  onSelectCollection: (collectionId: string) => void;
  onNewCollection: () => void;
  health: CollectHealthSummary | null;
  counts?: {
    records?: number;
    sources?: number;
    reports?: number;
    isRunning?: boolean;
  };
  children: ReactNode;
}

export function CollectShell({
  activeTab,
  onTabChange,
  collections,
  currentCollection,
  onSelectCollection,
  onNewCollection,
  health,
  counts,
  children,
}: CollectShellProps) {
  const navItems: Array<{
    id: CollectViewTab;
    label: string;
    icon: typeof MessageSquare;
    badge?: string;
  }> = [
    { id: "workspace", label: "Workspace", icon: MessageSquare },
    {
      id: "execution",
      label: "Live Execution",
      icon: Activity,
      badge: counts?.isRunning ? "LIVE" : undefined,
    },
    {
      id: "results",
      label: "Results",
      icon: Table2,
      badge: counts?.records ? String(counts.records) : undefined,
    },
    {
      id: "report",
      label: "Report",
      icon: FileText,
      badge: counts?.reports ? String(counts.reports) : undefined,
    },
    { id: "history", label: "History", icon: History },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const ollamaOnline = Boolean(health?.ollama?.available);

  return (
    <div className="flex min-h-dvh w-full flex-col bg-[#08090a] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#08090a]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <WorkspaceSidebarTrigger className="shrink-0 text-zinc-300 hover:text-white md:hidden" />
            <Link
              href="/workspace/collect"
              onClick={(e) => {
                if (!currentCollection) {
                  e.preventDefault();
                  onTabChange("workspace");
                }
              }}
              className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-white"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/[0.05] font-mono text-xs text-white">
                C
              </span>
              <span className="tracking-tight">Collect</span>
            </Link>
            <span className="hidden text-xs text-zinc-600 sm:inline">/</span>
            {collections.length > 0 ? (
              <Select
                value={currentCollection?.id ?? ""}
                onValueChange={(val) => {
                  if (val) onSelectCollection(val);
                }}
              >
                <SelectTrigger className="h-8 w-[145px] border-white/[0.08] bg-[#111214] text-xs text-zinc-200 sm:w-[260px]">
                  <SelectValue placeholder="Select research session" />
                </SelectTrigger>
                <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                  {collections.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      <span className="truncate">{c.title}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="text-xs text-zinc-500">
                Autonomous Research Platform
              </span>
            )}
            {currentCollection && (
              <div className="hidden md:block">
                <CollectStatusPill status={currentCollection.status} />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div
              className={cn(
                "hidden items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] sm:inline-flex",
                ollamaOnline
                  ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-400"
                  : "border-amber-500/20 bg-amber-500/5 text-amber-400",
              )}
              title={
                ollamaOnline
                  ? `Local Ollama connected (${health?.ollama?.model_tag ?? "qwen3:8b"})`
                  : "Ollama qwen3:8b offline — deterministic fallback active"
              }
            >
              <Cpu className="h-3 w-3" />
              <span>{health?.ollama?.model_tag ?? "qwen3:8b"}</span>
              {ollamaOnline && <CheckCircle2 className="h-3 w-3" />}
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={onNewCollection}
              className="h-8 border-white/12 bg-white/[0.04] text-xs text-zinc-100 hover:bg-white/[0.09] hover:text-white"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Research
            </Button>
          </div>
        </div>

        <nav className="mx-auto flex w-full max-w-[1440px] items-center gap-1 overflow-x-auto px-4 sm:px-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors",
                  active
                    ? "border-white text-white"
                    : "border-transparent text-zinc-400 hover:text-zinc-200",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge && (
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-[10px]",
                      item.badge === "LIVE"
                        ? "bg-sky-500/20 text-sky-400"
                        : "bg-white/[0.07] text-zinc-300",
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 py-5 sm:px-6">
        {children}
      </main>
    </div>
  );
}
