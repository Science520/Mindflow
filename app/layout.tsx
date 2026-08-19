import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const forwardedHost = requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim();
  const rawHost = forwardedHost || requestHeaders.get("host") || "localhost:3000";
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d+)?$/.test(rawHost) ? rawHost : "localhost:3000";
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProtocol === "http" || forwardedProtocol === "https"
    ? forwardedProtocol
    : safeHost.startsWith("localhost")
      ? "http"
      : "https";
  const origin = new URL(`${protocol}://${safeHost}`);
  const imageUrl = new URL("/og-v2.png", origin).toString();

  return {
    metadataBase: origin,
    title: "MindFlow AI",
    description: "AI 驱动的个人精力与工作流主控台",
    openGraph: {
      title: "MindFlow AI · 轻装上阵，留出呼吸",
      description: "让任务、精力、休息与个人记忆在今天重新对齐。",
      url: origin,
      siteName: "MindFlow AI",
      locale: "zh_CN",
      type: "website",
      images: [{ url: imageUrl, width: 1536, height: 1024, alt: "MindFlow AI 蓝白护眼工作流与记忆主控台" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "MindFlow AI · 轻装上阵，留出呼吸",
      description: "让任务、精力、休息与个人记忆在今天重新对齐。",
      images: [imageUrl],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
