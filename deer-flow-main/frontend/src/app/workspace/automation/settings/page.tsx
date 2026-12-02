"use client";

import { KeyRound, Save, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
} from "@/components/automation/automation-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";
import type { DevAuditLog } from "@/core/dev-automation/types";

export default function AutomationSettingsPage() {
  const { selectedProject, selectedProjectId } = useDevAutomation();
  const [auditLogs, setAuditLogs] = useState<DevAuditLog[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(true);

  // Per-project Git safety settings
  const [autoCommit, setAutoCommit] = useState(false);
  const [autoPush, setAutoPush] = useState(false);
  const [requireApprovalForPush, setRequireApprovalForPush] = useState(true);
  const [protectedBranches, setProtectedBranches] = useState("main,master");
  const [excludedPaths, setExcludedPaths] = useState(
    ".env,.env.*,*.pem,*.key,node_modules",
  );
  const [commitTemplate, setCommitTemplate] = useState(
    "chore: automated update [{{project}}]",
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const auditRes = await devAutomationApi.listAuditLogs(40, 0);
      setAuditLogs(auditRes.audit_logs);

      if (selectedProjectId) {
        const detail =
          await devAutomationApi.getProjectDetail(selectedProjectId);
        if (detail.git_config) {
          setAutoCommit(detail.git_config.auto_commit_enabled);
          setAutoPush(detail.git_config.auto_push_enabled);
          setRequireApprovalForPush(
            detail.git_config.require_approval_for_push,
          );
          setProtectedBranches(
            detail.git_config.protected_branches_json.join(","),
          );
          setExcludedPaths(detail.git_config.excluded_paths_json.join(","));
          setCommitTemplate(detail.git_config.commit_template);
        }
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load settings",
      );
    } finally {
      setLoadingAudit(false);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSaveGitPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    setSavingPolicy(true);
    try {
      await devAutomationApi.updateGitConfig(selectedProjectId, {
        auto_commit_enabled: autoCommit,
        auto_push_enabled: autoPush,
        require_approval_for_push: requireApprovalForPush,
        protected_branches_json: protectedBranches
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        excluded_paths_json: excludedPaths
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        commit_template: commitTemplate.trim(),
      });
      toast.success("Saved Git safety policy.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save policy");
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <AutomationShell
      title="Developer Automation Settings"
      description="Configure project Git safety policies, review credential requirements, and inspect immutable security audit logs."
      breadcrumb="Settings"
    >
      {/* Project Git Safety Policy */}
      <section className="border-border bg-card space-y-4 rounded-lg border p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4" />
          <h2 className="text-sm font-semibold">
            Project Git Safety Policy
            {selectedProject ? ` — ${selectedProject.display_name}` : ""}
          </h2>
        </div>

        {!selectedProject ? (
          <EmptyStateCard
            title="Select a project to configure Git safety rules"
            description="Choose a project from the header selector to edit protected branches, push approval requirements, and sensitive file exclusions."
          />
        ) : (
          <form
            onSubmit={(e) => void handleSaveGitPolicy(e)}
            className="space-y-4 text-xs"
          >
            <div className="grid gap-3 md:grid-cols-3">
              <div className="border-border flex items-center justify-between rounded-md border px-3 py-2.5">
                <span>Require Approval for Push</span>
                <Switch
                  checked={requireApprovalForPush}
                  onCheckedChange={setRequireApprovalForPush}
                />
              </div>
              <div className="border-border flex items-center justify-between rounded-md border px-3 py-2.5">
                <span>Allow Auto-Commit</span>
                <Switch checked={autoCommit} onCheckedChange={setAutoCommit} />
              </div>
              <div className="border-border flex items-center justify-between rounded-md border px-3 py-2.5">
                <span>Allow Auto-Push</span>
                <Switch checked={autoPush} onCheckedChange={setAutoPush} />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <label className="text-muted-foreground font-medium">
                  Protected Branches (comma-separated)
                </label>
                <Input
                  value={protectedBranches}
                  onChange={(e) => setProtectedBranches(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-muted-foreground font-medium">
                  Excluded Sensitive Paths (comma-separated)
                </label>
                <Input
                  value={excludedPaths}
                  onChange={(e) => setExcludedPaths(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-muted-foreground font-medium">
                Default Commit Template
              </label>
              <Input
                value={commitTemplate}
                onChange={(e) => setCommitTemplate(e.target.value)}
                className="font-mono text-xs"
              />
            </div>

            <Button type="submit" size="sm" disabled={savingPolicy}>
              <Save className="mr-1.5 size-3.5" />
              {savingPolicy ? "Saving…" : "Save Git Safety Policy"}
            </Button>
          </form>
        )}
      </section>

      {/* External Credential & Environment Reference */}
      <section className="border-border bg-card space-y-3 rounded-lg border p-5 text-xs">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4" />
          <h2 className="text-sm font-semibold">
            Platform Security & External Credentials Reference
          </h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="border-border bg-secondary/20 space-y-1.5 rounded-md border p-3">
            <div className="font-semibold">GitHub OAuth App (Optional)</div>
            <p className="text-muted-foreground text-[11px]">
              Required only for one-click GitHub OAuth sign-in. Personal Access
              Tokens work immediately without these env vars.
            </p>
            <code className="block font-mono text-[11px]">
              GITHUB_OAUTH_CLIENT_ID
              <br />
              GITHUB_OAUTH_CLIENT_SECRET
              <br />
              GITHUB_OAUTH_REDIRECT_URI
            </code>
          </div>
          <div className="border-border bg-secondary/20 space-y-1.5 rounded-md border p-3">
            <div className="font-semibold">
              Local Agent & Token Security Policy
            </div>
            <p className="text-muted-foreground text-[11px]">
              Device tokens and GitHub tokens are SHA-256 hashed or encrypted
              with Fernet. Unapproved commands and protected branch pushes are
              gated by explicit user approval.
            </p>
            <code className="block font-mono text-[11px]">
              LUMINA_AI_CREDENTIALS_KEY (MultiFernet key)
              <br />
              LuminaAI Agent script: backend/local_agent/monolith_agent.py
            </code>
          </div>
        </div>
      </section>

      {/* Security Audit Logs */}
      <section className="border-border bg-card space-y-3 rounded-lg border p-5">
        <h2 className="text-sm font-semibold">
          Security Audit Log ({auditLogs.length})
        </h2>
        {loadingAudit ? (
          <p className="text-muted-foreground text-xs">Loading audit logs…</p>
        ) : auditLogs.length === 0 ? (
          <p className="text-muted-foreground text-xs">
            No audit events recorded yet.
          </p>
        ) : (
          <div className="divide-border max-h-96 divide-y overflow-y-auto">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {log.action}
                    </Badge>
                    <span className="font-mono text-[11px]">
                      {log.resource_type}:{log.resource_id.slice(0, 12)}
                    </span>
                  </div>
                  <div className="text-muted-foreground font-mono text-[10px]">
                    {JSON.stringify(log.details_json)}
                  </div>
                </div>
                <span className="text-muted-foreground font-mono text-[10px]">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AutomationShell>
  );
}
