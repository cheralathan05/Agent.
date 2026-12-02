"""Visual DAG Workflow validation and real backend execution engine."""

from __future__ import annotations

import asyncio
from collections import defaultdict, deque
from datetime import UTC, datetime
from typing import Any

from app.gateway.dev_automation.execution_service import ExecutionService
from app.gateway.dev_automation.git_service import GitService
from app.gateway.dev_automation.security import redact_secrets
from deerflow.persistence.dev_automation import DevAutomationRepository

SUPPORTED_NODE_TYPES: frozenset[str] = frozenset(
    {
        "start",
        "git_status",
        "git_fetch",
        "git_pull",
        "git_add",
        "git_commit",
        "git_push",
        "run_command",
        "run_tests",
        "build",
        "ai_analysis",
        "condition",
        "approval",
        "notification",
        "delay",
        "end",
    }
)


def validate_workflow_graph(nodes: list[dict[str, Any]], edges: list[dict[str, Any]]) -> tuple[bool, list[str]]:
    """Validate workflow nodes, edges, start/end presence, and DAG acyclicity."""
    errors: list[str] = []
    if not nodes:
        return False, ["Workflow must contain at least one node."]

    node_ids: set[str] = set()
    starts = 0
    for node in nodes:
        nid = str(node.get("id") or "").strip()
        ntype = str(node.get("type") or "").strip()
        if not nid:
            errors.append("Every node must have a non-empty id.")
            continue
        if nid in node_ids:
            errors.append(f"Duplicate node id '{nid}'.")
        node_ids.add(nid)
        if ntype not in SUPPORTED_NODE_TYPES:
            errors.append(f"Unsupported node type '{ntype}' on node '{nid}'.")
        if ntype == "start":
            starts += 1

    if starts == 0:
        errors.append("Workflow must include a 'start' node.")
    elif starts > 1:
        errors.append("Workflow must have only one 'start' node.")

    adj: dict[str, list[str]] = defaultdict(list)
    indegree: dict[str, int] = {nid: 0 for nid in node_ids}
    for edge in edges:
        src = str(edge.get("source") or "").strip()
        tgt = str(edge.get("target") or "").strip()
        if src not in node_ids or tgt not in node_ids:
            errors.append(f"Edge '{src} -> {tgt}' references a missing node.")
            continue
        adj[src].append(tgt)
        indegree[tgt] += 1

    # Kahn's algorithm cycle check
    q = deque([nid for nid, deg in indegree.items() if deg == 0])
    visited = 0
    while q:
        curr = q.popleft()
        visited += 1
        for nxt in adj[curr]:
            indegree[nxt] -= 1
            if indegree[nxt] == 0:
                q.append(nxt)
    if visited != len(node_ids):
        errors.append("Workflow graph contains a cycle; workflows must be acyclic (DAG).")

    return len(errors) == 0, errors


class WorkflowEngineService:
    """Executes saved visual workflows step-by-step against real Local Agent & backend services."""

    def __init__(
        self,
        repo: DevAutomationRepository,
        git_service: GitService,
        execution_service: ExecutionService,
        ai_service: Any = None,
    ) -> None:
        self._repo = repo
        self._git = git_service
        self._exec = execution_service
        self._ai = ai_service
        self._cancelled_executions: set[str] = set()

    def set_ai_service(self, ai_service: Any) -> None:
        self._ai = ai_service

    def request_cancel(self, execution_id: str) -> None:
        self._cancelled_executions.add(execution_id)

    async def execute_workflow(
        self,
        *,
        workflow_id: str,
        user_id: str,
        project_id_override: str | None = None,
        trigger: str = "manual",
    ) -> dict[str, Any]:
        workflow = await self._repo.get_workflow(workflow_id, user_id)
        if workflow is None:
            raise KeyError("Workflow not found")

        nodes: list[dict[str, Any]] = workflow.get("nodes_json") or []
        edges: list[dict[str, Any]] = workflow.get("edges_json") or []
        is_valid, errors = validate_workflow_graph(nodes, edges)
        if not is_valid:
            raise ValueError("; ".join(errors))

        project_id = project_id_override or workflow.get("project_id")
        started = datetime.now(UTC)
        execution = await self._repo.create_execution(
            user_id=user_id,
            data={
                "project_id": project_id,
                "workflow_id": workflow_id,
                "kind": "workflow",
                "trigger": trigger,
                "title": f"Workflow: {workflow['name']}",
                "status": "running",
                "started_at": started,
                "metadata_json": {"workflow_name": workflow["name"]},
            },
        )

        node_map = {str(n["id"]): n for n in nodes}
        outgoing: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for edge in edges:
            outgoing[str(edge["source"])].append(edge)

        start_node = next(n for n in nodes if n.get("type") == "start")
        queue: deque[str] = deque([str(start_node["id"])])
        executed_nodes: set[str] = set()
        context: dict[str, Any] = {
            "last_ok": True,
            "last_output": "",
            "has_changes": False,
        }
        transcript: list[str] = []
        final_status = "succeeded"
        final_error: str | None = None

        while queue:
            if execution["id"] in self._cancelled_executions:
                final_status = "cancelled"
                final_error = "Workflow execution cancelled by user."
                break

            node_id = queue.popleft()
            if node_id in executed_nodes:
                continue
            executed_nodes.add(node_id)
            node = node_map[node_id]
            ntype = str(node.get("type"))
            cfg = dict(node.get("config") or {})
            label = str(node.get("label") or ntype)
            step_start = datetime.now(UTC)

            await self._repo.upsert_workflow_step(
                user_id=user_id,
                execution_id=execution["id"],
                data={
                    "node_id": node_id,
                    "node_type": ntype,
                    "label": label,
                    "status": "running",
                    "started_at": step_start,
                },
            )

            step_ok = True
            step_output = ""
            step_error: str | None = None
            branch_match: str | None = None
            context.pop("step_status", None)

            try:
                step_output, branch_match = await self._run_single_node(
                    ntype=ntype,
                    cfg=cfg,
                    user_id=user_id,
                    project_id=project_id,
                    execution_id=execution["id"],
                    context=context,
                )
            except Exception as exc:
                step_ok = False
                step_error = redact_secrets(str(exc))

            step_status = str(context.pop("step_status", None) or ("succeeded" if step_ok else "failed"))
            if step_status == "skipped" and step_output:
                skipped_notes = context.setdefault("skipped_notes", [])
                if isinstance(skipped_notes, list):
                    skipped_notes.append(step_output)

            step_end = datetime.now(UTC)
            step_dur = int((step_end - step_start).total_seconds() * 1000)
            await self._repo.upsert_workflow_step(
                user_id=user_id,
                execution_id=execution["id"],
                data={
                    "node_id": node_id,
                    "node_type": ntype,
                    "label": label,
                    "status": step_status,
                    "output": redact_secrets(step_output),
                    "error": step_error,
                    "finished_at": step_end,
                    "duration_ms": step_dur,
                },
            )
            transcript.append(
                f"[{label}] ({step_status if step_status == 'skipped' else ('ok' if step_ok else 'failed')}) {step_output or step_error or ''}".strip()
            )
            context["last_ok"] = step_ok
            context["last_output"] = step_output

            if not step_ok and not cfg.get("continue_on_error", False):
                final_status = "failed"
                final_error = step_error or f"Node '{label}' failed."
                break

            for edge in outgoing.get(node_id, []):
                cond = edge.get("condition")
                if ntype == "condition" and cond and branch_match and str(cond).lower() != branch_match.lower():
                    continue
                if cond == "on_error" and step_ok:
                    continue
                if cond == "on_success" and not step_ok:
                    continue
                queue.append(str(edge["target"]))

        self._cancelled_executions.discard(execution["id"])
        finished = datetime.now(UTC)
        duration_ms = int((finished - started).total_seconds() * 1000)
        updated = await self._repo.update_execution(
            execution["id"],
            user_id,
            {
                "status": final_status,
                "exit_code": 0 if final_status == "succeeded" else 1,
                "output": redact_secrets("\n".join(transcript)),
                "error": final_error,
                "finished_at": finished,
                "duration_ms": duration_ms,
            },
        )
        skipped_notes = [str(x) for x in (context.get("skipped_notes") or []) if str(x).strip()]
        notif_severity = "error" if final_status != "succeeded" else ("warning" if skipped_notes else "success")
        notif_message = (
            final_error
            or (
                f"{'; '.join(skipped_notes)} (Executed {len(executed_nodes)} node(s) in {duration_ms}ms.)"
                if skipped_notes
                else f"Executed {len(executed_nodes)} node(s) in {duration_ms}ms."
            )
        )
        await self._repo.create_notification(
            user_id=user_id,
            project_id=project_id,
            execution_id=execution["id"],
            category="workflow_completed" if final_status == "succeeded" else "workflow_failed",
            severity=notif_severity,
            title=f"Workflow '{workflow['name']}' {final_status}",
            message=notif_message,
        )
        steps = await self._repo.list_workflow_steps(execution["id"], user_id)
        return {"execution": updated, "steps": steps}

    async def _run_single_node(
        self,
        *,
        ntype: str,
        cfg: dict[str, Any],
        user_id: str,
        project_id: str | None,
        execution_id: str,
        context: dict[str, Any],
    ) -> tuple[str, str | None]:
        if ntype in {"start", "end"}:
            return f"{ntype} completed", None

        if ntype == "delay":
            secs = min(60, max(0, float(cfg.get("seconds", 1))))
            await asyncio.sleep(secs)
            return f"Waited {secs:.1f}s", None

        if ntype == "notification":
            await self._repo.create_notification(
                user_id=user_id,
                project_id=project_id,
                execution_id=execution_id,
                category="workflow_notification",
                severity=str(cfg.get("severity") or "info"),
                title=str(cfg.get("title") or "Workflow notification"),
                message=str(cfg.get("message") or context.get("last_output") or "Workflow step reached."),
            )
            return "Notification dispatched", None

        if ntype == "condition":
            expr = str(cfg.get("expression") or "has_changes")
            if expr == "has_changes":
                matched = bool(context.get("has_changes"))
            elif expr == "last_ok":
                matched = bool(context.get("last_ok"))
            else:
                matched = expr.lower() in str(context.get("last_output") or "").lower()
            return f"Condition '{expr}' -> {matched}", ("true" if matched else "false")

        if ntype == "approval":
            approval = await self._repo.create_approval(
                user_id=user_id,
                data={
                    "execution_id": execution_id,
                    "project_id": project_id,
                    "action_type": "workflow_gate",
                    "summary": str(cfg.get("summary") or "Workflow approval checkpoint"),
                    "command_preview": str(cfg.get("details") or ""),
                },
            )
            await self._repo.create_notification(
                user_id=user_id,
                project_id=project_id,
                execution_id=execution_id,
                category="approval_required",
                severity="warning",
                title="Workflow awaiting approval",
                message=approval["summary"],
            )
            # Poll until decided or timeout (up to 120s in live runs)
            timeout_s = min(300, max(5, int(cfg.get("timeout_seconds", 60))))
            deadline = asyncio.get_running_loop().time() + timeout_s
            while asyncio.get_running_loop().time() < deadline:
                pending = await self._repo.list_approvals(user_id, status="all")
                current = next((a for a in pending if a["id"] == approval["id"]), None)
                if current and current["status"] == "approved":
                    return "Approval granted", None
                if current and current["status"] == "rejected":
                    raise RuntimeError("Workflow approval rejected by user.")
                await asyncio.sleep(1.0)
            raise TimeoutError("Timed out waiting for workflow approval.")

        if not project_id:
            raise ValueError(f"Node '{ntype}' requires a linked project.")

        if ntype == "git_status":
            res = await self._git.read_git(project_id=project_id, user_id=user_id, op="status")
            files = res.get("files") or []
            context["has_changes"] = len(files) > 0
            return f"Branch {res.get('branch')}, {len(files)} modified file(s)", None

        if ntype == "git_commit":
            safe_res = await self._git.safe_commit_changes(
                project_id=project_id,
                user_id=user_id,
                message=str(cfg.get("message") or "").strip() or None,
                trigger="workflow",
                auto_stage=bool(cfg.get("auto_stage", True)),
                stage_all_safe=bool(cfg.get("stage_all", False)),
                default_template="chore(workflow): automated commit",
            )
            if safe_res.get("skipped_clean"):
                if cfg.get("fail_on_clean"):
                    raise RuntimeError(safe_res.get("output") or "No code changes to commit (working tree clean).")
                context["step_status"] = "skipped"
                return safe_res.get("output") or "No code changes to commit (working tree clean).", None
            if not safe_res.get("ok"):
                raise RuntimeError(safe_res.get("error") or "git_commit failed")
            commit_hash = safe_res.get("commit_hash")
            return safe_res.get("output") or f"Committed {commit_hash or 'changes'}", None

        if ntype in {"git_fetch", "git_pull", "git_add", "git_push"}:
            op_map = {
                "git_fetch": "fetch",
                "git_pull": "pull",
                "git_add": "stage",
                "git_push": "push",
            }
            op = op_map[ntype]
            params: dict[str, Any] = {}
            if op == "stage":
                params["files"] = cfg.get("files") or ["."]
            res = await self._git.mutate_git(
                project_id=project_id,
                user_id=user_id,
                op=op,
                params=params,
                trigger="workflow",
                bypass_push_approval=bool(cfg.get("bypass_approval", False)),
            )
            ex = res.get("execution") or {}
            if ex.get("status") == "failed":
                raise RuntimeError(ex.get("error") or f"{ntype} failed")
            return ex.get("output") or f"{ntype} -> {ex.get('status')}", None

        if ntype in {"run_command", "run_tests", "build"}:
            default_cmds = {"run_tests": "pytest", "build": "npm run build"}
            cmd = str(cfg.get("command") or default_cmds.get(ntype) or "").strip()
            if not cmd:
                raise ValueError(f"Node '{ntype}' requires a command.")
            kind = "test" if ntype == "run_tests" else ("build" if ntype == "build" else "command")
            res = await self._exec.run_command(
                user_id=user_id,
                project_id=project_id,
                command=cmd,
                kind=kind,
                trigger="workflow",
                bypass_approval=bool(cfg.get("bypass_approval", False)),
            )
            ex = res["execution"]
            if ex["status"] != "succeeded":
                raise RuntimeError(ex.get("error") or f"Command '{cmd}' ended with status {ex['status']}")
            return ex.get("output") or f"{cmd} succeeded", None

        if ntype == "ai_analysis":
            if self._ai is None:
                return "AI analysis skipped (AI service unavailable)", None
            prompt = str(cfg.get("prompt") or "Summarize current project Git status and recent changes.")
            ai_res = await self._ai.analyze_project_request(
                user_id=user_id,
                project_id=project_id,
                prompt=prompt,
            )
            return str(ai_res.get("reply") or ""), None

        raise ValueError(f"Unhandled node type '{ntype}'")
