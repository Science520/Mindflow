"use client";

import { useId, useMemo, useState } from "react";

export type AppLinkOption = { label: string; value: string; native?: boolean };

export const appCatalog: AppLinkOption[] = [
  { label: "Notion", value: "notion://www.notion.so", native: true },
  { label: "Obsidian", value: "obsidian://open", native: true },
  { label: "Visual Studio Code", value: "vscode://", native: true },
  { label: "Microsoft Word", value: "ms-word://", native: true },
  { label: "Microsoft Excel", value: "ms-excel://", native: true },
  { label: "PowerPoint", value: "ms-powerpoint://", native: true },
  { label: "Slack", value: "slack://open", native: true },
  { label: "Zoom", value: "zoommtg://", native: true },
  { label: "Spotify", value: "spotify:", native: true },
  { label: "Steam", value: "steam://open/main", native: true },
  { label: "Apple 备忘录", value: "x-apple-notes://", native: true },
  { label: "系统日历", value: "webcal://", native: true },
  { label: "Figma 网页", value: "https://www.figma.com" },
  { label: "飞书网页", value: "https://www.feishu.cn" },
];

const nativeAliases: Array<[RegExp, string]> = [
  [/notion/i, "notion://www.notion.so"],
  [/obsidian/i, "obsidian://open"],
  [/visual studio code|^code$/i, "vscode://"],
  [/microsoft word|^word$/i, "ms-word://"],
  [/microsoft excel|^excel$/i, "ms-excel://"],
  [/powerpoint/i, "ms-powerpoint://"],
  [/slack/i, "slack://open"],
  [/zoom/i, "zoommtg://"],
  [/spotify/i, "spotify:"],
  [/steam/i, "steam://open/main"],
  [/notes|备忘录/i, "x-apple-notes://"],
  [/calendar|日历/i, "webcal://"],
];

export function normalizeAppLink(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const appPath = trimmed.match(/(?:^|\/)([^/]+)\.app\/?$/i);
  if (appPath) {
    const appName = appPath[1];
    const known = nativeAliases.find(([pattern]) => pattern.test(appName));
    return known?.[1] || `mindflow://open?app=${encodeURIComponent(appName)}`;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  if (/^[\w.-]+\.[a-z]{2,}(?:\/|$)/i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

export function getAppLinkLabel(link: string | null) {
  if (!link) return "添加软件或网页";
  const catalogMatch = appCatalog.find((app) => link.startsWith(app.value));
  if (catalogMatch) return `打开 ${catalogMatch.label}`;
  if (link.startsWith("mindflow://open?app=")) {
    return `打开 ${decodeURIComponent(link.split("=")[1] || "Mac 应用")}`;
  }
  try {
    const url = new URL(link);
    return `打开 ${url.hostname.replace(/^www\./, "")}`;
  } catch {
    return `打开 ${link.split(":")[0]} 应用`;
  }
}

type DirectoryEntry = { name: string; kind: "file" | "directory" };
type DirectoryHandle = { values: () => AsyncIterable<DirectoryEntry> };

export function AppLinkPicker({
  value,
  onChange,
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const [scannedApps, setScannedApps] = useState<AppLinkOption[]>([]);
  const [scanStatus, setScanStatus] = useState("");
  const options = useMemo(() => [...appCatalog, ...scannedApps], [scannedApps]);

  async function scanApplications() {
    const pickerWindow = window as typeof window & {
      showDirectoryPicker?: (options?: { mode?: "read" }) => Promise<DirectoryHandle>;
    };
    if (!pickerWindow.showDirectoryPicker) {
      setScanStatus("当前浏览器不支持应用目录读取，可粘贴网页、应用协议或 .app 地址。");
      return;
    }
    try {
      setScanStatus("请选择 Mac 的“应用程序 / Applications”文件夹…");
      const directory = await pickerWindow.showDirectoryPicker({ mode: "read" });
      const found: AppLinkOption[] = [];
      for await (const entry of directory.values()) {
        if (entry.kind !== "directory" || !entry.name.endsWith(".app")) continue;
        const name = entry.name.replace(/\.app$/i, "");
        const known = nativeAliases.find(([pattern]) => pattern.test(name));
        found.push({
          label: name,
          value: known?.[1] || `mindflow://open?app=${encodeURIComponent(name)}`,
          native: true,
        });
      }
      found.sort((a, b) => a.label.localeCompare(b.label));
      setScannedApps(found);
      setScanStatus(found.length ? `已读取 ${found.length} 个应用；选择后会保存启动入口。` : "没有在所选文件夹中发现 .app。 ");
    } catch (error) {
      setScanStatus(error instanceof DOMException && error.name === "AbortError" ? "已取消目录选择。" : "没有获得目录读取权限。 ");
    }
  }

  return (
    <div className={`app-link-picker ${compact ? "is-compact" : ""}`}>
      <div className="app-link-input-row">
        <input
          list={`app-links-${id}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event) => onChange(normalizeAppLink(event.target.value))}
          placeholder="粘贴网页、应用协议或 /Applications/软件.app"
          aria-label="网页或软件入口"
        />
        <button type="button" onClick={() => void scanApplications()}>扫描 Mac 应用</button>
      </div>
      <datalist id={`app-links-${id}`}>{options.map((app) => <option value={app.value} key={`${app.label}-${app.value}`}>{app.label}</option>)}</datalist>
      {scannedApps.length > 0 && (
        <div className="scanned-apps">{scannedApps.slice(0, 18).map((app) => <button type="button" key={app.value} onClick={() => onChange(app.value)}>{app.label}</button>)}</div>
      )}
      <small>{scanStatus || "网页可直接打开；已注册协议的软件可直接唤起。未知 .app 会保存为 MindFlow Mac 桥接入口。"}</small>
    </div>
  );
}
