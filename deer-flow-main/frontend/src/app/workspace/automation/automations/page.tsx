"use client";

import { Clock, Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";
import type { DevAutomation, DevExecution } from "@/core/dev-automation/types";

interface AutomationFormState {
  id: string | null;
  project_id: string;
  name: string;
  description: string;
  schedule_type: "daily" | "weekly" | "monthly" | "once";
  schedule_spec: string;
  timezone: string;
  commands_text: string;
  git_sync_enabled: boolean;
  push_enabled: boolean;
  commit_message: string;
  enabled: boolean;
  retry_max: number;
  missed_policy: "run_once" | "skip";
}

const DEFAULT_FORM = (projectId: string): AutomationFormState => ({
  id: null,
  project_id: projectId,
  name: "",
  description: "",
  schedule_type: "daily",
  schedule_spec: "18:00",
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  commands_text: "",
  git_sync_enabled: true,
  push_enabled: false,
  commit_message: "chore: scheduled daily automation sync",
  enabled: true,
  retry_max: 1,
  missed_policy: "run_once",
});

export default function AutomationsPage() {
  const { projects, selectedProjectId, refreshAll } = useDevAutomation();
  const [automations, setAutomations] = useState<DevAutomation[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<AutomationFormState>(() =>
    DEFAULT_FORM(selectedProjectId ?? ""),
  );
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DevAutomation | null>(null);
  const [lastExecution, setLastExecution] = useState<DevExecution | null>(null);

  const loadAutomations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await devAutomationApi.listAutomations();
      setAutomations(res.automations);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load automations",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAutomations();
  }, [loadAutomations]);

  const openCreate = () => {
    setForm(DEFAULT_FORM(selectedProjectId ?? projects[0]?.id ?? ""));
    setFormOpen(true);
  };

  const openEdit = (item: DevAutomation) => {
    setForm({
      id: item.id,
      project_id: item.project_id,
      name: item.name,
      description: item.description,
      schedule_type: item.schedule_type,
      schedule_spec: item.schedule_spec,
      timezone: item.timezone,
      commands_text: item.commands_json.join("\n"),
      git_sync_enabled: Boolean(item.git_policy_json.git_sync_enabled),
      push_enabled: Boolean(item.git_policy_json.push_enabled),
      commit_message:
        item.git_policy_json.commit_message ??
        "chore: scheduled automation sync",
      enabled: item.enabled,
      retry_max: item.retry_max,
      missed_policy: item.missed_policy,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.project_id || !form.name.trim()) {
      toast.error("Project and name are required.");
      return;
    }
    setSaving(true);
    const payload = {
      project_id: form.project_id,
      name: form.name.trim(),
      description: form.description.trim(),
      schedule_type: form.schedule_type,
      schedule_spec: form.schedule_spec.trim(),
      timezone: form.timezone.trim() || "UTC",
      commands_json: form.commands_text
        .split("\n")
        .map((c) => c.trim())
        .filter(Boolean),
      git_policy_json: {
        git_sync_enabled: form.git_sync_enabled,
        push_enabled: form.push_enabled,
        commit_message: form.commit_message.trim(),
      },
      enabled: form.enabled,
      retry_max: form.retry_max,
      missed_policy: form.missed_policy,
    };

    try {
      if (form.id) {
        await devAutomationApi.updateAutomation(form.id, payload);
        toast.success("Automation updated.");
      } else {
        await devAutomationApi.createAutomation(payload);
        toast.success("Automation scheduled.");
      }
      setFormOpen(false);
      await Promise.all([loadAutomations(), refreshAll()]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save automation",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePause = async (item: DevAutomation) => {
    try {
      await devAutomationApi.updateAutomation(item.id, {
        paused: !item.paused,
      });
      toast.success(item.paused ? "Automation resumed." : "Automation paused.");
      await loadAutomations();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update state",
      );
    }
  };

  const handleToggleEnabled = async (item: DevAutomation) => {
    try {
      await devAutomationApi.updateAutomation(item.id, {
        enabled: !item.enabled,
      });
      await Promise.all([loadAutomations(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Toggle failed");
    }
  };

  const handleRunNow = async (item: DevAutomation) => {
    try {
      const res = await devAutomationApi.runAutomationNow(item.id);
      setLastExecution(res.execution);
      toast.success(`Automation finished with status: ${res.execution.status}`);
      await Promise.all([loadAutomations(), refreshAll()]);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Automation execution failed",
      );
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await devAutomationApi.deleteAutomation(id);
      toast.success("Automation deleted.");
      await Promise.all([loadAutomations(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const projectLookup = new Map(projects.map((p) => [p.id, p]));

  return (
    <AutomationShell
      title="Scheduled Automations"
      description="Configure daily Git sync, recurring tests/builds, and timezone-aware project jobs with retry and missed-run policies."
      breadcrumb="Automations"
      actions={
        <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={openCreate}>
          <Plus className="size-3.5" />
          New Automation
        </Button>
      }
    >
      {loading ? (
        <div className="border-border bg-card rounded-lg border p-6 text-center text-xs">
          Loading scheduled automations…
        </div>
      ) : automations.length === 0 ? (
        <EmptyStateCard
          title="No scheduled automations yet"
          description="Create a daily Git sync, nightly test suite, or scheduled command job bound to one of your local projects."
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus className="mr-1.5 size-3.5" />
              Create Automation
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {automations.map((item) => {
            const proj = projectLookup.get(item.project_id);
            return (
              <div
                key={item.id}
                className="border-border bg-card flex flex-wrap items-start justify-between gap-4 rounded-lg border p-4"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold">{item.name}</h3>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {item.schedule_type}: {item.schedule_spec} (
                      {item.timezone})
                    </Badge>
                    {item.paused && <StatusBadge status="paused" />}
                    {item.last_status && (
                      <StatusBadge status={item.last_status} />
                    )}
                  </div>
                  {item.description && (
                    <p className="text-muted-foreground text-xs">
                      {item.description}
                    </p>
                  )}
                  <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-[11px]">
                    <span>
                      Project:{" "}
                      <strong className="text-foreground">
                        {proj?.display_name ?? item.project_id}
                      </strong>
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" />
                      Next:{" "}
                      {item.next_run_at
                        ? new Date(item.next_run_at).toLocaleString()
                        : "Not scheduled"}
                    </span>
                    {item.last_run_at && (
                      <span>
                        Last: {new Date(item.last_run_at).toLocaleString()}
                      </span>
                    )}
                    <span>
                      Git sync:{" "}
                      {item.git_policy_json.git_sync_enabled ? "On" : "Off"}
                      {item.git_policy_json.push_enabled ? " + Push" : ""}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 pr-2">
                    <span className="text-muted-foreground text-[11px]">
                      Enabled
                    </span>
                    <Switch
                      checked={item.enabled}
                      onCheckedChange={() => void handleToggleEnabled(item)}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-xs"
                    onClick={() => void handleRunNow(item)}
                  >
                    <Play className="size-3" />
                    Run Now
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-xs"
                    onClick={() => void handleTogglePause(item)}
                  >
                    <Pause className="size-3" />
                    {item.paused ? "Resume" : "Pause"}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    onClick={() => openEdit(item)}
                    aria-label="Edit automation"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7 text-red-500 hover:text-red-400"
                    onClick={() => setDeleteTarget(item)}
                    aria-label="Delete automation"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lastExecution && (
        <LiveTerminalPanel
          title={`Execution Result — ${lastExecution.title}`}
          command={lastExecution.command}
          output={lastExecution.output || (lastExecution.error ?? "")}
          status={lastExecution.status}
        />
      )}

      {/* Create / Edit Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {form.id ? "Edit Automation" : "Create Automation"}
            </DialogTitle>
            <DialogDescription>
              Sensitive files (.env, *.pem, *.key) are automatically excluded
              during scheduled Git sync.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => void handleSave(e)}
            className="space-y-4 text-xs"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">Name</label>
                <Input
                  required
                  placeholder="Daily Sync & Test"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Project</label>
                <Select
                  value={form.project_id}
                  onValueChange={(v) => setForm({ ...form, project_id: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose project" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">Description</label>
              <Input
                placeholder="Commit safe local work and run test suite"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="font-medium">Schedule Type</label>
                <Select
                  value={form.schedule_type}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      schedule_type: v as AutomationFormState["schedule_type"],
                      schedule_spec:
                        v === "daily"
                          ? "18:00"
                          : v === "weekly"
                            ? "mon,wed,fri@18:00"
                            : v === "monthly"
                              ? "1@09:00"
                              : new Date(Date.now() + 3600000).toISOString(),
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">Daily (HH:MM)</SelectItem>
                    <SelectItem value="weekly">
                      Weekly (mon,fri@HH:MM)
                    </SelectItem>
                    <SelectItem value="monthly">Monthly (DD@HH:MM)</SelectItem>
                    <SelectItem value="once">One-time (ISO)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Schedule Spec</label>
                <Input
                  required
                  value={form.schedule_spec}
                  onChange={(e) =>
                    setForm({ ...form, schedule_spec: e.target.value })
                  }
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Timezone</label>
                <Input
                  required
                  value={form.timezone}
                  onChange={(e) =>
                    setForm({ ...form, timezone: e.target.value })
                  }
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">
                Commands (one per line, allowlisted test/build/lint commands)
              </label>
              <Textarea
                rows={3}
                placeholder={"pytest\npnpm run check"}
                value={form.commands_text}
                onChange={(e) =>
                  setForm({ ...form, commands_text: e.target.value })
                }
                className="font-mono"
              />
            </div>

            <div className="border-border bg-secondary/30 space-y-3 rounded-md border p-3">
              <div className="flex items-center justify-between">
                <span>Run Safe Git Commit on dirty changes</span>
                <Switch
                  checked={form.git_sync_enabled}
                  onCheckedChange={(checked) =>
                    setForm({ ...form, git_sync_enabled: checked })
                  }
                />
              </div>
              <div className="flex items-center justify-between">
                <span>Auto Push after safe commit</span>
                <Switch
                  checked={form.push_enabled}
                  onCheckedChange={(checked) =>
                    setForm({ ...form, push_enabled: checked })
                  }
                />
              </div>
              {form.git_sync_enabled && (
                <div className="space-y-1">
                  <label className="font-medium">Commit Message</label>
                  <Input
                    value={form.commit_message}
                    onChange={(e) =>
                      setForm({ ...form, commit_message: e.target.value })
                    }
                    className="font-mono"
                  />
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">Missed Run Policy</label>
                <Select
                  value={form.missed_policy}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      missed_policy: v as "run_once" | "skip",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="run_once">Run once if missed</SelectItem>
                    <SelectItem value="skip">
                      Skip missed occurrences
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Max Retries</label>
                <Input
                  type="number"
                  min={0}
                  max={5}
                  value={form.retry_max}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      retry_max: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving
                  ? "Saving…"
                  : form.id
                    ? "Save Changes"
                    : "Create Automation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete automation?</DialogTitle>
            <DialogDescription>
              Delete <strong>{deleteTarget?.name}</strong>? Historical execution
              records remain preserved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void handleDelete()}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AutomationShell>
  );
}
