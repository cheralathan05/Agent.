"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Laptop, Plus, RefreshCw, Trash2 } from "lucide-react";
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
import { devAutomationApi } from "@/core/dev-automation/api";
import type { DevDevice, DevPairingResult } from "@/core/dev-automation/types";

export default function LocalAgentPage() {
  const queryClient = useQueryClient();
  const [deviceName, setDeviceName] = useState("Windows Workstation");
  const [pairing, setPairing] = useState<DevPairingResult | null>(null);
  const [rotatedTokenInfo, setRotatedTokenInfo] = useState<{
    deviceName: string;
    token: string;
  } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DevDevice | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["dev-automation", "devices"],
    queryFn: () => devAutomationApi.listDevices(),
    refetchInterval: 10_000,
  });

  const devices = data?.devices ?? [];

  const createPairMutation = useMutation({
    mutationFn: () => devAutomationApi.createPairingCode(deviceName),
    onSuccess: (res) => {
      setPairing(res);
      toast.success("Pairing code generated (valid for 15 minutes)");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const connectLocalHostMutation = useMutation({
    mutationFn: () => devAutomationApi.connectLocalHost(),
    onSuccess: async (res) => {
      toast.success(
        `Connected '${res.device.name}' automatically via Built-In Windows Host Bridge`,
      );
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const rotateMutation = useMutation({
    mutationFn: (device: DevDevice) =>
      devAutomationApi.rotateDeviceToken(device.id),
    onSuccess: (res, device) => {
      setRotatedTokenInfo({
        deviceName: device.name,
        token: res.device_token,
      });
      toast.success("Device token rotated");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => devAutomationApi.deleteDevice(id),
    onSuccess: async () => {
      toast.success("Device removed");
      setRevokeTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["dev-automation"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const copyText = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  };

  const gatewayUrl =
    typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.hostname}:8001`
      : "http://127.0.0.1:8001";

  return (
    <AutomationShell
      title="Windows Local Agent"
      description="Pair your Windows laptop to connect VS Code projects, Git repositories, and command execution securely."
      breadcrumb="Local Agent"
      showProjectSelector={false}
    >
      {/* Automatic Always-Online Local Windows Host Card */}
      <div className="border-border bg-card flex flex-wrap items-center justify-between gap-4 rounded-lg border p-5">
        <div>
          <h2 className="text-sm font-semibold">
            Built-In Windows Host Connection (Always Online)
          </h2>
          <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
            Automatically connects this Windows computer directly through the
            LuminaAI Gateway — no separate PowerShell window required, and no
            disconnections when closing terminals.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => connectLocalHostMutation.mutate()}
          disabled={connectLocalHostMutation.isPending}
          className="h-9 gap-1.5 text-xs"
        >
          <Laptop className="size-3.5" />
          {connectLocalHostMutation.isPending
            ? "Connecting…"
            : "Connect This Windows PC"}
        </Button>
      </div>

      {/* Pair Additional / Remote Device Card */}
      <div className="border-border bg-card rounded-lg border p-5">
        <h2 className="text-sm font-semibold">
          Pair Remote / Additional Windows Machine (Optional)
        </h2>
        <p className="text-muted-foreground mt-1 text-xs">
          Generate a single-use pairing code and connect your local agent via
          outbound authenticated WebSocket.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Input
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            placeholder="Workstation name…"
            className="h-9 w-64 text-xs"
          />
          <Button
            size="sm"
            onClick={() => createPairMutation.mutate()}
            disabled={createPairMutation.isPending || !deviceName.trim()}
            className="h-9 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            Generate Pairing Code
          </Button>
        </div>

        {pairing && (
          <div className="border-border bg-background mt-4 space-y-3 rounded-md border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-muted-foreground font-mono text-[10px] uppercase">
                  One-Time Pairing Code
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold tracking-wider">
                  {pairing.pairing_code}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => void copyText(pairing.pairing_code)}
              >
                <Copy className="size-3.5" /> Copy Code
              </Button>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="font-medium">
                Step 1 — Pair on Windows PowerShell:
              </div>
              <div className="border-border bg-card flex items-center justify-between gap-2 rounded border px-3 py-2 font-mono text-[11px]">
                <code className="overflow-x-auto">
                  {`.\\.venv\\Scripts\\python.exe local_agent\\monolith_agent.py pair --server ${gatewayUrl} --code ${pairing.pairing_code} --name "${pairing.device_name}"`}
                </code>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  onClick={() =>
                    void copyText(
                      `.\\.venv\\Scripts\\python.exe local_agent\\monolith_agent.py pair --server ${gatewayUrl} --code ${pairing.pairing_code} --name "${pairing.device_name}"`,
                    )
                  }
                >
                  <Copy className="size-3.5" />
                </Button>
              </div>

              <div className="pt-1 font-medium">
                Step 2 — Start the Local Agent daemon:
              </div>
              <div className="border-border bg-card flex items-center justify-between gap-2 rounded border px-3 py-2 font-mono text-[11px]">
                <code>
                  {`.\\.venv\\Scripts\\python.exe local_agent\\monolith_agent.py run`}
                </code>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  onClick={() =>
                    void copyText(
                      `.\\.venv\\Scripts\\python.exe local_agent\\monolith_agent.py run`,
                    )
                  }
                >
                  <Copy className="size-3.5" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Registered Devices */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Registered Devices</h2>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={() =>
              void queryClient.invalidateQueries({
                queryKey: ["dev-automation", "devices"],
              })
            }
          >
            <RefreshCw className="size-3" /> Refresh
          </Button>
        </div>

        {isLoading ? (
          <div className="border-border bg-card text-muted-foreground rounded-lg border p-6 text-center text-xs">
            Checking connected devices…
          </div>
        ) : devices.length === 0 ? (
          <EmptyStateCard
            title="No devices paired"
            description="Generate a pairing code above and run monolith_agent.py on your Windows laptop."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {devices.map((dev) => {
              const tools = dev.capabilities_json?.tools ?? {};
              const availableTools = Object.entries(tools)
                .filter(([, ok]) => ok)
                .map(([name]) => name);

              return (
                <div
                  key={dev.id}
                  className="border-border bg-card space-y-3 rounded-lg border p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Laptop className="text-muted-foreground size-5" />
                      <div>
                        <div className="text-sm font-semibold">{dev.name}</div>
                        <div className="text-muted-foreground font-mono text-[11px]">
                          {dev.hostname} · {dev.os_version}
                        </div>
                      </div>
                    </div>
                    <StatusBadge
                      status={dev.connected ? "online" : "offline"}
                    />
                  </div>

                  <div className="text-muted-foreground flex flex-wrap gap-1.5 font-mono text-[10px]">
                    {availableTools.map((tool) => (
                      <span
                        key={tool}
                        className="border-border bg-secondary rounded border px-1.5 py-0.5"
                      >
                        {tool}
                      </span>
                    ))}
                  </div>

                  <div className="border-border flex items-center justify-between border-t pt-3 text-xs">
                    <span className="text-muted-foreground font-mono text-[11px]">
                      Agent v{dev.agent_version || "1.0.0"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 text-xs"
                        onClick={() => rotateMutation.mutate(dev)}
                      >
                        <KeyRound className="size-3" /> Rotate Token
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7 text-red-500"
                        title="Revoke device"
                        onClick={() => setRevokeTarget(dev)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Rotated Token Modal */}
      <Dialog
        open={rotatedTokenInfo !== null}
        onOpenChange={(o) => !o && setRotatedTokenInfo(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              New Device Token ({rotatedTokenInfo?.deviceName})
            </DialogTitle>
            <DialogDescription>
              Copy this token now. It is stored hashed on the server and will
              not be shown again.
            </DialogDescription>
          </DialogHeader>
          <div className="border-border bg-background flex items-center justify-between gap-2 rounded border p-3 font-mono text-xs">
            <code className="break-all">{rotatedTokenInfo?.token}</code>
            <Button
              size="icon"
              variant="ghost"
              onClick={() =>
                rotatedTokenInfo && void copyText(rotatedTokenInfo.token)
              }
            >
              <Copy className="size-3.5" />
            </Button>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={() => setRotatedTokenInfo(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke Confirmation */}
      <Dialog
        open={revokeTarget !== null}
        onOpenChange={(o) => !o && setRevokeTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke Device Access?</DialogTitle>
            <DialogDescription>
              Revoking <strong>{revokeTarget?.name}</strong> immediately
              invalidates its agent token and disconnects it from LuminaAI.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRevokeTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() =>
                revokeTarget && deleteMutation.mutate(revokeTarget.id)
              }
            >
              Revoke Device
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AutomationShell>
  );
}
