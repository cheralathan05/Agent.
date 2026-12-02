"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { devAutomationApi } from "./api";
import type { DevDevice, DevProject, OverviewResponse } from "./types";

const SELECTED_PROJECT_KEY = "monolith:selected_dev_project_id";

interface DevAutomationContextValue {
  selectedProjectId: string | null;
  setSelectedProjectId: (id: string | null) => void;
  selectedProject: DevProject | null;
  projects: DevProject[];
  devices: DevDevice[];
  onlineDevicesCount: number;
  overview: OverviewResponse | undefined;
  liveLogs: Record<string, string>;
  refreshAll: () => Promise<void>;
}

const DevAutomationContext = createContext<DevAutomationContextValue>({
  selectedProjectId: null,
  setSelectedProjectId: () => undefined,
  selectedProject: null,
  projects: [],
  devices: [],
  onlineDevicesCount: 0,
  overview: undefined,
  liveLogs: {},
  refreshAll: async () => undefined,
});

export function useDevAutomation() {
  return useContext(DevAutomationContext);
}

export function DevAutomationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAutomationRoute =
    pathname?.startsWith("/workspace/automation") ?? false;
  const queryClient = useQueryClient();
  const [selectedProjectId, setSelectedProjectIdState] = useState<
    string | null
  >(null);
  const [liveLogs, setLiveLogs] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SELECTED_PROJECT_KEY);
      if (saved) setSelectedProjectIdState(saved);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const setSelectedProjectId = useCallback((id: string | null) => {
    setSelectedProjectIdState(id);
    try {
      if (id) {
        sessionStorage.setItem(SELECTED_PROJECT_KEY, id);
      } else {
        sessionStorage.removeItem(SELECTED_PROJECT_KEY);
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const { data: overview } = useQuery({
    queryKey: ["dev-automation", "overview"],
    queryFn: () => devAutomationApi.getOverview(),
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    refetchInterval: isAutomationRoute ? 20_000 : 60_000,
  });

  const { data: projectsData } = useQuery({
    queryKey: ["dev-automation", "projects", "active"],
    queryFn: () => devAutomationApi.listProjects({ status: "active" }),
    enabled: isAutomationRoute,
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });

  const projects = useMemo(
    () => projectsData?.projects ?? overview?.projects ?? [],
    [projectsData?.projects, overview?.projects],
  );
  const devices = overview?.devices ?? [];
  const onlineDevicesCount = devices.filter((d) => d.connected).length;

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0]!.id);
    } else if (
      selectedProjectId &&
      projects.length > 0 &&
      !projects.some((p) => p.id === selectedProjectId)
    ) {
      setSelectedProjectId(projects[0]!.id);
    }
  }, [projects, selectedProjectId, setSelectedProjectId]);

  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) ?? null;

  const refreshAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
  }, [queryClient]);

  // Real-time SSE listener only while browsing Developer Automation routes
  // so HTTP/1.1 connection slots stay free elsewhere in the workspace.
  useEffect(() => {
    if (!isAutomationRoute) {
      return;
    }
    const source = new EventSource("/api/dev-automation/events/stream", {
      withCredentials: true,
    });

    source.addEventListener("execution_log", (evt) => {
      try {
        const data = JSON.parse(evt.data as string) as {
          execution_id?: string;
          chunk?: string;
        };
        if (data.execution_id && data.chunk) {
          setLiveLogs((prev) => ({
            ...prev,
            [data.execution_id!]: (prev[data.execution_id!] ?? "") + data.chunk,
          }));
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });

    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    };
    source.addEventListener("execution_update", invalidate);
    source.addEventListener("device_status", invalidate);

    return () => {
      source.close();
    };
  }, [isAutomationRoute, queryClient]);

  return (
    <DevAutomationContext.Provider
      value={{
        selectedProjectId,
        setSelectedProjectId,
        selectedProject,
        projects,
        devices,
        onlineDevicesCount,
        overview,
        liveLogs,
        refreshAll,
      }}
    >
      {children}
    </DevAutomationContext.Provider>
  );
}
