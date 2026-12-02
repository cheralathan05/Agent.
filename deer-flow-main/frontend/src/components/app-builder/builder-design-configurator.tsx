"use client";

import { Palette, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { BuilderDesignSystem } from "@/core/app-builder/types";

interface BuilderDesignConfiguratorProps {
  design: Partial<BuilderDesignSystem>;
  onChange: (next: Partial<BuilderDesignSystem>) => void;
  onSave?: () => void;
  saving?: boolean;
}

const THEME_PRESETS: Array<{
  label: string;
  patch: Partial<BuilderDesignSystem>;
}> = [
  {
    label: "Monochrome Obsidian",
    patch: {
      mode: "dark",
      primary_color: "#ffffff",
      secondary_color: "#14161b",
      accent_color: "#38bdf8",
      background_color: "#08090c",
    },
  },
  {
    label: "Black & Violet",
    patch: {
      mode: "dark",
      primary_color: "#ffffff",
      secondary_color: "#14121d",
      accent_color: "#a855f7",
      background_color: "#07060b",
    },
  },
  {
    label: "Crisp Minimal Light",
    patch: {
      mode: "light",
      primary_color: "#09090b",
      secondary_color: "#f4f4f5",
      accent_color: "#2563eb",
      background_color: "#fafafa",
    },
  },
  {
    label: "Emerald Terminal",
    patch: {
      mode: "dark",
      primary_color: "#ecfdf5",
      secondary_color: "#0d1613",
      accent_color: "#10b981",
      background_color: "#060b09",
    },
  },
];

export function BuilderDesignConfigurator({
  design,
  onChange,
  onSave,
  saving = false,
}: BuilderDesignConfiguratorProps) {
  const bg = design.background_color ?? "#08090c";
  const sec = design.secondary_color ?? "#14161b";
  const fg = design.primary_color ?? "#ffffff";
  const acc = design.accent_color ?? "#38bdf8";
  const mode = design.mode ?? "dark";

  const updateField = (key: keyof BuilderDesignSystem, val: string) => {
    onChange({ ...design, [key]: val });
  };

  const colorFields: Array<{
    key: keyof BuilderDesignSystem;
    label: string;
    value: string;
  }> = [
    { key: "primary_color", label: "Primary Text", value: fg },
    { key: "secondary_color", label: "Secondary Surface", value: sec },
    { key: "accent_color", label: "Accent Color", value: acc },
    { key: "background_color", label: "Background", value: bg },
  ];

  return (
    <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#101114] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Palette className="h-4 w-4 text-zinc-400" />
          Visual Design System Configurator
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {THEME_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange({ ...design, ...p.patch })}
              className="inline-flex items-center gap-1 rounded border border-white/10 bg-[#08090a] px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: p.patch.accent_color }}
              />
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Controls */}
        <div className="space-y-3 lg:col-span-7">
          <div className="grid grid-cols-2 gap-3">
            {colorFields.map((cf) => (
              <div
                key={cf.key}
                className="rounded-lg border border-white/[0.06] bg-[#090a0c] p-2.5"
              >
                <div className="mb-1.5 text-[11px] text-zinc-400">
                  {cf.label}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={cf.label}
                    value={
                      /^#[0-9a-f]{6}$/i.test(cf.value) ? cf.value : "#ffffff"
                    }
                    onChange={(e) => updateField(cf.key, e.target.value)}
                    className="h-7 w-9 shrink-0 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                  />
                  <Input
                    value={cf.value}
                    onChange={(e) => updateField(cf.key, e.target.value)}
                    className="h-7 border-white/10 bg-[#08090a] font-mono text-[11px] text-zinc-100"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Mode</span>
              <Select
                value={mode}
                onValueChange={(v) => updateField("mode", v)}
              >
                <SelectTrigger className="h-8 border-white/10 bg-[#08090a] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                  <SelectItem value="dark">Dark</SelectItem>
                  <SelectItem value="light">Light</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">Font</span>
              <Select
                value={design.font_family ?? "Inter, system-ui, sans-serif"}
                onValueChange={(v) => updateField("font_family", v)}
              >
                <SelectTrigger className="h-8 border-white/10 bg-[#08090a] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                  <SelectItem value="Inter, system-ui, sans-serif">
                    Inter
                  </SelectItem>
                  <SelectItem value="Geist, system-ui, sans-serif">
                    Geist Sans
                  </SelectItem>
                  <SelectItem value="ui-monospace, monospace">
                    Mono Studio
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">
                Layout
              </span>
              <Select
                value={design.layout ?? "sidebar"}
                onValueChange={(v) => updateField("layout", v)}
              >
                <SelectTrigger className="h-8 border-white/10 bg-[#08090a] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                  <SelectItem value="sidebar">Sidebar Workspace</SelectItem>
                  <SelectItem value="topnav">Top Navigation</SelectItem>
                  <SelectItem value="split">Split Canvas</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <span className="mb-1 block text-[11px] text-zinc-400">
                Animation
              </span>
              <Select
                value={design.animation_style ?? "crisp"}
                onValueChange={(v) => updateField("animation_style", v)}
              >
                <SelectTrigger className="h-8 border-white/10 bg-[#08090a] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-white/10 bg-[#111214] text-zinc-100">
                  <SelectItem value="crisp">Crisp</SelectItem>
                  <SelectItem value="smooth_spring">Smooth Spring</SelectItem>
                  <SelectItem value="minimal">Minimal</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {onSave && (
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={onSave}
              className="h-8 bg-white text-xs text-black hover:bg-zinc-200"
            >
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              {saving ? "Applying Design Tokens..." : "Apply Design System"}
            </Button>
          )}
        </div>

        {/* Live Theme Preview Card */}
        <div className="lg:col-span-5">
          <div className="mb-1.5 text-[11px] text-zinc-400">Live Preview</div>
          <div
            className="overflow-hidden rounded-lg border p-3.5 transition-colors"
            style={{
              backgroundColor: bg,
              color: fg,
              borderColor:
                mode === "light"
                  ? "rgba(0,0,0,0.12)"
                  : "rgba(255,255,255,0.12)",
              fontFamily: design.font_family ?? "Inter, sans-serif",
            }}
          >
            <div
              className="mb-3 flex items-center justify-between rounded-md px-3 py-2 text-[11px] font-medium"
              style={{ backgroundColor: sec }}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: acc }}
                />
                Generated Header
              </span>
              <span
                className="rounded px-2 py-0.5 text-[10px] font-semibold text-black"
                style={{ backgroundColor: acc }}
              >
                Action
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div
                className="rounded-md p-2.5 text-[11px]"
                style={{ backgroundColor: sec }}
              >
                <div className="opacity-65">Active Users</div>
                <div className="mt-1 text-base font-semibold">1,284</div>
              </div>
              <div
                className="rounded-md p-2.5 text-[11px]"
                style={{ backgroundColor: sec }}
              >
                <div className="opacity-65">Conversion</div>
                <div
                  className="mt-1 text-base font-semibold"
                  style={{ color: acc }}
                >
                  94.2%
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
