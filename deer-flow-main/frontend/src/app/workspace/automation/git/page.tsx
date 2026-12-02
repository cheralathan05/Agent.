"use client";

import {
  Check,
  Download,
  GitBranch,
  GitCommit,
  GitCompare,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
  GitDiffViewer,
  LiveTerminalPanel,
  StatusBadge,
} from "@/components/automation/automation-shell";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";
import type {
  GitBranchInfo,
  GitCommitItem,
  GitFileStatus,
  GitStatusResponse,
} from "@/core/dev-automation/types";

export default function GitManagerPage() {
  const { selectedProject, selectedProjectId, refreshAll } = useDevAutomation();

  const [statusData, setStatusData] = useState<GitStatusResponse | null>(null);
  const [branches, setBranches] = useState<GitBranchInfo[]>([]);
  const [commits, setCommits] = useState<GitCommitItem[]>([]);
  const [remotes, setRemotes] = useState<
    Array<{ name: string; fetch?: string; push?: string }>
  >([]);
  const [diffText, setDiffText] = useState("");
  const [diffTarget, setDiffTarget] = useState<{
    file?: string;
    staged?: boolean;
  }>({});
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastOutput, setLastOutput] = useState<{
    title: string;
    output: string;
    status: string;
    command: string;
  } | null>(null);

  const [commitMessage, setCommitMessage] = useState("");
  const [newBranchName, setNewBranchName] = useState("");
  const [remoteName, setRemoteName] = useState("origin");
  const [remoteUrl, setRemoteUrl] = useState("");

  const [compareBase, setCompareBase] = useState("");
  const [compareHead, setCompareHead] = useState("");
  const [compareResult, setCompareResult] = useState<{
    diff_stat: string;
    commits: string[];
  } | null>(null);

  const [commitDetailModal, setCommitDetailModal] = useState<{
    hash: string;
    detail: string;
  } | null>(null);
  const [deleteBranchTarget, setDeleteBranchTarget] = useState<string | null>(
    null,
  );

  const loadGitData = useCallback(async () => {
    if (!selectedProjectId || !selectedProject?.is_git_repo) {
      setStatusData(null);
      setBranches([]);
      setCommits([]);
      setRemotes([]);
      setDiffText("");
      return;
    }
    setLoading(true);
    try {
      const [statusRes, branchRes, logRes, remoteRes, diffRes] =
        await Promise.all([
          devAutomationApi.getGitStatus(selectedProjectId),
          devAutomationApi.getGitBranches(selectedProjectId),
          devAutomationApi.getGitLog(selectedProjectId, 40),
          devAutomationApi.getGitRemotes(selectedProjectId),
          devAutomationApi.getGitDiff(selectedProjectId, diffTarget),
        ]);
      setStatusData(statusRes);
      setBranches(branchRes.branches);
      setCommits(logRes.commits);
      setRemotes(remoteRes.remotes);
      setDiffText(diffRes.diff);
      if (!compareBase && branchRes.branches.length > 0) {
        const current = branchRes.branches.find((b) => b.current);
        setCompareBase(current?.name ?? branchRes.branches[0]!.name);
        setCompareHead(branchRes.branches[0]!.name);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load Git state",
      );
    } finally {
      setLoading(false);
    }
  }, [
    selectedProjectId,
    selectedProject?.is_git_repo,
    diffTarget,
    compareBase,
  ]);

  useEffect(() => {
    void loadGitData();
  }, [loadGitData]);

  const inspectDiff = async (file?: string, staged?: boolean) => {
    if (!selectedProjectId) return;
    setDiffTarget({ file, staged });
    try {
      const res = await devAutomationApi.getGitDiff(selectedProjectId, {
        file,
        staged,
      });
      setDiffText(res.diff);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load diff");
    }
  };

  const runAction = async (
    label: string,
    fn: () => Promise<{
      execution: {
        title: string;
        output: string;
        status: string;
        command: string;
      };
      requires_approval?: boolean;
      result?: { commit_hash?: string };
    }>,
    after?: () => void,
  ) => {
    setBusyAction(label);
    try {
      const res = await fn();
      setLastOutput({
        title: res.execution.title,
        output: res.execution.output,
        status: res.execution.status,
        command: res.execution.command,
      });
      if (res.requires_approval) {
        toast.warning(
          "Push requires approval. Review it in Execution History.",
        );
      } else {
        toast.success(
          res.result?.commit_hash
            ? `${label} succeeded (${res.result.commit_hash.slice(0, 7)})`
            : `${label} succeeded`,
        );
      }
      after?.();
      await Promise.all([loadGitData(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `${label} failed`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCompare = async () => {
    if (!selectedProjectId || !compareBase || !compareHead) return;
    setBusyAction("compare");
    try {
      const res = await devAutomationApi.compareBranches(
        selectedProjectId,
        compareBase,
        compareHead,
      );
      if (!res.ok) {
        toast.error(res.error ?? "Branch comparison failed");
        return;
      }
      setCompareResult({ diff_stat: res.diff_stat, commits: res.commits });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Compare failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenCommitDetail = async (hash: string) => {
    if (!selectedProjectId) return;
    try {
      const res = await devAutomationApi.getGitCommitDetail(
        selectedProjectId,
        hash,
      );
      setCommitDetailModal({ hash, detail: res.detail });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load commit detail",
      );
    }
  };

  const handleAddRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !remoteName.trim() || !remoteUrl.trim()) return;
    await runAction(
      "Add remote",
      () =>
        devAutomationApi.gitAddRemote(
          selectedProjectId,
          remoteName.trim(),
          remoteUrl.trim(),
        ),
      () => setRemoteUrl(""),
    );
  };

  if (!selectedProject) {
    return (
      <AutomationShell
        title="Git Manager"
        description="Inspect working tree changes, diffs, commits, branches, and remotes."
        breadcrumb="Git Manager"
      >
        <EmptyStateCard
          title="No project selected"
          description="Register and select a local Git repository first."
          action={
            <Button size="sm" asChild>
              <Link href="/workspace/automation/projects">Open Projects</Link>
            </Button>
          }
        />
      </AutomationShell>
    );
  }

  if (!selectedProject.is_git_repo) {
    return (
      <AutomationShell
        title="Git Manager"
        description="Inspect working tree changes, diffs, commits, branches, and remotes."
        breadcrumb="Git Manager"
      >
        <EmptyStateCard
          title={`${selectedProject.display_name} is not a Git repository`}
          description={`Directory ${selectedProject.local_path} does not contain a .git folder.`}
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void devAutomationApi.refreshProject(selectedProject.id)
              }
            >
              Re-inspect Project
            </Button>
          }
        />
      </AutomationShell>
    );
  }

  const stagedFiles = statusData?.files.filter((f) => f.staged) ?? [];
  const unstagedFiles =
    statusData?.files.filter((f) => f.unstaged || f.untracked) ?? [];
  const conflictedFiles = statusData?.conflicts ?? [];

  const renderFileRow = (file: GitFileStatus, mode: "staged" | "unstaged") => (
    <div
      key={`${mode}-${file.path}`}
      className="border-border hover:bg-secondary/30 flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-xs"
    >
      <button
        type="button"
        onClick={() => void inspectDiff(file.path, mode === "staged")}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        <Badge
          variant="outline"
          className="h-5 w-7 shrink-0 justify-center font-mono text-[10px]"
        >
          {mode === "staged"
            ? file.index_status || "M"
            : file.untracked
              ? "??"
              : file.worktree_status || "M"}
        </Badge>
        <span className="truncate font-mono">{file.path}</span>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-[11px]"
          onClick={() => void inspectDiff(file.path, mode === "staged")}
        >
          Diff
        </Button>
        {mode === "unstaged" ? (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[11px]"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction(`Stage ${file.path}`, () =>
                devAutomationApi.gitStage(selectedProject.id, [file.path]),
              )
            }
          >
            Stage
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[11px]"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction(`Unstage ${file.path}`, () =>
                devAutomationApi.gitUnstage(selectedProject.id, [file.path]),
              )
            }
          >
            Unstage
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <AutomationShell
      title={`Git Manager — ${selectedProject.display_name}`}
      description={selectedProject.local_path}
      breadcrumb="Git Manager"
      actions={
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={loading}
            onClick={() => void loadGitData()}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction("Git Fetch", () =>
                devAutomationApi.gitFetch(selectedProject.id),
              )
            }
          >
            Fetch
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction("Git Pull", () =>
                devAutomationApi.gitPull(selectedProject.id),
              )
            }
          >
            <Download className="size-3.5" />
            Pull
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction("Git Push", () =>
                devAutomationApi.gitPush(selectedProject.id),
              )
            }
          >
            <Upload className="size-3.5" />
            Push
          </Button>
        </div>
      }
    >
      {/* Repository Branch & Sync Status Strip */}
      <div className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 font-mono">
            <GitBranch className="size-3.5" />
            <span className="font-semibold">
              {statusData?.branch ?? selectedProject.current_branch ?? "HEAD"}
            </span>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            ↑ {statusData?.ahead ?? 0} ahead · ↓ {statusData?.behind ?? 0}{" "}
            behind
          </Badge>
          <Badge variant="outline" className="font-mono text-[11px]">
            {stagedFiles.length} staged · {unstagedFiles.length} unstaged
          </Badge>
          {conflictedFiles.length > 0 && <StatusBadge status="error" />}
        </div>
        {conflictedFiles.length > 0 && (
          <span className="text-xs text-red-500">
            Merge conflicts in: {conflictedFiles.join(", ")}
          </span>
        )}
      </div>

      <Tabs defaultValue="changes" className="space-y-4">
        <TabsList>
          <TabsTrigger value="changes">Working Tree & Diff</TabsTrigger>
          <TabsTrigger value="branches">
            Branches ({branches.length})
          </TabsTrigger>
          <TabsTrigger value="commits">Commits ({commits.length})</TabsTrigger>
          <TabsTrigger value="compare">Compare Branches</TabsTrigger>
          <TabsTrigger value="remotes">Remotes ({remotes.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="changes" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left Column: Staged, Unstaged & Commit Box */}
            <div className="space-y-4 lg:col-span-5">
              <div className="border-border bg-card space-y-3 rounded-lg border p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wider uppercase">
                    Commit Changes
                  </h3>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    disabled={busyAction !== null || unstagedFiles.length === 0}
                    onClick={() =>
                      void runAction("Stage All", () =>
                        devAutomationApi.gitStage(selectedProject.id, ["."]),
                      )
                    }
                  >
                    Stage All
                  </Button>
                </div>
                <Textarea
                  rows={3}
                  placeholder="Enter commit message (e.g. feat: add git validation)"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  className="font-mono text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground text-[11px]">
                    {stagedFiles.length > 0
                      ? `${stagedFiles.length} staged file(s) ready`
                      : "Stage files or commit all tracked changes"}
                  </span>
                  <Button
                    size="sm"
                    disabled={busyAction !== null || !commitMessage.trim()}
                    onClick={() =>
                      void runAction(
                        "Git Commit",
                        () =>
                          devAutomationApi.gitCommit(
                            selectedProject.id,
                            commitMessage.trim(),
                            stagedFiles.length === 0 && unstagedFiles.length > 0
                              ? unstagedFiles.map((f) => f.path)
                              : undefined,
                          ),
                        () => setCommitMessage(""),
                      )
                    }
                  >
                    <GitCommit className="mr-1.5 size-3.5" />
                    Commit
                  </Button>
                </div>
              </div>

              <div className="border-border bg-card space-y-2 rounded-lg border p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wider uppercase">
                    Staged ({stagedFiles.length})
                  </h3>
                  {stagedFiles.length > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 text-[11px]"
                      onClick={() =>
                        void runAction("Unstage All", () =>
                          devAutomationApi.gitUnstage(
                            selectedProject.id,
                            stagedFiles.map((f) => f.path),
                          ),
                        )
                      }
                    >
                      Unstage All
                    </Button>
                  )}
                </div>
                <div className="max-h-56 space-y-1.5 overflow-y-auto">
                  {stagedFiles.length === 0 ? (
                    <p className="text-muted-foreground py-3 text-center text-xs">
                      No staged changes.
                    </p>
                  ) : (
                    stagedFiles.map((f) => renderFileRow(f, "staged"))
                  )}
                </div>
              </div>

              <div className="border-border bg-card space-y-2 rounded-lg border p-4">
                <h3 className="text-xs font-semibold tracking-wider uppercase">
                  Unstaged & Untracked ({unstagedFiles.length})
                </h3>
                <div className="max-h-64 space-y-1.5 overflow-y-auto">
                  {unstagedFiles.length === 0 ? (
                    <p className="text-muted-foreground py-3 text-center text-xs">
                      Working tree is clean.
                    </p>
                  ) : (
                    unstagedFiles.map((f) => renderFileRow(f, "unstaged"))
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Live Diff Viewer */}
            <div className="space-y-3 lg:col-span-7">
              <div className="flex items-center justify-between">
                <div className="font-mono text-xs">
                  {diffTarget.file ? (
                    <span>
                      Diff: <strong>{diffTarget.file}</strong>{" "}
                      {diffTarget.staged ? "(staged)" : "(working tree)"}
                    </span>
                  ) : (
                    <span>Full Working Tree Diff</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={!diffTarget.staged ? "secondary" : "outline"}
                    className="h-7 text-[11px]"
                    onClick={() => void inspectDiff(undefined, false)}
                  >
                    All Unstaged
                  </Button>
                  <Button
                    size="sm"
                    variant={diffTarget.staged ? "secondary" : "outline"}
                    className="h-7 text-[11px]"
                    onClick={() => void inspectDiff(undefined, true)}
                  >
                    All Staged
                  </Button>
                </div>
              </div>
              <GitDiffViewer diff={diffText} />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="branches" className="space-y-4">
          <div className="border-border bg-card flex flex-wrap items-center gap-2 rounded-lg border p-4">
            <Input
              placeholder="New branch name (e.g. feature/automation-ui)"
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              className="max-w-sm font-mono text-xs"
            />
            <Button
              size="sm"
              disabled={busyAction !== null || !newBranchName.trim()}
              onClick={() =>
                void runAction(
                  "Create Branch",
                  () =>
                    devAutomationApi.gitCreateBranch(
                      selectedProject.id,
                      newBranchName.trim(),
                      true,
                    ),
                  () => setNewBranchName(""),
                )
              }
            >
              <Plus className="mr-1.5 size-3.5" />
              Create & Checkout
            </Button>
          </div>

          <div className="border-border bg-card divide-border divide-y rounded-lg border">
            {branches.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-xs">
                No branches reported.
              </p>
            ) : (
              branches.map((branch) => (
                <div
                  key={branch.name}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <GitBranch className="text-muted-foreground size-3.5" />
                    <span className="font-mono font-medium">{branch.name}</span>
                    {branch.current && (
                      <Badge
                        variant="outline"
                        className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-500"
                      >
                        <Check className="mr-1 size-3" />
                        Current
                      </Badge>
                    )}
                    {branch.upstream && (
                      <span className="text-muted-foreground font-mono text-[11px]">
                        → {branch.upstream}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground font-mono text-[11px]">
                      {branch.commit.slice(0, 8)}
                    </span>
                    {!branch.current && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runAction(`Checkout ${branch.name}`, () =>
                              devAutomationApi.gitCheckout(
                                selectedProject.id,
                                branch.name,
                              ),
                            )
                          }
                        >
                          Checkout
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-red-500 hover:text-red-400"
                          onClick={() => setDeleteBranchTarget(branch.name)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="commits" className="space-y-2">
          <div className="border-border bg-card divide-border divide-y rounded-lg border">
            {commits.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-xs">
                No commits found.
              </p>
            ) : (
              commits.map((c) => (
                <button
                  key={c.hash}
                  type="button"
                  onClick={() => void handleOpenCommitDetail(c.hash)}
                  className="hover:bg-secondary/30 flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <code className="text-muted-foreground font-mono text-[11px]">
                        {c.short_hash}
                      </code>
                      <span className="truncate font-medium">{c.subject}</span>
                    </div>
                    <p className="text-muted-foreground text-[11px]">
                      {c.author_name} ({c.author_email})
                    </p>
                  </div>
                  <span className="text-muted-foreground font-mono text-[11px]">
                    {c.date ? new Date(c.date).toLocaleString() : ""}
                  </span>
                </button>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="compare" className="space-y-4">
          <div className="border-border bg-card flex flex-wrap items-center gap-3 rounded-lg border p-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Base:</span>
              <Select value={compareBase} onValueChange={setCompareBase}>
                <SelectTrigger className="h-8 w-44 font-mono text-xs">
                  <SelectValue placeholder="Base branch" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem
                      key={b.name}
                      value={b.name}
                      className="font-mono text-xs"
                    >
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Compare:</span>
              <Select value={compareHead} onValueChange={setCompareHead}>
                <SelectTrigger className="h-8 w-44 font-mono text-xs">
                  <SelectValue placeholder="Head branch" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem
                      key={b.name}
                      value={b.name}
                      className="font-mono text-xs"
                    >
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              size="sm"
              disabled={!compareBase || !compareHead || busyAction !== null}
              onClick={() => void handleCompare()}
            >
              <GitCompare className="mr-1.5 size-3.5" />
              Compare
            </Button>
          </div>
          {compareResult && (
            <div className="space-y-3">
              <div className="border-border bg-card rounded-lg border p-4">
                <h4 className="mb-2 text-xs font-semibold tracking-wider uppercase">
                  Commits ({compareResult.commits.length})
                </h4>
                {compareResult.commits.length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    No divergent commits between branches.
                  </p>
                ) : (
                  <ul className="space-y-1 font-mono text-xs">
                    {compareResult.commits.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                )}
              </div>
              <LiveTerminalPanel
                title="Diff Summary (--stat)"
                output={compareResult.diff_stat || "Identical trees."}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="remotes" className="space-y-4">
          <form
            onSubmit={(e) => void handleAddRemote(e)}
            className="border-border bg-card flex flex-wrap items-center gap-2 rounded-lg border p-4"
          >
            <Input
              placeholder="Remote name (e.g. origin)"
              value={remoteName}
              onChange={(e) => setRemoteName(e.target.value)}
              className="w-40 font-mono text-xs"
            />
            <Input
              placeholder="https://github.com/owner/repo.git"
              value={remoteUrl}
              onChange={(e) => setRemoteUrl(e.target.value)}
              className="min-w-64 flex-1 font-mono text-xs"
            />
            <Button
              type="submit"
              size="sm"
              disabled={
                busyAction !== null || !remoteName.trim() || !remoteUrl.trim()
              }
            >
              Add Remote
            </Button>
          </form>

          <div className="border-border bg-card divide-border divide-y rounded-lg border">
            {remotes.length === 0 ? (
              <p className="text-muted-foreground p-6 text-center text-xs">
                No Git remotes configured for this repository.
              </p>
            ) : (
              remotes.map((r) => (
                <div
                  key={r.name}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <span className="font-mono font-semibold">{r.name}</span>
                  <div className="text-muted-foreground space-y-0.5 text-right font-mono text-[11px]">
                    {r.fetch && <div>fetch: {r.fetch}</div>}
                    {r.push && <div>push: {r.push}</div>}
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>
      </Tabs>

      {lastOutput && (
        <LiveTerminalPanel
          title={lastOutput.title}
          command={lastOutput.command}
          output={lastOutput.output}
          status={lastOutput.status}
        />
      )}

      {/* Commit Detail Modal */}
      <Dialog
        open={commitDetailModal !== null}
        onOpenChange={(open) => !open && setCommitDetailModal(null)}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-mono text-sm">
              Commit {commitDetailModal?.hash.slice(0, 10)}
            </DialogTitle>
            <DialogDescription>
              Full commit metadata and patch
            </DialogDescription>
          </DialogHeader>
          <pre className="bg-background border-border max-h-[65vh] overflow-auto rounded-md border p-3 font-mono text-xs whitespace-pre-wrap">
            {commitDetailModal?.detail}
          </pre>
        </DialogContent>
      </Dialog>

      {/* Delete Branch Confirmation Modal */}
      <Dialog
        open={deleteBranchTarget !== null}
        onOpenChange={(open) => !open && setDeleteBranchTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete local branch</DialogTitle>
            <DialogDescription>
              Delete branch <code>{deleteBranchTarget}</code>? Unmerged commits
              will block non-forced deletion.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteBranchTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const target = deleteBranchTarget;
                setDeleteBranchTarget(null);
                if (target) {
                  void runAction(`Delete branch ${target}`, () =>
                    devAutomationApi.gitDeleteBranch(
                      selectedProject.id,
                      target,
                      false,
                    ),
                  );
                }
              }}
            >
              Delete Branch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AutomationShell>
  );
}
