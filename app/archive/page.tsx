import type { Metadata } from "next";
import { ArchiveApp } from "./ArchiveApp";

export const metadata: Metadata = {
  title: "全部档案 · MindFlow AI",
  description: "按日期回看你的原话、录音、AI 总结与最终归档。",
};

export default function ArchivePage() {
  return <ArchiveApp />;
}
