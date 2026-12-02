"use client";

import {
  Activity,
  Bell,
  Bot,
  CalendarClock,
  FolderGit2,
  GitBranch,
  Github,
  Laptop,
  LayoutDashboard,
  PlaySquare,
  Settings2,
  Terminal,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useDevAutomation } from "@/core/dev-automation/context";

const NAV_ITEMS = [
  {
    href: "/workspace/automation",
    label: "01. Overview",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    href: "/workspace/automation/projects",
    label: "02. Projects",
    icon: FolderGit2,
  },
  {
    href: "/workspace/automation/git",
    label: "03. Git Manager",
    icon: GitBranch,
  },
  { href: "/workspace/automation/github", label: "04. GitHub", icon: Github },
  {
    href: "/workspace/automation/automations",
    label: "05. Automations",
    icon: CalendarClock,
  },
  {
    href: "/workspace/automation/workflows",
    label: "06. Workflow Builder",
    icon: Workflow,
  },
  {
    href: "/workspace/automation/command-center",
    label: "07. Command Center",
    icon: Terminal,
  },
  {
    href: "/workspace/automation/test-build",
    label: "08. Test & Build",
    icon: PlaySquare,
  },
  {
    href: "/workspace/automation/assistant",
    label: "09. AI Assistant",
    icon: Bot,
  },
  {
    href: "/workspace/automation/history",
    label: "10. Execution History",
    icon: Activity,
  },
  {
    href: "/workspace/automation/notifications",
    label: "11. Notifications",
    icon: Bell,
  },
  {
    href: "/workspace/automation/agent",
    label: "12. Local Agent",
    icon: Laptop,
  },
  {
    href: "/workspace/automation/settings",
    label: "13. Settings",
    icon: Settings2,
  },
] as const;

export function DevAutomationNav() {
  const pathname = usePathname();
  const { overview, onlineDevicesCount } = useDevAutomation();
  const unreadCount = overview?.counts.unread_notifications ?? 0;

  return (
    <SidebarGroup>
      <SidebarGroupLabel className="font-mono text-[10px] tracking-[0.18em] uppercase">
        Developer Automation
      </SidebarGroupLabel>
      <SidebarMenu>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            "exact" in item && item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                isActive={isActive}
                tooltip={item.label}
                asChild
              >
                <Link
                  href={item.href}
                  className={
                    isActive
                      ? "text-foreground font-medium"
                      : "text-muted-foreground"
                  }
                >
                  <Icon className="size-4" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </SidebarMenuButton>
              {item.href === "/workspace/automation/notifications" &&
                unreadCount > 0 && (
                  <SidebarMenuBadge className="bg-amber-500/15 text-amber-500">
                    {unreadCount}
                  </SidebarMenuBadge>
                )}
              {item.href === "/workspace/automation/agent" && (
                <SidebarMenuBadge>
                  <span
                    className={`inline-block size-2 rounded-full ${
                      onlineDevicesCount > 0
                        ? "bg-emerald-500"
                        : "bg-muted-foreground/40"
                    }`}
                    title={
                      onlineDevicesCount > 0
                        ? `${onlineDevicesCount} agent online`
                        : "Agent offline"
                    }
                  />
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}
