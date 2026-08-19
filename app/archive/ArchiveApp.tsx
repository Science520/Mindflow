"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Diary = {
  id: string;
  date: string;
  user_written_content: string | null;
  gpt_summary: string | null;
  cognitive_level: string | null;
  updated_at: string;
};

type Entry = {
  id: string;
  diary_id: string;
  date: string;
  entry_type: "user_input" | "ai_summary" | "final_archive";
  content: string;
  source: string;
  editable: number;
  created_at: string;
};

type Recording = {
  id: string;
  diary_id: string;
  date: string;
  kind: "startup" | "diary" | "chat";
  transcript: string | null;
  duration_seconds: number;
  created_at: string;
};

type ArchiveData = {
  diaries: Diary[];
  entries: Entry[];
  recordings: Recording[];
  settings: Record<string, string>;
  finalization: { due: boolean; planned_at: string | null };
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "请求没有完成");
  return data;
}

const sourceLabel: Record<string, string> = {
  startup_text: "晨间状态",
  startup_voice: "晨间语音",
  diary_text: "文字日记",
  diary_voice: "语音日记",
  system: "AI 阶段总结",
  user_edit: "你修改的 AI 档案",
  sleep_window: "睡前最终版",
  seed: "初始记录",
};

export function ArchiveApp() {
  const [data, setData] = useState<ArchiveData | null>(null);
  const [selectedDate, setSelectedDate] = useState("");
  const [summaryDraft, setSummaryDraft] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const archive = await requestJson<ArchiveData>("/api/v1/archive");
      setData(archive);
      setSelectedDate((current) => current || archive.diaries[0]?.date || "");
      setSummaryDraft((current) => current || archive.diaries[0]?.gpt_summary || "");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "档案没有载入");
    }
  }, []);

  useEffect(() => {
    const initialLoad = setTimeout(() => void load(), 0);
    return () => clearTimeout(initialLoad);
  }, [load]);
  const selectedDiary = useMemo(() => data?.diaries.find((diary) => diary.date === selectedDate) || null, [data, selectedDate]);
  const entries = useMemo(() => data?.entries.filter((entry) => entry.date === selectedDate) || [], [data, selectedDate]);
  const recordings = useMemo(() => data?.recordings.filter((recording) => recording.date === selectedDate) || [], [data, selectedDate]);

  async function saveSummary() {
    if (!selectedDiary || !summaryDraft.trim()) return;
    setSaving(true);
    try {
      await requestJson(`/api/v1/archive/${selectedDiary.id}`, {
        method: "PATCH",
        body: JSON.stringify({ gpt_summary: summaryDraft }),
      });
      setStatus("归档已保存，这次修改也加入了时间线。 ");
      await load();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "归档没有保存");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className={`archive-shell ${data?.settings.theme_mode === "night" ? "theme-night" : "theme-light"}`}>
      <header className="archive-header">
        <Link href="/">← 返回今天</Link>
        <div><span>MINDFLOW / MEMORY</span><h1>你的全部档案</h1></div>
        <p>{data?.finalization.planned_at ? `今天预计在 ${data.finalization.planned_at} 生成睡前最终版` : "档案会随每次记录继续生长"}</p>
      </header>
      <div className="archive-layout">
        <nav className="archive-days" aria-label="档案日期">
          <span>按日期</span>
          {data?.diaries.map((diary) => (
            <button className={diary.date === selectedDate ? "active" : ""} type="button" key={diary.id} onClick={() => { setSelectedDate(diary.date); setSummaryDraft(diary.gpt_summary || ""); }}>
              <strong>{new Date(`${diary.date}T00:00:00`).toLocaleDateString("zh-CN", { month: "long", day: "numeric" })}</strong>
              <small>{diary.cognitive_level || "已归档"}</small>
            </button>
          ))}
        </nav>
        <section className="archive-content">
          {selectedDiary ? (
            <>
              <div className="archive-date-heading"><div><span>{selectedDiary.date}</span><h2>这一天留下的线索</h2></div><small>{entries.length} 条记录 · {recordings.length} 条原音</small></div>
              <article className="archive-editor-card">
                <div><span>AI 档案 · 可编辑最终内容</span><small>保存后会保留本次修改时间</small></div>
                <textarea value={summaryDraft} onChange={(event) => setSummaryDraft(event.target.value)} rows={7} placeholder="整理这一天最终想留下的内容……" />
                <button type="button" disabled={saving || !summaryDraft.trim()} onClick={() => void saveSummary()}>{saving ? "保存中…" : "保存归档 ↗"}</button>
              </article>
              <div className="archive-section-heading"><span>时间线</span><h3>输入、总结与修改</h3></div>
              <div className="archive-timeline">
                {entries.map((entry) => (
                  <article key={entry.id} className={`archive-entry is-${entry.entry_type}`}>
                    <div><time>{new Date(entry.created_at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</time><span>{sourceLabel[entry.source] || entry.source}</span></div>
                    <p>{entry.content}</p>
                  </article>
                ))}
                {!entries.length && <p className="archive-empty">这一天还没有详细时间线。</p>}
              </div>
              <div className="archive-section-heading"><span>原音</span><h3>当时的声音</h3></div>
              <div className="archive-recordings">
                {recordings.map((recording) => (
                  <article key={recording.id}>
                    <div><strong>{recording.kind === "startup" ? "晨间状态" : recording.kind === "diary" ? "日记叙述" : "语音对话"}</strong><small>{new Date(recording.created_at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })} · {recording.duration_seconds}s</small></div>
                    {recording.transcript && <p>{recording.transcript}</p>}
                    <audio controls preload="none" src={`/api/v1/recordings/${recording.id}/audio`}><track kind="captions" srcLang="zh" label="语音转写" src="data:text/vtt,WEBVTT" /></audio>
                  </article>
                ))}
                {!recordings.length && <p className="archive-empty">这一天没有录音。</p>}
              </div>
            </>
          ) : <p className="archive-empty">还没有可查看的档案。</p>}
        </section>
      </div>
      {status && <div className="toast" role="status">{status}</div>}
    </main>
  );
}
