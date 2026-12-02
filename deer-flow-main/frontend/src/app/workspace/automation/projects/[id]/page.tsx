"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Code2,
  FolderOpen,
  GitBranch,
  RefreshCw,
  Terminal,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  StatusBadge,
} from "@/components/automation/automation-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const queryClient = useQueryClient();
  const { setSelectedProjectId } = useDevAutomation();

  useEffect(() => {
    if (projectId) setSelectedProjectId(projectId);
  }, [projectId, setSelectedProjectId]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["dev-automation", "project-detail", projectId],
    queryFn: () => devAutomationApi.getProjectDetail(projectId),
    enabled: Boolean(projectId),
  });

  const { data: gitStatus } = useQuery({
    queryKey: ["dev-automation", "git-status", projectId],
    queryFn: () => devAutomationApi.getGitStatus(projectId),
    enabled: Boolean(data?.project.is_git_repo),
    retry: false,
  });

  const { data: gitLog } = useQuery({
    queryKey: ["dev-automation", "git-log", projectId],
    queryFn: () => devAutomationApi.getGitLog(projectId, 10),
    enabled: Boolean(data?.project.is_git_repo),
    retry: false,
  });

  const [commitTemplate, setCommitTemplate] = useState("");
  const [requirePushApproval, setRequirePushApproval] = useState(true);

  useEffect(() => {
    if (data?.git_config) {
      setCommitTemplate(data.git_config.commit_template);
      setRequirePushApproval(data.git_config.require_approval_for_push);
    }
  }, [data?.git_config]);

  const refreshMutation = useMutation({
    mutationFn: () => devAutomationApi.refreshProject(projectId),
    onSuccess: async () => {
      toast.success("Project re-inspected");
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openTool = useMutation({
    mutationFn: (target: "vscode" | "folder" | "terminal") =>
      devAutomationApi.openProjectTool(projectId, target),
    onSuccess: (res) => toast.success(`Launched ${res.launched}`),
    onError: (err: Error) => toast.error(err.message),
  });

  const saveGitConfig = useMutation({
    mutationFn: () =>
      devAutomationApi.updateGitConfig(projectId, {
        commit_template: commitTemplate,
        require_approval_for_push: requirePushApproval,
      }),
    onSuccess: async () => {
      toast.success("Git policy saved");
      await queryClient.invalidateQueries({
        queryKey: ["dev-automation", "project-detail", projectId],
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const project = data?.project;

  return (
    <AutomationShell
      title={project?.display_name ?? "Project Detail"}
      description={project?.local_path ?? "Real local project inspection"}
      breadcrumb={project?.display_name ?? "Detail"}
      actions={
        project && (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs"
              onClick={() => openTool.mutate("vscode")}
            >
              <Code2 className="size-3.5" /> VS Code
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs"
              onClick={() => openTool.mutate("folder")}
            >
              <FolderOpen className="size-3.5" /> Folder
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs"
              onClick={() => openTool.mutate("terminal")}
            >
              <Terminal className="size-3.5" /> Terminal
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1 text-xs"
              onClick={() => refreshMutation.mutate()}
              disabled={refreshMutation.isPending}
            >
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
          </div>
        )
      }
    >
      {isLoading ? (
        <div className="border-border bg-card rounded-lg border p-6 text-xs">
          Loading project details…
        </div>
      ) : error || !project ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-500">
          {error?.message ?? "Project not found."}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Technologies & Folder Summary */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="border-border bg-card rounded-lg border p-4">
              <div className="text-muted-foreground font-mono text-[11px] uppercase">
                Technologies
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  ...project.languages_json,
                  ...project.frameworks_json,
                  ...project.package_managers_json,
                ].map((item) => (
                  <span
                    key={item}
                    className="border-border bg-secondary rounded border px-2 py-0.5 font-mono text-xs"
                  >
                    {item}
                  </span>
                ))}
                {project.languages_json.length === 0 && (
                  <span className="text-muted-foreground text-xs">
                    None detected
                  </span>
                )}
              </div>
            </div>

            <div className="border-border bg-card rounded-lg border p-4">
              <div className="text-muted-foreground font-mono text-[11px] uppercase">
                Git Information
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-mono">
                  <GitBranch className="size-3.5" />
                  <span>{project.current_branch ?? "Not a Git repo"}</span>
                </div>
                {project.git_remote_url && (
                  <div className="text-muted-foreground truncate font-mono text-[11px]">
                    {project.git_remote_url}
                  </div>
                )}
                {gitStatus && (
                  <div className="text-muted-foreground text-[11px]">
                    {gitStatus.files.length} modified file(s) · ahead{" "}
                    {gitStatus.ahead} · behind {gitStatus.behind}
                  </div>
                )}
              </div>
            </div>

            <div className="border-border bg-card rounded-lg border p-4">
              <div className="text-muted-foreground font-mono text-[11px] uppercase">
                Detected Scripts
              </div>
              <div className="mt-2 space-y-1">
                {Object.entries(project.scripts_json)
                  .slice(0, 6)
                  .map(([name, cmd]) => (
                    <div
                      key={name}
                      className="flex items-center justify-between gap-2 font-mono text-[11px]"
                    >
                      <span className="font-medium">{name}</span>
                      <span className="text-muted-foreground truncate">
                        {cmd}
                      </span>
                    </div>
                  ))}
                {Object.keys(project.scripts_json).length === 0 && (
                  <span className="text-muted-foreground text-xs">
                    No scripts detected
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Git Policy & Quick Links */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="border-border bg-card space-y-4 rounded-lg border p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">
                  Git Automation Safety Policy
                </h2>
                <Link
                  href="/workspace/automation/git"
                  className="text-muted-foreground hover:text-foreground text-xs underline"
                >
                  Open Git Manager
                </Link>
              </div>
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={requirePushApproval}
                    onChange={(e) => setRequirePushApproval(e.target.checked)}
                  />
                  <span>
                    Require explicit approval before executing git push
                  </span>
                </label>
                <div className="space-y-1">
                  <label className="text-xs font-medium">
                    Default Commit Message Template
                  </label>
                  <Input
                    value={commitTemplate}
                    onChange={(e) => setCommitTemplate(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() => saveGitConfig.mutate()}
                  disabled={saveGitConfig.isPending}
                >
                  Save Git Policy
                </Button>
              </div>
            </div>

            <div className="border-border bg-card space-y-3 rounded-lg border p-4">
              <h2 className="text-sm font-semibold">Recent Commits</h2>
              {gitLog?.commits.length ? (
                <div className="divide-border divide-y text-xs">
                  {gitLog.commits.slice(0, 6).map((c) => (
                    <div
                      key={c.hash}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <span className="truncate font-medium">{c.subject}</span>
                      <code className="text-muted-foreground shrink-0 font-mono text-[11px]">
                        {c.short_hash}
                      </code>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-xs">
                  Connect your Local Agent to inspect live commit history.
                </p>
              )}
            </div>
          </div>

          {/* Executions for this Project */}
          <div className="border-border bg-card rounded-lg border">
            <div className="border-border flex items-center justify-between border-b px-4 py-3">
              <h2 className="text-sm font-semibold">
                Project Execution History
              </h2>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="h-7 text-xs"
                >
                  <Link href="/workspace/automation/test-build">
                    Run Tests / Build
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="h-7 text-xs"
                >
                  <Link href="/workspace/automation/automations">
                    Add Schedule
                  </Link>
                </Button>
              </div>
            </div>
            <div className="divide-border divide-y">
              {data.executions.length === 0 ? (
                <div className="text-muted-foreground p-6 text-center text-xs">
                  No executions recorded for this project yet.
                </div>
              ) : (
                data.executions.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium">{ex.title}</div>
                      <div className="text-muted-foreground truncate font-mono text-[11px]">
                        {ex.command || ex.kind}
                      </div>
                    </div>
                    <StatusBadge status={ex.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AutomationShell>
  );
}
