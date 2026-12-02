"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Code2,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
  StatusBadge,
} from "@/components/automation/automation-shell";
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
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";
import type { DevProject } from "@/core/dev-automation/types";

export default function AutomationProjectsPage() {
  const queryClient = useQueryClient();
  const { devices, setSelectedProjectId } = useDevAutomation();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [sort, setSort] = useState("updated_desc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Add project dialog state
  const [addOpen, setAddOpen] = useState(false);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [localPath, setLocalPath] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [browsePath, setBrowsePath] = useState("");
  const [browseEntries, setBrowseEntries] = useState<
    Array<{ name: string; path: string; is_git_repo: boolean }>
  >([]);
  const [browseParent, setBrowseParent] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);

  // Rename / Delete dialogs
  const [renameTarget, setRenameTarget] = useState<DevProject | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DevProject | null>(null);

  const onlineDevices = devices.filter((d) => d.connected);

  const { data, isLoading } = useQuery({
    queryKey: ["dev-automation", "projects", statusFilter, search, sort],
    queryFn: () =>
      devAutomationApi.listProjects({
        status: statusFilter,
        search: search || undefined,
        sort,
      }),
  });

  const projects = data?.projects ?? [];

  const registerMutation = useMutation({
    mutationFn: () =>
      devAutomationApi.registerProject({
        local_path: localPath.trim(),
        device_id: selectedDeviceId || (onlineDevices[0]?.id ?? null),
        display_name: displayName.trim() || undefined,
      }),
    onSuccess: async (res) => {
      toast.success(`Registered '${res.project.display_name}'`);
      setSelectedProjectId(res.project.id);
      setAddOpen(false);
      setLocalPath("");
      setDisplayName("");
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const refreshMutation = useMutation({
    mutationFn: (id: string) => devAutomationApi.refreshProject(id),
    onSuccess: async (res) => {
      toast.success(`Refreshed '${res.project.display_name}'`);
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: { display_name?: string; status?: "active" | "archived" };
    }) => devAutomationApi.updateProject(id, payload),
    onSuccess: async () => {
      toast.success("Project updated");
      setRenameTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => devAutomationApi.deleteProject(id),
    onSuccess: async () => {
      toast.success("Project removed");
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openToolMutation = useMutation({
    mutationFn: ({
      id,
      target,
    }: {
      id: string;
      target: "vscode" | "folder" | "terminal";
    }) => devAutomationApi.openProjectTool(id, target),
    onSuccess: (res) => toast.success(`Opened ${res.launched}: ${res.path}`),
    onError: (err: Error) => toast.error(err.message),
  });

  const loadDirectory = async (pathToLoad: string) => {
    const devId = selectedDeviceId || onlineDevices[0]?.id;
    if (!devId) {
      toast.error("Connect your Windows Local Agent first to browse folders.");
      return;
    }
    setBrowsing(true);
    try {
      const res = await devAutomationApi.browseDirectories(devId, pathToLoad);
      setBrowsePath(res.current_path);
      setBrowseParent(res.parent_path);
      setBrowseEntries(res.entries);
      if (res.current_path) setLocalPath(res.current_path);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBrowsing(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const bulkRefresh = async () => {
    for (const id of selectedIds) {
      await refreshMutation.mutateAsync(id);
    }
    setSelectedIds([]);
  };

  return (
    <AutomationShell
      title="Projects"
      description="Inspect and manage local VS Code projects registered through your paired Windows Local Agent."
      breadcrumb="Projects"
      showProjectSelector={false}
      actions={
        <Button
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => {
            setSelectedDeviceId(onlineDevices[0]?.id ?? "");
            setAddOpen(true);
            if (onlineDevices[0]?.id) {
              void loadDirectory("");
            }
          }}
        >
          <FolderPlus className="size-3.5" />
          Add Local Project
        </Button>
      }
    >
      {/* Search / Filter / Sort / Multi-select bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-60 flex-1 sm:max-w-xs">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-3.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or path…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
              <SelectItem value="all">All Status</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="h-8 w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="updated_desc">Recently Updated</SelectItem>
              <SelectItem value="name_asc">Name (A–Z)</SelectItem>
              <SelectItem value="created_desc">Recently Added</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground font-mono text-xs">
              {selectedIds.length} selected
            </span>
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => void bulkRefresh()}
            >
              <RefreshCw className="mr-1.5 size-3.5" />
              Refresh Selected
            </Button>
            <Button size="sm" asChild className="h-8 text-xs">
              <Link href="/workspace/automation/command-center">
                Run in Command Center
              </Link>
            </Button>
          </div>
        )}
      </div>

      {/* Projects Table / Cards */}
      {isLoading ? (
        <div className="border-border bg-card text-muted-foreground rounded-lg border p-8 text-center text-xs">
          Loading registered projects…
        </div>
      ) : projects.length === 0 ? (
        <EmptyStateCard
          title="No matching projects"
          description="Register a local project directory using your paired Windows Local Agent to inspect Git status, scripts, and dependencies."
          action={
            <Button
              size="sm"
              onClick={() => setAddOpen(true)}
              className="text-xs"
            >
              Add Local Project
            </Button>
          }
        />
      ) : (
        <div className="border-border bg-card overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-xs">
            <thead className="border-border bg-secondary/40 text-muted-foreground border-b font-mono text-[11px] uppercase">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all projects"
                    checked={
                      projects.length > 0 &&
                      selectedIds.length === projects.length
                    }
                    onChange={(e) =>
                      setSelectedIds(
                        e.target.checked ? projects.map((p) => p.id) : [],
                      )
                    }
                  />
                </th>
                <th className="px-3 py-2.5">Project</th>
                <th className="px-3 py-2.5">Git Branch</th>
                <th className="px-3 py-2.5">Stack</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {projects.map((project) => (
                <tr key={project.id} className="hover:bg-accent/30">
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${project.display_name}`}
                      checked={selectedIds.includes(project.id)}
                      onChange={() => toggleSelect(project.id)}
                    />
                  </td>
                  <td className="px-3 py-3">
                    <Link
                      href={`/workspace/automation/projects/${project.id}`}
                      onClick={() => setSelectedProjectId(project.id)}
                      className="text-foreground text-sm font-medium hover:underline"
                    >
                      {project.display_name}
                    </Link>
                    <div className="text-muted-foreground mt-0.5 max-w-md truncate font-mono text-[11px]">
                      {project.local_path}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {project.is_git_repo ? (
                      <div className="flex items-center gap-1.5 font-mono">
                        <GitBranch className="size-3.5" />
                        <span>{project.current_branch ?? "detached"}</span>
                        {(project.git_summary_json?.dirty_count ?? 0) > 0 && (
                          <span className="text-amber-500">
                            ({project.git_summary_json.dirty_count} dirty)
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">No Git</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {[...project.languages_json, ...project.frameworks_json]
                        .slice(0, 4)
                        .map((tag) => (
                          <span
                            key={tag}
                            className="border-border bg-secondary rounded border px-1.5 py-0.5 font-mono text-[10px]"
                          >
                            {tag}
                          </span>
                        ))}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <StatusBadge status={project.status} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title="Open in VS Code"
                        onClick={() =>
                          openToolMutation.mutate({
                            id: project.id,
                            target: "vscode",
                          })
                        }
                      >
                        <Code2 className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title="Open folder"
                        onClick={() =>
                          openToolMutation.mutate({
                            id: project.id,
                            target: "folder",
                          })
                        }
                      >
                        <FolderOpen className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title="Open terminal"
                        onClick={() =>
                          openToolMutation.mutate({
                            id: project.id,
                            target: "terminal",
                          })
                        }
                      >
                        <Terminal className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title="Refresh inspection"
                        onClick={() => refreshMutation.mutate(project.id)}
                      >
                        <RefreshCw className="size-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          setRenameTarget(project);
                          setRenameValue(project.display_name);
                        }}
                      >
                        Rename
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        title={
                          project.status === "archived"
                            ? "Unarchive"
                            : "Archive"
                        }
                        onClick={() =>
                          updateMutation.mutate({
                            id: project.id,
                            payload: {
                              status:
                                project.status === "archived"
                                  ? "active"
                                  : "archived",
                            },
                          })
                        }
                      >
                        <Archive className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7 text-red-500"
                        title="Remove project"
                        onClick={() => setDeleteTarget(project)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Local Project Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Register Local Project</DialogTitle>
            <DialogDescription>
              Select a folder through your paired Windows Local Agent or enter
              its full Windows path.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {onlineDevices.length === 0 ? (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-500">
                No Local Agent is currently online.{" "}
                <Link href="/workspace/automation/agent" className="underline">
                  Pair and start your Windows Local Agent
                </Link>{" "}
                to inspect folders.
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-xs font-medium">
                  Target Workstation
                </label>
                <Select
                  value={selectedDeviceId || onlineDevices[0]?.id}
                  onValueChange={setSelectedDeviceId}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {onlineDevices.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name} ({d.hostname})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Folder Browser */}
            {onlineDevices.length > 0 && (
              <div className="border-border bg-background rounded-md border">
                <div className="border-border bg-secondary/40 flex items-center justify-between border-b px-3 py-2">
                  <span className="truncate font-mono text-[11px]">
                    {browsePath || "Drives & Home"}
                  </span>
                  <div className="flex gap-1.5">
                    {browseParent !== null && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-xs"
                        onClick={() => void loadDirectory(browseParent)}
                      >
                        Up
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-xs"
                      disabled={browsing}
                      onClick={() => void loadDirectory(browsePath)}
                    >
                      {browsing ? "…" : "Browse"}
                    </Button>
                  </div>
                </div>
                <div className="max-h-48 divide-y overflow-y-auto">
                  {browseEntries.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => void loadDirectory(entry.path)}
                      className="hover:bg-accent flex w-full items-center justify-between px-3 py-1.5 text-left text-xs"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Folder className="text-muted-foreground size-3.5 shrink-0" />
                        <span className="truncate">{entry.name}</span>
                      </span>
                      {entry.is_git_repo && (
                        <span className="font-mono text-[10px] text-emerald-500">
                          GIT
                        </span>
                      )}
                    </button>
                  ))}
                  {browseEntries.length === 0 && (
                    <div className="text-muted-foreground p-3 text-center text-xs">
                      Click Browse to explore local folders.
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="local-path" className="text-xs font-medium">
                Local Folder Path
              </label>
              <Input
                id="local-path"
                value={localPath}
                onChange={(e) => setLocalPath(e.target.value)}
                placeholder="C:\Users\you\Projects\my-app"
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="display-name" className="text-xs font-medium">
                Display Name (optional)
              </label>
              <Input
                id="display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Defaults to folder name"
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={
                registerMutation.isPending ||
                !localPath.trim() ||
                onlineDevices.length === 0
              }
              onClick={() => registerMutation.mutate()}
            >
              {registerMutation.isPending
                ? "Inspecting…"
                : "Inspect & Register"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Dialog */}
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(o) => !o && setRenameTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename Project Display Name</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            className="text-sm"
          />
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRenameTarget(null)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!renameValue.trim() || updateMutation.isPending}
              onClick={() =>
                renameTarget &&
                updateMutation.mutate({
                  id: renameTarget.id,
                  payload: { display_name: renameValue.trim() },
                })
              }
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Project from LuminaAI?</DialogTitle>
            <DialogDescription>
              This removes <strong>{deleteTarget?.display_name}</strong> and its
              LuminaAI automation rules. Your actual local files on disk will
              not be touched.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() =>
                deleteTarget && deleteMutation.mutate(deleteTarget.id)
              }
            >
              Remove Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AutomationShell>
  );
}
