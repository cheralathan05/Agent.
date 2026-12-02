"use client";

import {
  ExternalLink,
  GitBranch,
  GitPullRequest,
  Link2,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

function asText(value: unknown, fallback = ""): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return fallback;
}

import {
  AutomationShell,
  EmptyStateCard,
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
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";
import type {
  DevGitHubConnection,
  DevGitHubRepository,
} from "@/core/dev-automation/types";

export default function GitHubIntegrationPage() {
  const { projects, onlineDevicesCount, refreshAll } = useDevAutomation();
  const [connection, setConnection] = useState<DevGitHubConnection | null>(
    null,
  );
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [repos, setRepos] = useState<DevGitHubRepository[]>([]);
  const [usernameInput, setUsernameInput] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  const [selectedRepo, setSelectedRepo] = useState<DevGitHubRepository | null>(
    null,
  );
  const [repoDetails, setRepoDetails] = useState<{
    branches: Array<{ name: string; protected?: boolean }>;
    commits: Array<Record<string, unknown>>;
    pull_requests: Array<Record<string, unknown>>;
    issues: Array<Record<string, unknown>>;
    workflow_runs: Array<Record<string, unknown>>;
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const loadStatusAndRepos = useCallback(async () => {
    setLoading(true);
    try {
      const status = await devAutomationApi.getGitHubStatus();
      setConnection(status.connection);
      setOauthConfigured(status.oauth_configured);
      if (status.connection) {
        const repoRes = await devAutomationApi.listGitHubRepos();
        setRepos(repoRes.repositories);
      } else {
        setRepos([]);
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load GitHub status",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatusAndRepos();
  }, [loadStatusAndRepos]);

  const handleOAuthStart = async () => {
    setBusy(true);
    try {
      const res = await devAutomationApi.startGitHubOAuth();
      window.location.href = res.authorize_url;
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "GitHub OAuth not configured",
      );
      setBusy(false);
    }
  };

  const handleConnectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusy(true);
    try {
      await devAutomationApi.connectGitHubToken(tokenInput.trim());
      setTokenInput("");
      await devAutomationApi.syncGitHubRepos();
      toast.success("Connected GitHub account and synced repositories.");
      await Promise.all([loadStatusAndRepos(), refreshAll()]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "GitHub token verification failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConnectUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;
    setBusy(true);
    try {
      await devAutomationApi.connectGitHubUsername(usernameInput.trim());
      setUsernameInput("");
      await devAutomationApi.syncGitHubRepos();
      toast.success(
        "Connected GitHub username (public read-only) and synced repositories.",
      );
      await Promise.all([loadStatusAndRepos(), refreshAll()]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "GitHub username lookup failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConnectLocalAgent = async () => {
    setBusy(true);
    try {
      await devAutomationApi.connectGitHubFromLocalAgent();
      await devAutomationApi.syncGitHubRepos();
      toast.success(
        "Imported GitHub session from Windows Local Agent (`gh auth`) and synced repositories.",
      );
      await Promise.all([loadStatusAndRepos(), refreshAll()]);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not read GitHub session from Local Agent",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSyncRepos = async () => {
    setBusy(true);
    try {
      const res = await devAutomationApi.syncGitHubRepos();
      setRepos(res.repositories);
      toast.success(`Synced ${res.repositories.length} GitHub repositories.`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to sync repositories",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnectOpen(false);
    setBusy(true);
    try {
      await devAutomationApi.disconnectGitHub();
      setSelectedRepo(null);
      setRepoDetails(null);
      toast.success("GitHub account disconnected.");
      await Promise.all([loadStatusAndRepos(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Disconnect failed");
    } finally {
      setBusy(false);
    }
  };

  const handleLinkProject = async (repoId: string, projectId: string) => {
    try {
      const res = await devAutomationApi.linkGitHubRepo(
        repoId,
        projectId === "__none__" ? null : projectId,
      );
      setRepos((prev) =>
        prev.map((r) => (r.id === repoId ? res.repository : r)),
      );
      toast.success("Updated repository-project link.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to link repo");
    }
  };

  const inspectRepository = async (repo: DevGitHubRepository) => {
    setSelectedRepo(repo);
    setDetailsLoading(true);
    setRepoDetails(null);
    const [owner, repoName] = repo.full_name.split("/");
    if (!owner || !repoName) {
      setDetailsLoading(false);
      return;
    }
    try {
      const details = await devAutomationApi.getGitHubRepoDetails(
        owner,
        repoName,
      );
      setRepoDetails(details);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to inspect repository",
      );
    } finally {
      setDetailsLoading(false);
    }
  };

  return (
    <AutomationShell
      title="GitHub Integration"
      description="Connect your GitHub identity, link remote repositories to local projects, and inspect PRs, issues, and Actions runs."
      breadcrumb="GitHub"
      showProjectSelector={false}
      actions={
        connection ? (
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={busy}
            onClick={() => void handleSyncRepos()}
          >
            <RefreshCw className="size-3.5" />
            Sync Repositories
          </Button>
        ) : undefined
      }
    >
      {/* Account Connection Card */}
      <section className="border-border bg-card rounded-lg border p-5">
        {loading ? (
          <p className="text-muted-foreground text-xs">
            Checking GitHub connection…
          </p>
        ) : connection ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="border-border bg-secondary flex size-10 items-center justify-center rounded-full border font-mono text-sm font-semibold">
                {connection.username.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    @{connection.username}
                  </span>
                  <StatusBadge status={connection.status} />
                </div>
                <p className="text-muted-foreground text-xs">
                  Token type: {connection.token_type} · Scopes:{" "}
                  {connection.scopes_json.length > 0
                    ? connection.scopes_json.join(", ")
                    : "default"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleSyncRepos()}
                disabled={busy}
              >
                <RefreshCw className="mr-1.5 size-3.5" />
                Sync Repos
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="text-red-500 hover:text-red-400"
                onClick={() => setDisconnectOpen(true)}
                disabled={busy}
              >
                <Unlink className="mr-1.5 size-3.5" />
                Disconnect
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold">
                  Connect GitHub Account
                </h2>
                <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
                  Choose any verified GitHub connection method: quick public{" "}
                  <strong>GitHub Username</strong> lookup, one-click import from
                  your <strong>Windows Local Agent</strong> (<code>gh</code>{" "}
                  CLI), <strong>Personal Access Token</strong>, or{" "}
                  <strong>GitHub OAuth</strong>.
                </p>
              </div>
              {oauthConfigured && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleOAuthStart()}
                >
                  <ShieldCheck className="mr-1.5 size-3.5" />
                  Authorize with GitHub OAuth
                </Button>
              )}
            </div>

            <Tabs defaultValue="username" className="space-y-3">
              <TabsList>
                <TabsTrigger value="username">
                  GitHub Username (Public Repos)
                </TabsTrigger>
                <TabsTrigger value="local_gh">
                  Windows Local Agent (gh CLI)
                </TabsTrigger>
                <TabsTrigger value="token">
                  Personal Access Token / OAuth
                </TabsTrigger>
              </TabsList>

              <TabsContent value="username" className="space-y-2.5">
                <p className="text-muted-foreground text-xs">
                  No token or password required for public repositories. Enter
                  your GitHub username to verify via <code>api.github.com</code>{" "}
                  and browse/link your public repos, branches, commits, PRs, and
                  issues.
                </p>
                <form
                  onSubmit={(e) => void handleConnectUsername(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <Input
                    placeholder="GitHub username (e.g. octocat)"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    className="max-w-sm font-mono text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busy || !usernameInput.trim()}
                  >
                    Connect by Username
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="local_gh" className="space-y-2.5">
                <p className="text-muted-foreground text-xs">
                  Automatically import your authenticated GitHub session from
                  GitHub CLI (<code>gh auth login</code>) on your paired Windows
                  workstation — full private &amp; public repo access without
                  manually pasting tokens.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    size="sm"
                    disabled={busy || onlineDevicesCount === 0}
                    onClick={() => void handleConnectLocalAgent()}
                  >
                    Import from Connected Windows Agent
                  </Button>
                  <span className="text-muted-foreground text-xs">
                    {onlineDevicesCount > 0
                      ? `${onlineDevicesCount} Windows agent(s) online`
                      : "Local Agent offline — start monolith_agent.py run first"}
                  </span>
                </div>
              </TabsContent>

              <TabsContent value="token" className="space-y-3">
                {!oauthConfigured && (
                  <div className="border-border bg-secondary/40 rounded-md border px-3 py-2 text-xs text-amber-500">
                    GitHub OAuth App credentials are not set in gateway
                    environment variables. Enter a Personal Access Token below
                    or configure <code>GITHUB_OAUTH_CLIENT_ID</code> /{" "}
                    <code>GITHUB_OAUTH_CLIENT_SECRET</code>.
                  </div>
                )}
                <form
                  onSubmit={(e) => void handleConnectToken(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <Input
                    type="password"
                    placeholder="ghp_... or github_pat_..."
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    className="max-w-md font-mono text-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busy || !tokenInput.trim()}
                  >
                    Verify &amp; Connect Token
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </section>

      {connection && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Repositories List */}
          <div className="space-y-3 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                Synced Repositories ({repos.length})
              </h2>
            </div>
            {repos.length === 0 ? (
              <EmptyStateCard
                title="No repositories synced yet"
                description="Fetch your accessible GitHub repositories to link them with local projects."
                action={
                  <Button
                    size="sm"
                    onClick={() => void handleSyncRepos()}
                    disabled={busy}
                  >
                    Sync Repositories Now
                  </Button>
                }
              />
            ) : (
              <div className="border-border bg-card divide-border max-h-[640px] divide-y overflow-y-auto rounded-lg border">
                {repos.map((repo) => (
                  <div
                    key={repo.id}
                    className={`space-y-2.5 p-4 transition-colors ${
                      selectedRepo?.id === repo.id ? "bg-secondary/40" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => void inspectRepository(repo)}
                          className="text-left text-xs font-semibold hover:underline"
                        >
                          {repo.full_name}
                        </button>
                        <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                          <Badge variant="outline" className="text-[10px]">
                            {repo.private ? "Private" : "Public"}
                          </Badge>
                          <span className="font-mono">
                            {repo.default_branch}
                          </span>
                          <span>Issues/PRs: {repo.open_issues_count}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => void inspectRepository(repo)}
                        >
                          Inspect
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          asChild
                        >
                          <a
                            href={repo.html_url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${repo.full_name} on GitHub`}
                          >
                            <ExternalLink className="size-3.5" />
                          </a>
                        </Button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link2 className="text-muted-foreground size-3.5 shrink-0" />
                      <Select
                        value={repo.project_id ?? "__none__"}
                        onValueChange={(val) =>
                          void handleLinkProject(repo.id, val)
                        }
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue placeholder="Link to local project…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__" className="text-xs">
                            Unlinked
                          </SelectItem>
                          {projects.map((p) => (
                            <SelectItem
                              key={p.id}
                              value={p.id}
                              className="text-xs"
                            >
                              {p.display_name} ({p.local_path})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Selected Repo Live Details */}
          <div className="lg:col-span-6">
            {!selectedRepo ? (
              <EmptyStateCard
                title="Select a repository"
                description="Choose a synced GitHub repository to inspect live branches, recent commits, pull requests, issues, and workflow runs."
              />
            ) : detailsLoading ? (
              <div className="border-border bg-card rounded-lg border p-6 text-center text-xs">
                Loading live details for {selectedRepo.full_name}…
              </div>
            ) : repoDetails ? (
              <div className="border-border bg-card rounded-lg border p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-mono text-sm font-semibold">
                    {selectedRepo.full_name}
                  </h3>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => void inspectRepository(selectedRepo)}
                  >
                    <RefreshCw className="mr-1 size-3" />
                    Refresh
                  </Button>
                </div>

                <Tabs defaultValue="prs">
                  <TabsList className="w-full justify-start">
                    <TabsTrigger value="prs">
                      PRs ({repoDetails.pull_requests.length})
                    </TabsTrigger>
                    <TabsTrigger value="issues">
                      Issues ({repoDetails.issues.length})
                    </TabsTrigger>
                    <TabsTrigger value="branches">
                      Branches ({repoDetails.branches.length})
                    </TabsTrigger>
                    <TabsTrigger value="commits">Commits</TabsTrigger>
                    <TabsTrigger value="actions">Actions</TabsTrigger>
                  </TabsList>

                  <TabsContent value="prs" className="mt-3 space-y-2">
                    {repoDetails.pull_requests.length === 0 ? (
                      <p className="text-muted-foreground py-4 text-center text-xs">
                        No recent pull requests.
                      </p>
                    ) : (
                      repoDetails.pull_requests.map((pr, idx) => (
                        <div
                          key={idx}
                          className="border-border flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <GitPullRequest className="size-3.5 shrink-0" />
                            <span className="truncate font-medium">
                              #{asText(pr.number)} {asText(pr.title)}
                            </span>
                          </div>
                          <StatusBadge status={asText(pr.state, "open")} />
                        </div>
                      ))
                    )}
                  </TabsContent>

                  <TabsContent value="issues" className="mt-3 space-y-2">
                    {repoDetails.issues.length === 0 ? (
                      <p className="text-muted-foreground py-4 text-center text-xs">
                        No open issues.
                      </p>
                    ) : (
                      repoDetails.issues.map((issue, idx) => (
                        <div
                          key={idx}
                          className="border-border flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
                        >
                          <span className="truncate">
                            #{asText(issue.number)} {asText(issue.title)}
                          </span>
                          <StatusBadge status={asText(issue.state, "open")} />
                        </div>
                      ))
                    )}
                  </TabsContent>

                  <TabsContent value="branches" className="mt-3 space-y-1.5">
                    {repoDetails.branches.map((b) => (
                      <div
                        key={b.name}
                        className="border-border flex items-center justify-between rounded border px-3 py-2 font-mono text-xs"
                      >
                        <span className="flex items-center gap-1.5">
                          <GitBranch className="size-3.5" />
                          {b.name}
                        </span>
                        {b.protected && (
                          <Badge variant="outline" className="text-[10px]">
                            Protected
                          </Badge>
                        )}
                      </div>
                    ))}
                  </TabsContent>

                  <TabsContent value="commits" className="mt-3 space-y-2">
                    {repoDetails.commits.map((c, idx) => {
                      const commitObj = (c.commit ?? {}) as Record<
                        string,
                        unknown
                      >;
                      return (
                        <div
                          key={idx}
                          className="border-border rounded border px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <code className="text-muted-foreground font-mono text-[11px]">
                              {asText(c.sha).slice(0, 7)}
                            </code>
                            <span className="truncate font-medium">
                              {asText(commitObj.message).split("\n")[0]}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </TabsContent>

                  <TabsContent value="actions" className="mt-3 space-y-2">
                    {repoDetails.workflow_runs.length === 0 ? (
                      <p className="text-muted-foreground py-4 text-center text-xs">
                        No GitHub Actions workflow runs found.
                      </p>
                    ) : (
                      repoDetails.workflow_runs.map((run, idx) => (
                        <div
                          key={idx}
                          className="border-border flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
                        >
                          <span className="truncate font-medium">
                            {asText(run.name, "Workflow")}
                          </span>
                          <StatusBadge
                            status={asText(
                              run.conclusion ?? run.status,
                              "unknown",
                            )}
                          />
                        </div>
                      ))
                    )}
                  </TabsContent>
                </Tabs>
              </div>
            ) : null}
          </div>
        </div>
      )}

      <Dialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disconnect GitHub?</DialogTitle>
            <DialogDescription>
              This removes your encrypted GitHub credentials and synced
              repository metadata from LuminaAI. Local repositories are not
              modified.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisconnectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleDisconnect()}
            >
              Disconnect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AutomationShell>
  );
}
