"""ORM model registration entry point.

Importing this module ensures all ORM models are registered with
``Base.metadata`` so Alembic autogenerate detects every table.

The actual ORM classes have moved to entity-specific subpackages:
- ``luminaai.persistence.thread_meta``
- ``luminaai.persistence.run``
- ``luminaai.persistence.feedback``
- ``luminaai.persistence.user``

``RunEventRow`` remains in ``luminaai.persistence.models.run_event`` because
its storage implementation lives in ``luminaai.runtime.events.store.db`` and
there is no matching entity directory.
"""

from luminaai.persistence.agents.model import AgentRow
from luminaai.persistence.channel_connections.model import (
    ChannelConnectionRow,
    ChannelConversationRow,
    ChannelCredentialRow,
    ChannelOAuthStateRow,
)
from luminaai.persistence.channel_leases.model import ChannelLeaseRow
from luminaai.persistence.channel_runtime_configs.model import ChannelRuntimeConfigRow
from luminaai.persistence.channel_thread_bindings.model import ChannelThreadBindingRow
from luminaai.persistence.coordination.model import CoordinationArtifactRow, CoordinationAssignmentRow, CoordinationExecutionRow, CoordinationGrantRow, CoordinationInputRow, CoordinationTaskRow
from luminaai.persistence.dev_automation.model import (
    DevApprovalRequestRow,
    DevAuditLogRow,
    DevAutomationRow,
    DevDevicePairingRow,
    DevDeviceRow,
    DevExecutionRow,
    DevGitConfigRow,
    DevGitHubConnectionRow,
    DevGitHubRepositoryRow,
    DevNotificationRow,
    DevProjectRow,
    DevWorkflowRow,
    DevWorkflowStepRow,
)
from luminaai.persistence.extension_leases.model import ExtensionExecutionLeaseRow
from luminaai.persistence.feedback.model import FeedbackRow
from luminaai.persistence.login_throttle.model import LoginThrottleRow
from luminaai.persistence.managed_subagents.model import ManagedSubagentRow
from luminaai.persistence.mcp_agent_grants.model import McpAgentGrantRow
from luminaai.persistence.mcp_oauth_tokens.model import McpOAuthTokenRow
from luminaai.persistence.mcp_tasks.model import McpTaskRow
from luminaai.persistence.models.run_event import RunEventRow, RunEventThreadSeqRow
from luminaai.persistence.notification_deliveries.model import NotificationDeliveryRow
from luminaai.persistence.personal_access_tokens.model import PersonalAccessTokenRow
from luminaai.persistence.projects.model import ProjectDocumentRow, ProjectRow
from luminaai.persistence.run.model import RunChangeClockRow, RunRow
from luminaai.persistence.scheduled_task_events.model import ScheduledTaskEventRow
from luminaai.persistence.scheduled_task_runs.model import ScheduledTaskRunRow
from luminaai.persistence.scheduled_tasks.model import ScheduledTaskRow
from luminaai.persistence.skill_mutations.model import SkillAssetRow, SkillOperationRow, SkillOwnerRow, SkillProposalRow
from luminaai.persistence.subagent_batches.model import SubagentBatchItemRow, SubagentBatchRow
from luminaai.persistence.thread_meta.model import ThreadMetaRow
from luminaai.persistence.thread_reads.model import ThreadReadMarkerRow, ThreadReadVersionRow
from luminaai.persistence.thread_shares.model import ShareArtifactRow, ThreadShareRow
from luminaai.persistence.tool_approvals.model import ToolApprovalRow
from luminaai.persistence.user.im_notifications import ImNotificationPreferenceRow
from luminaai.persistence.user.model import UserPreferenceRow, UserRow
from luminaai.persistence.webhook_delivery.model import WebhookDeliveryRow

__all__ = [
    "ShareArtifactRow",
    "ThreadShareRow",
    "ToolApprovalRow",
    "ExtensionExecutionLeaseRow",
    "AgentRow",
    "ChannelConnectionRow",
    "ChannelConversationRow",
    "ChannelCredentialRow",
    "ChannelLeaseRow",
    "ChannelOAuthStateRow",
    "ChannelRuntimeConfigRow",
    "ChannelThreadBindingRow",
    "CoordinationArtifactRow",
    "CoordinationAssignmentRow",
    "CoordinationExecutionRow",
    "CoordinationGrantRow",
    "CoordinationInputRow",
    "CoordinationTaskRow",
    "FeedbackRow",
    "LoginThrottleRow",
    "McpAgentGrantRow",
    "McpOAuthTokenRow",
    "McpTaskRow",
    "ManagedSubagentRow",
    "NotificationDeliveryRow",
    "PersonalAccessTokenRow",
    "ProjectDocumentRow",
    "ProjectRow",
    "RunEventRow",
    "RunEventThreadSeqRow",
    "RunChangeClockRow",
    "RunRow",
    "SkillAssetRow",
    "SkillOperationRow",
    "SkillOwnerRow",
    "SkillProposalRow",
    "ScheduledTaskEventRow",
    "ScheduledTaskRow",
    "ScheduledTaskRunRow",
    "SubagentBatchRow",
    "SubagentBatchItemRow",
    "ThreadMetaRow",
    "ThreadReadMarkerRow",
    "ThreadReadVersionRow",
    "UserPreferenceRow",
    "ImNotificationPreferenceRow",
    "UserRow",
    "WebhookDeliveryRow",
    "DevApprovalRequestRow",
    "DevAuditLogRow",
    "DevAutomationRow",
    "DevDevicePairingRow",
    "DevDeviceRow",
    "DevExecutionRow",
    "DevGitConfigRow",
    "DevGitHubConnectionRow",
    "DevGitHubRepositoryRow",
    "DevNotificationRow",
    "DevProjectRow",
    "DevWorkflowRow",
    "DevWorkflowStepRow",
]
