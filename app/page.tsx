import type { Metadata } from "next";
import { MindflowApp } from "./MindflowApp";

export const metadata: Metadata = {
  title: "MindFlow AI · 个人精力与工作流主控台",
  description: "不追赶昨天。让任务、精力、休息与个人记忆在今天重新对齐。",
};

export default function Home() {
  return <MindflowApp />;
}
