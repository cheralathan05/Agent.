"use client";

import {
  AlertTriangle,
  Copy,
  Link2,
  Play,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

function asText(value: unknown, fallback = ""): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  return fallback;
}

import {
  AutomationShell,
  LiveTerminalPanel,
  StatusBadge,
} from "@/components/automation/automation-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";
import type {
  DevExecution,
  DevWorkflow,
  DevWorkflowStep,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeType,
} from "@/core/dev-automation/types";

const NODE_CATALOG: Array<{
  type: WorkflowNodeType;
  label: string;
  defaultConfig: Record<string, unknown>;
}> = [
  { type: "start", label: "Start", defaultConfig: {} },
  { type: "git_status", label: "Git Status", defaultConfig: {} },
  {
    type: "git_fetch",
    label: "Git Fetch",
    defaultConfig: { remote: "origin" },
  },
  {
    type: "git_pull",
    label: "Git Pull",
    defaultConfig: { remote: "origin" },
  },
  { type: "git_add", label: "Git Stage", defaultConfig: { files: ["."] } },
  {
    type: "git_commit",
    label: "Git Commit",
    defaultConfig: { message: "chore: workflow commit" },
  },
  { type: "git_push", label: "Git Push", defaultConfig: { remote: "origin" } },
  {
    type: "run_tests",
    label: "Run Tests",
    defaultConfig: { command: "pytest" },
  },
  {
    type: "build",
    label: "Build Project",
    defaultConfig: { command: "pnpm run build" },
  },
  {
    type: "run_command",
    label: "Run Command",
    defaultConfig: { command: "git status" },
  },
  {
    type: "ai_analysis",
    label: "AI Analysis",
    defaultConfig: { prompt: "Summarize repository state and risks." },
  },
  {
    type: "condition",
    label: "Condition",
    defaultConfig: { expression: "last_success == true" },
  },
  {
    type: "approval",
    label: "Approval Gate",
    defaultConfig: { summary: "Approve deployment step" },
  },
  {
    type: "notification",
    label: "Notification",
    defaultConfig: { title: "Workflow Update", message: "Step completed" },
  },
  { type: "delay", label: "Delay (sec)", defaultConfig: { seconds: 1 } },
  { type: "end", label: "End", defaultConfig: {} },
];

function starterGraph(): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  return {
    nodes: [
      { id: "n1", type: "start", label: "Start", x: 60, y: 120, config: {} },
      {
        id: "n2",
        type: "git_status",
        label: "Git Status",
        x: 280,
        y: 120,
        config: {},
      },
      {
        id: "n3",
        type: "run_tests",
        label: "Run Tests",
        x: 500,
        y: 120,
        config: { command: "pytest" },
      },
      { id: "n4", type: "end", label: "End", x: 720, y: 120, config: {} },
    ],
    edges: [
      { id: "e1", source: "n1", target: "n2" },
      { id: "e2", source: "n2", target: "n3" },
      { id: "e3", source: "n3", target: "n4" },
    ],
  };
}

export default function WorkflowBuilderPage() {
  const { projects, selectedProjectId, refreshAll } = useDevAutomation();
  const [workflows, setWorkflows] = useState<DevWorkflow[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [name, setName] = useState("CI Check & Sync Pipeline");
  const [description, setDescription] = useState(
    "Verify Git tree, run tests, and record output.",
  );
  const [workflowProjectId, setWorkflowProjectId] = useState<string>(
    selectedProjectId ?? "",
  );
  const [nodes, setNodes] = useState<WorkflowNode[]>(
    () => starterGraph().nodes,
  );
  const [edges, setEdges] = useState<WorkflowEdge[]>(
    () => starterGraph().edges,
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("n1");
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<{
    execution: DevExecution;
    steps: DevWorkflowStep[];
  } | null>(null);

  const dragRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const loadWorkflows = useCallback(async () => {
    try {
      const res = await devAutomationApi.listWorkflows();
      setWorkflows(res.workflows);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load workflows",
      );
    }
  }, []);

  useEffect(() => {
    void loadWorkflows();
  }, [loadWorkflows]);

  useEffect(() => {
    if (!workflowProjectId && selectedProjectId) {
      setWorkflowProjectId(selectedProjectId);
    }
  }, [selectedProjectId, workflowProjectId]);

  const validateGraph = useCallback(
    async (nextNodes: WorkflowNode[], nextEdges: WorkflowEdge[]) => {
      try {
        const res = await devAutomationApi.validateWorkflow(
          nextNodes,
          nextEdges,
        );
        setValidationErrors(res.errors);
        return res.valid;
      } catch {
        return false;
      }
    },
    [],
  );

  const selectWorkflow = (wf: DevWorkflow) => {
    setActiveId(wf.id);
    setName(wf.name);
    setDescription(wf.description);
    setWorkflowProjectId(wf.project_id ?? selectedProjectId ?? "");
    setNodes(wf.nodes_json);
    setEdges(wf.edges_json);
    setValidationErrors(wf.validation_errors_json);
    setSelectedNodeId(wf.nodes_json[0]?.id ?? null);
    setConnectSourceId(null);
  };

  const resetNewWorkflow = () => {
    const starter = starterGraph();
    setActiveId(null);
    setName("New Automation Workflow");
    setDescription("");
    setNodes(starter.nodes);
    setEdges(starter.edges);
    setValidationErrors([]);
    setSelectedNodeId("n1");
    setConnectSourceId(null);
  };

  const addNode = (type: WorkflowNodeType) => {
    const meta = NODE_CATALOG.find((n) => n.type === type) ?? NODE_CATALOG[0]!;
    const id = `n_${Date.now().toString(36)}`;
    const nextNodes = [
      ...nodes,
      {
        id,
        type: meta.type,
        label: meta.label,
        x: 100 + ((nodes.length * 45) % 420),
        y: 80 + ((nodes.length * 35) % 240),
        config: { ...meta.defaultConfig },
      },
    ];
    setNodes(nextNodes);
    setSelectedNodeId(id);
    void validateGraph(nextNodes, edges);
  };

  const removeNode = (id: string) => {
    const nextNodes = nodes.filter((n) => n.id !== id);
    const nextEdges = edges.filter((e) => e.source !== id && e.target !== id);
    setNodes(nextNodes);
    setEdges(nextEdges);
    if (selectedNodeId === id) setSelectedNodeId(nextNodes[0]?.id ?? null);
    void validateGraph(nextNodes, nextEdges);
  };

  const handleNodeClickForConnect = (targetId: string) => {
    if (!connectSourceId) return;
    if (connectSourceId === targetId) {
      setConnectSourceId(null);
      return;
    }
    const exists = edges.some(
      (e) => e.source === connectSourceId && e.target === targetId,
    );
    if (!exists) {
      const nextEdges = [
        ...edges,
        {
          id: `e_${Date.now().toString(36)}`,
          source: connectSourceId,
          target: targetId,
        },
      ];
      setEdges(nextEdges);
      void validateGraph(nodes, nextEdges);
    }
    setConnectSourceId(null);
  };

  const handleSave = async (): Promise<DevWorkflow | null> => {
    if (!name.trim()) {
      toast.error("Workflow name is required.");
      return null;
    }
    setSaving(true);
    try {
      const res = activeId
        ? await devAutomationApi.updateWorkflow(activeId, {
            project_id: workflowProjectId || null,
            name: name.trim(),
            description: description.trim(),
            nodes_json: nodes,
            edges_json: edges,
          })
        : await devAutomationApi.createWorkflow({
            project_id: workflowProjectId || null,
            name: name.trim(),
            description: description.trim(),
            nodes_json: nodes,
            edges_json: edges,
          });
      setActiveId(res.workflow.id);
      setValidationErrors(res.workflow.validation_errors_json);
      toast.success("Workflow saved.");
      await Promise.all([loadWorkflows(), refreshAll()]);
      return res.workflow;
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save workflow",
      );
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleRun = async () => {
    setRunning(true);
    try {
      const saved = await handleSave();
      if (!saved) return;
      if (!saved.is_valid) {
        toast.error("Fix validation errors before running this workflow.");
        return;
      }
      const res = await devAutomationApi.runWorkflow(
        saved.id,
        workflowProjectId || (selectedProjectId ?? null),
      );
      setLastRun(res);
      const skippedSteps = res.steps.filter((s) => s.status === "skipped");
      if (res.execution.status === "failed") {
        toast.error(
          res.execution.error ?? "Workflow failed — see step trace below.",
        );
      } else if (skippedSteps.length > 0) {
        const reason = skippedSteps
          .map((s) => s.output || `${s.label} skipped`)
          .join(" • ");
        toast.warning(reason);
      } else {
        toast.success(`Workflow finished: ${res.execution.status}`);
      }
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Workflow run failed");
    } finally {
      setRunning(false);
    }
  };

  const handleDuplicate = async () => {
    if (!activeId) return;
    try {
      const res = await devAutomationApi.duplicateWorkflow(activeId);
      selectWorkflow(res.workflow);
      toast.success("Workflow duplicated.");
      await loadWorkflows();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Duplicate failed");
    }
  };

  const handleDelete = async () => {
    if (!activeId) return;
    try {
      await devAutomationApi.deleteWorkflow(activeId);
      resetNewWorkflow();
      toast.success("Workflow deleted.");
      await Promise.all([loadWorkflows(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const stepByNodeId = new Map(
    (lastRun?.steps ?? []).map((s) => [s.node_id, s]),
  );

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(
      12,
      Math.round(e.clientX - rect.left - dragRef.current.offsetX),
    );
    const y = Math.max(
      12,
      Math.round(e.clientY - rect.top - dragRef.current.offsetY),
    );
    const targetId = dragRef.current.id;
    setNodes((prev) =>
      prev.map((n) => (n.id === targetId ? { ...n, x, y } : n)),
    );
  };

  const onCanvasPointerUp = () => {
    dragRef.current = null;
  };

  const updateSelectedNodeConfig = (key: string, value: unknown) => {
    if (!selectedNode) return;
    setNodes((prev) =>
      prev.map((n) =>
        n.id === selectedNode.id
          ? { ...n, config: { ...n.config, [key]: value } }
          : n,
      ),
    );
  };

  return (
    <AutomationShell
      title="Visual Workflow Builder"
      description="Build, validate, connect, and run multi-step local developer DAG pipelines."
      breadcrumb="Workflow Builder"
      actions={
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={resetNewWorkflow}
          >
            <Plus className="size-3.5" />
            New
          </Button>
          {activeId && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs"
                onClick={() => void handleDuplicate()}
              >
                <Copy className="size-3.5" />
                Duplicate
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs text-red-500"
                onClick={() => void handleDelete()}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save className="size-3.5" />
            Save
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={running}
            onClick={() => void handleRun()}
          >
            <Play className="size-3.5" />
            {running ? "Running…" : "Execute"}
          </Button>
        </div>
      }
    >
      {/* Top Workflow Selector & Metadata Bar */}
      <div className="border-border bg-card grid gap-3 rounded-lg border p-4 md:grid-cols-4">
        <div className="space-y-1">
          <label className="text-muted-foreground text-[11px] uppercase">
            Saved Workflows
          </label>
          <Select
            value={activeId ?? "__new__"}
            onValueChange={(val) => {
              if (val === "__new__") {
                resetNewWorkflow();
              } else {
                const found = workflows.find((w) => w.id === val);
                if (found) selectWorkflow(found);
              }
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="Choose workflow" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__new__" className="text-xs">
                + Unsaved Draft
              </SelectItem>
              {workflows.map((wf) => (
                <SelectItem key={wf.id} value={wf.id} className="text-xs">
                  {wf.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label className="text-muted-foreground text-[11px] uppercase">
            Workflow Name
          </label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="text-muted-foreground text-[11px] uppercase">
            Target Project
          </label>
          <Select
            value={workflowProjectId || "__none__"}
            onValueChange={(val) =>
              setWorkflowProjectId(val === "__none__" ? "" : val)
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder="Select project" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__" className="text-xs">
                Use Active Workspace Project
              </SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id} className="text-xs">
                  {p.display_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label className="text-muted-foreground text-[11px] uppercase">
            Description
          </label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
      </div>

      {validationErrors.length > 0 && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-3.5" />
            Workflow DAG Validation Errors
          </div>
          <ul className="mt-1 list-disc pl-5">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Node Palette */}
        <div className="border-border bg-card space-y-2 rounded-lg border p-3 lg:col-span-2">
          <h3 className="text-xs font-semibold tracking-wider uppercase">
            Node Palette
          </h3>
          <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
            {NODE_CATALOG.map((item) => (
              <Button
                key={item.type}
                size="sm"
                variant="outline"
                className="h-7 justify-start px-2 text-[11px]"
                onClick={() => addNode(item.type)}
              >
                <Plus className="mr-1.5 size-3" />
                {item.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Center Interactive Drag-and-Drop Canvas */}
        <div className="space-y-2 lg:col-span-7">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              Drag nodes to reposition. Click &ldquo;Connect&rdquo; then click a
              target node to create an edge.
            </span>
            {connectSourceId && (
              <Button
                size="sm"
                variant="secondary"
                className="h-6 text-[11px]"
                onClick={() => setConnectSourceId(null)}
              >
                Cancel Connection
              </Button>
            )}
          </div>
          <div
            ref={canvasRef}
            onPointerMove={onCanvasPointerMove}
            onPointerUp={onCanvasPointerUp}
            className="border-border bg-background relative h-[480px] overflow-auto rounded-lg border"
            style={{
              backgroundImage:
                "radial-gradient(circle, rgba(255,255,255,0.06) 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
          >
            <svg className="pointer-events-none absolute inset-0 h-full w-[1100px]">
              {edges.map((edge) => {
                const src = nodes.find((n) => n.id === edge.source);
                const dst = nodes.find((n) => n.id === edge.target);
                if (!src || !dst) return null;
                const x1 = src.x + 185;
                const y1 = src.y + 30;
                const x2 = dst.x;
                const y2 = dst.y + 30;
                const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
                return (
                  <path
                    key={edge.id}
                    d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={0.35}
                    strokeWidth={1.75}
                    className="text-foreground"
                  />
                );
              })}
            </svg>

            {nodes.map((node) => {
              const isSelected = node.id === selectedNodeId;
              const stepInfo = stepByNodeId.get(node.id);
              const stepSummary =
                stepInfo?.status === "failed"
                  ? (stepInfo.error ?? stepInfo.output)
                  : stepInfo?.status === "skipped" ||
                      stepInfo?.node_type.startsWith("git_")
                    ? stepInfo.output
                    : "";
              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest("button")) return;
                    const box = e.currentTarget.getBoundingClientRect();
                    dragRef.current = {
                      id: node.id,
                      offsetX: e.clientX - box.left,
                      offsetY: e.clientY - box.top,
                    };
                    setSelectedNodeId(node.id);
                    if (connectSourceId) handleNodeClickForConnect(node.id);
                  }}
                  style={{ left: node.x, top: node.y, width: 185 }}
                  className={`bg-card absolute cursor-grab rounded-lg border p-2.5 shadow-sm select-none ${
                    isSelected
                      ? "border-foreground ring-foreground/20 ring-1"
                      : "border-border"
                  } ${connectSourceId === node.id ? "border-blue-500" : ""}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-semibold">
                      {node.label}
                    </span>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground text-[10px]"
                      onClick={() =>
                        setConnectSourceId(
                          connectSourceId === node.id ? null : node.id,
                        )
                      }
                      title="Connect from this node"
                    >
                      <Link2 className="size-3" />
                    </button>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <Badge
                      variant="outline"
                      className="font-mono text-[9px] uppercase"
                    >
                      {node.type}
                    </Badge>
                    {stepInfo && <StatusBadge status={stepInfo.status} />}
                  </div>
                  {stepSummary && (
                    <p
                      title={stepSummary}
                      className={`mt-1 line-clamp-2 text-[10px] leading-tight ${
                        stepInfo?.status === "failed"
                          ? "text-red-500"
                          : stepInfo?.status === "skipped"
                            ? "text-amber-500"
                            : "text-muted-foreground"
                      }`}
                    >
                      {stepSummary}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Node Inspector & Edge List */}
        <div className="border-border bg-card space-y-4 rounded-lg border p-4 lg:col-span-3">
          {selectedNode ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold tracking-wider uppercase">
                  Node Inspector
                </h3>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-red-500"
                  onClick={() => removeNode(selectedNode.id)}
                >
                  Delete
                </Button>
              </div>
              <div className="space-y-1">
                <label className="text-muted-foreground">Label</label>
                <Input
                  value={selectedNode.label}
                  onChange={(e) =>
                    setNodes((prev) =>
                      prev.map((n) =>
                        n.id === selectedNode.id
                          ? { ...n, label: e.target.value }
                          : n,
                      ),
                    )
                  }
                  className="h-8 text-xs"
                />
              </div>

              {(selectedNode.type === "run_command" ||
                selectedNode.type === "run_tests" ||
                selectedNode.type === "build") && (
                <div className="space-y-1">
                  <label className="text-muted-foreground">Command</label>
                  <Input
                    value={asText(selectedNode.config.command)}
                    onChange={(e) =>
                      updateSelectedNodeConfig("command", e.target.value)
                    }
                    className="h-8 font-mono text-xs"
                  />
                </div>
              )}

              {selectedNode.type === "git_commit" && (
                <div className="space-y-1">
                  <label className="text-muted-foreground">
                    Commit Message
                  </label>
                  <Input
                    value={asText(selectedNode.config.message)}
                    onChange={(e) =>
                      updateSelectedNodeConfig("message", e.target.value)
                    }
                    className="h-8 font-mono text-xs"
                  />
                </div>
              )}

              {selectedNode.type === "condition" && (
                <div className="space-y-1">
                  <label className="text-muted-foreground">
                    Condition Expression
                  </label>
                  <Input
                    value={asText(selectedNode.config.expression)}
                    onChange={(e) =>
                      updateSelectedNodeConfig("expression", e.target.value)
                    }
                    className="h-8 font-mono text-xs"
                  />
                </div>
              )}

              {selectedNode.type === "ai_analysis" && (
                <div className="space-y-1">
                  <label className="text-muted-foreground">AI Prompt</label>
                  <Textarea
                    rows={3}
                    value={asText(selectedNode.config.prompt)}
                    onChange={(e) =>
                      updateSelectedNodeConfig("prompt", e.target.value)
                    }
                    className="text-xs"
                  />
                </div>
              )}

              {selectedNode.type === "notification" && (
                <>
                  <div className="space-y-1">
                    <label className="text-muted-foreground">Title</label>
                    <Input
                      value={asText(selectedNode.config.title)}
                      onChange={(e) =>
                        updateSelectedNodeConfig("title", e.target.value)
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-muted-foreground">Message</label>
                    <Input
                      value={asText(selectedNode.config.message)}
                      onChange={(e) =>
                        updateSelectedNodeConfig("message", e.target.value)
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </>
              )}

              {selectedNode.type === "delay" && (
                <div className="space-y-1">
                  <label className="text-muted-foreground">
                    Seconds (1–30)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={Number(selectedNode.config.seconds ?? 1)}
                    onChange={(e) =>
                      updateSelectedNodeConfig(
                        "seconds",
                        Number(e.target.value) || 1,
                      )
                    }
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground text-xs">
              Select a node on the canvas to edit its configuration.
            </p>
          )}

          <div className="border-border border-t pt-3">
            <h4 className="mb-2 text-xs font-semibold tracking-wider uppercase">
              Edges ({edges.length})
            </h4>
            <div className="max-h-40 space-y-1 overflow-y-auto text-[11px]">
              {edges.map((edge) => {
                const src = nodes.find((n) => n.id === edge.source)?.label;
                const dst = nodes.find((n) => n.id === edge.target)?.label;
                return (
                  <div
                    key={edge.id}
                    className="border-border flex items-center justify-between rounded border px-2 py-1"
                  >
                    <span className="truncate font-mono">
                      {src ?? edge.source} → {dst ?? edge.target}
                    </span>
                    <button
                      type="button"
                      className="text-red-500 hover:underline"
                      onClick={() => {
                        const nextEdges = edges.filter((e) => e.id !== edge.id);
                        setEdges(nextEdges);
                        void validateGraph(nodes, nextEdges);
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Execution Steps & Output Trace */}
      {lastRun && (
        <div className="space-y-3">
          <div className="border-border bg-card rounded-lg border p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Last Workflow Run Trace ({lastRun.steps.length} steps)
              </h3>
              <StatusBadge status={lastRun.execution.status} />
            </div>
            <div className="space-y-2">
              {lastRun.steps.map((step) => (
                <div
                  key={step.id}
                  className="border-border flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold">{step.label}</span>{" "}
                    <span className="text-muted-foreground font-mono">
                      ({step.node_type})
                    </span>
                    {step.output && (
                      <p className="text-muted-foreground mt-0.5 line-clamp-2 font-mono text-[11px]">
                        {step.output}
                      </p>
                    )}
                    {step.error && (
                      <p className="mt-0.5 line-clamp-2 font-mono text-[11px] text-red-500">
                        {step.error}
                      </p>
                    )}
                  </div>
                  <StatusBadge status={step.status} />
                </div>
              ))}
            </div>
          </div>
          <LiveTerminalPanel
            title="Aggregated Workflow Log"
            output={lastRun.execution.output || (lastRun.execution.error ?? "")}
            status={lastRun.execution.status}
          />
        </div>
      )}
    </AutomationShell>
  );
}
