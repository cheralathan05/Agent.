"use client";

import { Bot, Play, Send, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  LiveTerminalPanel,
  StatusBadge,
} from "@/components/automation/automation-shell";
import { Button } from "@/components/ui/button";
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
import type { DevExecution } from "@/core/dev-automation/types";
import { useModels } from "@/core/models/hooks";

interface AssistantTurn {
  id: string;
  prompt: string;
  reply: string;
  model: string | null;
  llm_error: string | null;
  proposed_command: string | null;
  execution: DevExecution | null;
  context_summary: Record<string, unknown>;
}

const QUICK_PROMPTS = [
  "Inspect current project Git changes and suggest a concise commit message.",
  "Analyze the latest failed test or build execution and explain likely causes.",
  "Review branch hygiene and recommend safe daily automation settings.",
  "Check project scripts and verify which test command should run.",
];

export default function AIDevAssistantPage() {
  const { selectedProject, selectedProjectId, refreshAll } = useDevAutomation();
  const { models } = useModels();

  const [prompt, setPrompt] = useState("");
  const [modelName, setModelName] = useState<string>("__default__");
  const [executeIfSafe, setExecuteIfSafe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<AssistantTurn[]>([]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    const submittedPrompt = prompt.trim();
    try {
      const res = await devAutomationApi.aiAssist({
        prompt: submittedPrompt,
        project_id: selectedProjectId,
        model_name: modelName === "__default__" ? null : modelName,
        execute_if_safe: executeIfSafe,
      });
      setTurns((prev) => [
        {
          id: `${Date.now()}`,
          prompt: submittedPrompt,
          ...res,
        },
        ...prev,
      ]);
      setPrompt("");
      if (res.execution) {
        await refreshAll();
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "AI Assistant request failed",
      );
    } finally {
      setLoading(false);
    }
  };

  const runProposedCommand = async (cmd: string) => {
    if (!selectedProjectId) {
      toast.error("Select a target project first.");
      return;
    }
    try {
      const res = await devAutomationApi.executeProjectCommand(
        selectedProjectId,
        { command: cmd, kind: "command" },
      );
      toast.success(`Command status: ${res.execution.status}`);
      await refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Execution failed");
    }
  };

  return (
    <AutomationShell
      title="AI Developer Assistant"
      description="Grounded engineering intelligence backed by your configured Gateway / local Ollama models and real project, Git, and execution telemetry."
      breadcrumb="AI Assistant"
    >
      {/* Context Summary Banner */}
      <div className="border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          <Bot className="size-4" />
          <span>
            Active Context:{" "}
            <strong>
              {selectedProject
                ? `${selectedProject.display_name} (${selectedProject.current_branch ?? "no branch"})`
                : "Global workspace (no specific project selected)"}
            </strong>
          </span>
        </div>
        <span className="text-muted-foreground font-mono text-[11px]">
          {models.length} configured LLM model(s)
        </span>
      </div>

      {/* Prompt Composer */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="border-border bg-card space-y-3 rounded-lg border p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs">Model:</span>
            <Select value={modelName} onValueChange={setModelName}>
              <SelectTrigger className="h-8 w-56 text-xs">
                <SelectValue placeholder="Default configured model" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__default__" className="text-xs">
                  Gateway Default Model
                </SelectItem>
                {models.map((m) => (
                  <SelectItem key={m.name} value={m.name} className="text-xs">
                    {m.display_name ?? m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">
              Auto-run proposed safe command
            </span>
            <Switch
              checked={executeIfSafe}
              onCheckedChange={setExecuteIfSafe}
            />
          </div>
        </div>

        <Textarea
          rows={3}
          placeholder="Ask LuminaAI about uncommitted changes, failed tests, commit messages, or next engineering steps…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="text-xs"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <Button
                key={q}
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                onClick={() => setPrompt(q)}
              >
                <Sparkles className="mr-1 size-3" />
                {q.slice(0, 38)}…
              </Button>
            ))}
          </div>

          <Button type="submit" size="sm" disabled={loading || !prompt.trim()}>
            <Send className="mr-1.5 size-3.5" />
            {loading ? "Analyzing…" : "Ask Assistant"}
          </Button>
        </div>
      </form>

      {/* Assistant Responses */}
      <div className="space-y-4">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className="border-border bg-card space-y-3 rounded-lg border p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-xs">
              <span className="font-medium">&ldquo;{turn.prompt}&rdquo;</span>
              <div className="flex items-center gap-2">
                {turn.model && (
                  <span className="text-muted-foreground font-mono text-[11px]">
                    model: {turn.model}
                  </span>
                )}
                {turn.llm_error && <StatusBadge status="warning" />}
              </div>
            </div>

            {turn.llm_error && (
              <div className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
                LLM Note: {turn.llm_error} — deterministic project telemetry
                analysis returned below.
              </div>
            )}

            <div className="text-foreground text-xs leading-relaxed whitespace-pre-wrap">
              {turn.reply}
            </div>

            {turn.proposed_command && (
              <div className="border-border bg-secondary/40 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
                <code className="font-mono">$ {turn.proposed_command}</code>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-[11px]"
                  onClick={() =>
                    void runProposedCommand(turn.proposed_command!)
                  }
                >
                  <Play className="size-3" />
                  Run on Selected Project
                </Button>
              </div>
            )}

            {turn.execution && (
              <LiveTerminalPanel
                title={`Auto-Executed: ${turn.execution.title}`}
                command={turn.execution.command}
                output={turn.execution.output || (turn.execution.error ?? "")}
                status={turn.execution.status}
              />
            )}
          </div>
        ))}
      </div>
    </AutomationShell>
  );
}
