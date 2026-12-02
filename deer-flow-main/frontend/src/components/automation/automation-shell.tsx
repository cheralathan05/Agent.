"use client";

import {
  Bell,
  ChevronRight,
  Laptop,
  RefreshCw,
  Search,
  ShieldAlert,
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
import { useDevAutomation } from "@/core/dev-automation/context";
import { OPEN_SEARCH_EVENT } from "@/core/search/api";
import { cn } from "@/lib/utils";

import { WorkspaceSidebarTrigger } from "../workspace/workspace-sidebar-trigger";

export function StatusBadge({ status }: { status: string }) {
  const norm = status.toLowerCase();
  let cls = "border-border bg-secondary text-muted-foreground";
  if (
    norm === "succeeded" ||
    norm === "online" ||
    norm === "connected" ||
    norm === "approved" ||
    norm === "active"
  ) {
    cls = "border-emerald-500/30 bg-emerald-500/10 text-emerald-500";
  } else if (
    norm === "failed" ||
    norm === "error" ||
    norm === "rejected" ||
    norm === "expired"
  ) {
    cls = "border-red-500/30 bg-red-500/10 text-red-500";
  } else if (
    norm === "awaiting_approval" ||
    norm === "pending" ||
    norm === "warning" ||
    norm === "missed" ||
    norm === "paused" ||
    norm === "skipped" ||
    norm === "no_changes"
  ) {
    cls = "border-amber-500/30 bg-amber-500/10 text-amber-500";
  } else if (norm === "running" || norm === "info") {
    cls = "border-blue-500/30 bg-blue-500/10 text-blue-500";
  }

  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-md px-2 py-0.5 font-mono text-[11px] font-medium tracking-wide uppercase",
        cls,
      )}
    >
      {status.replace(/_/g, " ")}
    </Badge>
  );
}

export function ProjectSelector({ className }: { className?: string }) {
  const { projects, selectedProjectId, setSelectedProjectId } =
    useDevAutomation();

  if (projects.length === 0) {
    return (
      <Button variant="outline" size="sm" asChild className={className}>
        <Link href="/workspace/automation/projects">Add Local Project</Link>
      </Button>
    );
  }

  return (
    <Select
      value={selectedProjectId ?? ""}
      onValueChange={(val) => setSelectedProjectId(val || null)}
    >
      <SelectTrigger className={cn("h-8 w-44 text-xs sm:w-52", className)}>
        <SelectValue placeholder="Select project…" />
      </SelectTrigger>
      <SelectContent>
        {projects.map((p) => (
          <SelectItem key={p.id} value={p.id} className="text-xs">
            <span className="font-medium">{p.display_name}</span>
            {p.current_branch ? (
              <span className="text-muted-foreground ml-2 font-mono text-[10px]">
                ({p.current_branch})
              </span>
            ) : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface AutomationShellProps {
  title: string;
  description: string;
  breadcrumb: string;
  showProjectSelector?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}

export function AutomationShell({
  title,
  description,
  breadcrumb,
  showProjectSelector = true,
  actions,
  children,
}: AutomationShellProps) {
  const { onlineDevicesCount, overview, refreshAll } = useDevAutomation();
  const unread = overview?.counts.unread_notifications ?? 0;
  const pendingApprovals = overview?.counts.pending_approvals ?? 0;

  return (
    <div className="bg-background flex h-full min-h-0 flex-col overflow-hidden">
      {/* Top Shared Header */}
      <header className="border-border bg-card/60 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-3 backdrop-blur-sm sm:px-6">
        <div className="flex min-w-0 items-start gap-2">
          <WorkspaceSidebarTrigger className="mt-0.5 shrink-0 md:hidden" />
          <div className="min-w-0">
            <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 font-mono text-[11px] tracking-wider uppercase">
              <Link
                href="/workspace/automation"
                className="hover:text-foreground"
              >
                LuminaAI
              </Link>
              <ChevronRight className="size-3" />
              <span>Developer Automation</span>
              <ChevronRight className="size-3" />
              <span className="text-foreground">{breadcrumb}</span>
            </div>
            <div className="mt-1 flex items-center gap-3">
              <h1 className="text-foreground text-lg font-semibold tracking-tight">
                {title}
              </h1>
            </div>
            <p className="text-muted-foreground text-xs">{description}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showProjectSelector && <ProjectSelector />}

          <Button
            variant="outline"
            size="sm"
            onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH_EVENT))}
            title="Open Command Palette (Ctrl/Cmd+K)"
            className="h-8 gap-1.5 text-xs"
          >
            <Search className="size-3.5" />
            <span className="hidden md:inline">Search</span>
          </Button>

          {pendingApprovals > 0 && (
            <Button
              variant="outline"
              size="sm"
              asChild
              className="h-8 gap-1.5 border-amber-500/40 bg-amber-500/10 text-xs text-amber-500 hover:bg-amber-500/20"
            >
              <Link href="/workspace/automation/history?status=awaiting_approval">
                <ShieldAlert className="size-3.5" />
                <span>{pendingApprovals} Approval</span>
              </Link>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            asChild
            className="h-8 gap-1.5 text-xs"
          >
            <Link href="/workspace/automation/notifications">
              <Bell className="size-3.5" />
              <span>{unread}</span>
            </Link>
          </Button>

          <Button
            variant="outline"
            size="sm"
            asChild
            className="h-8 gap-1.5 text-xs"
          >
            <Link href="/workspace/automation/agent">
              <span
                className={cn(
                  "size-2 rounded-full",
                  onlineDevicesCount > 0
                    ? "bg-emerald-500"
                    : "bg-muted-foreground/40",
                )}
              />
              <Laptop className="size-3.5" />
              <span>
                {onlineDevicesCount > 0
                  ? `${onlineDevicesCount} Online`
                  : "Agent Offline"}
              </span>
            </Link>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => void refreshAll()}
            aria-label="Refresh automation state"
            className="size-8"
          >
            <RefreshCw className="size-3.5" />
          </Button>

          {actions}
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        <div className="mx-auto max-w-7xl space-y-6">{children}</div>
      </main>
    </div>
  );
}

export function LiveTerminalPanel({
  title = "Output",
  output,
  status,
  command,
}: {
  title?: string;
  output: string;
  status?: string;
  command?: string;
}) {
  return (
    <div className="border-border bg-card overflow-hidden rounded-lg border">
      <div className="border-border bg-secondary/40 flex items-center justify-between border-b px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-xs font-medium">{title}</span>
          {command && (
            <code className="text-muted-foreground truncate font-mono text-[11px]">
              $ {command}
            </code>
          )}
        </div>
        {status && <StatusBadge status={status} />}
      </div>
      <pre className="bg-background text-foreground max-h-96 overflow-auto p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap">
        {output || "No output captured."}
      </pre>
    </div>
  );
}

export function GitDiffViewer({ diff }: { diff: string }) {
  if (!diff.trim()) {
    return (
      <div className="border-border bg-card text-muted-foreground rounded-lg border p-6 text-center text-xs">
        No diff lines to display for this selection.
      </div>
    );
  }
  const lines = diff.split("\n");
  return (
    <div className="border-border bg-background max-h-[520px] overflow-auto rounded-lg border font-mono text-xs">
      {lines.map((line, idx) => {
        let cls = "text-foreground/90";
        if (line.startsWith("+") && !line.startsWith("+++")) {
          cls = "bg-emerald-500/10 text-emerald-400";
        } else if (line.startsWith("-") && !line.startsWith("---")) {
          cls = "bg-red-500/10 text-red-400";
        } else if (line.startsWith("@@")) {
          cls = "bg-blue-500/10 text-blue-400";
        } else if (line.startsWith("diff ") || line.startsWith("index ")) {
          cls = "text-muted-foreground";
        }
        return (
          <div key={idx} className={cn("px-3 py-0.5 whitespace-pre", cls)}>
            {line || " "}
          </div>
        );
      })}
    </div>
  );
}

export function EmptyStateCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border-border bg-card flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-12 text-center">
      <h3 className="text-foreground text-sm font-semibold">{title}</h3>
      <p className="text-muted-foreground mt-1 max-w-md text-xs leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
