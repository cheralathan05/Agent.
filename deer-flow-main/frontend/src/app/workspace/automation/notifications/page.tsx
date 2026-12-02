"use client";

import { Bell, CheckCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AutomationShell,
  EmptyStateCard,
  StatusBadge,
} from "@/components/automation/automation-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { devAutomationApi } from "@/core/dev-automation/api";
import { useDevAutomation } from "@/core/dev-automation/context";
import type { DevNotification } from "@/core/dev-automation/types";

export default function NotificationsPage() {
  const { refreshAll } = useDevAutomation();
  const [notifications, setNotifications] = useState<DevNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await devAutomationApi.listNotifications(unreadOnly, 100);
      setNotifications(res.notifications);
      setUnreadCount(res.unread_count);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to load notifications",
      );
    } finally {
      setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (ids?: string[]) => {
    try {
      await devAutomationApi.markNotificationsRead(ids);
      await Promise.all([loadNotifications(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  const handleClear = async () => {
    try {
      await devAutomationApi.clearNotifications();
      toast.success("Notifications cleared.");
      await Promise.all([loadNotifications(), refreshAll()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Clear failed");
    }
  };

  return (
    <AutomationShell
      title="Notifications"
      description="Live alerts for scheduled runs, failures, pending command approvals, and agent connectivity."
      breadcrumb="Notifications"
      showProjectSelector={false}
      actions={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={unreadCount === 0}
            onClick={() => void handleMarkRead()}
          >
            <CheckCheck className="size-3.5" />
            Mark All Read
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs text-red-500"
            disabled={notifications.length === 0}
            onClick={() => void handleClear()}
          >
            <Trash2 className="size-3.5" />
            Clear All
          </Button>
        </div>
      }
    >
      <div className="border-border bg-card flex items-center justify-between rounded-lg border px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          <Bell className="size-4" />
          <span>
            <strong>{unreadCount}</strong> unread notification(s)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Unread only</span>
          <Switch checked={unreadOnly} onCheckedChange={setUnreadOnly} />
        </div>
      </div>

      {loading ? (
        <div className="border-border bg-card rounded-lg border p-6 text-center text-xs">
          Loading notifications…
        </div>
      ) : notifications.length === 0 ? (
        <EmptyStateCard
          title="Inbox is clear"
          description="Developer automation events, approval requests, and execution errors appear here automatically."
        />
      ) : (
        <div className="border-border bg-card divide-border divide-y rounded-lg border">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 text-xs ${
                n.read_at ? "opacity-75" : "bg-secondary/20"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={n.severity} />
                  <span className="font-semibold">{n.title}</span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {n.category}
                  </Badge>
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  {n.message}
                </p>
                <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-[10px]">
                  <span>{new Date(n.created_at).toLocaleString()}</span>
                  {n.project_id && (
                    <Link
                      href={`/workspace/automation/projects/${n.project_id}`}
                      className="text-foreground hover:underline"
                    >
                      View Project
                    </Link>
                  )}
                  {n.execution_id && (
                    <Link
                      href="/workspace/automation/history"
                      className="text-foreground hover:underline"
                    >
                      Inspect Execution
                    </Link>
                  )}
                </div>
              </div>

              {!n.read_at && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[11px]"
                  onClick={() => void handleMarkRead([n.id])}
                >
                  Mark Read
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </AutomationShell>
  );
}
