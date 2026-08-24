"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { AppLinkPicker, getAppLinkLabel, normalizeAppLink } from "@/app/components/AppLinkPicker";

type TaskCategory = "work" | "entertainment" | "rest" | "sleep";
type TaskStatus = "pending" | "in_progress" | "hold" | "completed";
type Preference = "like" | "dislike" | "neutral";

type Task = {
  id: string;
  title: string;
  category: TaskCategory;
  status: TaskStatus;
  hold_reason: string | null;
  gpt_feedback: string | null;
  app_link: string | null;
  importance_dots: number;
  importance_score: number;
  estimated_minutes: number;
  scheduled_start_time: string | null;
  scheduled_end_time: string | null;
};

type RestPreference = {
  id: string;
  action_name: string;
  user_preference: Preference;
  effectiveness_score: number;
  usage_count: number;
};

type ScheduleBlock = {
  id: string;
  task_id: string | null;
  title: string;
  block_type: TaskCategory;
  start_time: string;
  end_time: string;
  app_link: string | null;
  status: string;
};

type Diary = {
  id: string;
  date: string;
  user_written_content: string | null;
  raw_audio_path: string | null;
  raw_audio_name: string | null;
  gpt_summary: string | null;
  cognitive_level: string | null;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type Recording = {
  id: string;
  date: string;
  kind: "startup" | "diary" | "chat";
  transcript: string | null;
  file_name: string;
  duration_seconds: number;
  created_at: string;
};

type Suggestion = { label: string; action_text: string };

type BootstrapData = {
  tasks: Task[];
  rest_preferences: RestPreference[];
  schedule: ScheduleBlock[];
  diary: Diary | null;
  settings: Record<string, string>;
  messages: ChatMessage[];
  recordings: Recording[];
  today_theme: string;
  task_harness: { model: string; enabled: boolean };
};

function formatScore(score: number) {
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

function timeMinutes(value: string | null) {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

const categoryCopy: Record<TaskCategory, { label: string; mark: string }> = {
  work: { label: "办公", mark: "W" },
  entertainment: { label: "娱乐", mark: "P" },
  rest: { label: "休息", mark: "R" },
  sleep: { label: "睡眠", mark: "S" },
};

const statusCopy: Record<TaskStatus, string> = {
  pending: "待开始",
  in_progress: "进行中",
  hold: "由 AI 挂起",
  completed: "已完成",
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...init?.headers,
    },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "请求没有完成，请稍后再试");
  return data;
}

function DotScale({
  value,
  onChange,
  compact = false,
  label,
}: {
  value: number;
  onChange?: (value: number) => void;
  compact?: boolean;
  label?: string;
}) {
  return (
    <div className={`dot-scale ${compact ? "is-compact" : ""}`} aria-label={label || `重要度 ${value}/8`}>
      {!compact && <span className="dot-edge">轻</span>}
      <div className="dot-track">
        {Array.from({ length: 8 }, (_, index) => index + 1).map((dot) => (
          <button
            className={dot <= value ? "dot is-filled" : "dot"}
            key={dot}
            type="button"
            aria-label={`设置为 ${dot} 级重要度`}
            aria-pressed={dot === value}
            disabled={!onChange}
            onClick={() => onChange?.(dot)}
          />
        ))}
      </div>
      {!compact && <span className="dot-edge">重</span>}
    </div>
  );
}

function PanelHeading({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  );
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="empty-state">{children}</div>;
}

export function MindflowApp() {
  const [phase, setPhase] = useState<"startup" | "loading" | "main">("startup");
  const [data, setData] = useState<BootstrapData | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [startupNote, setStartupNote] = useState("今天有一点慢，但想把 MindFlow 的第一版走通。");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [importanceTask, setImportanceTask] = useState<Task | null>(null);
  const [benchmarkId, setBenchmarkId] = useState("");
  const [compareContext, setCompareContext] = useState("");
  const [expandedTasks, setExpandedTasks] = useState(false);
  const [diaryDraft, setDiaryDraft] = useState("");
  const [chatDraft, setChatDraft] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [clock, setClock] = useState(() => new Date());
  const [eyeCare, setEyeCare] = useState(false);
  const [recordingMode, setRecordingMode] = useState<"startup" | "diary" | "chat" | null>(null);
  const [recordingsOpen, setRecordingsOpen] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [editingBlock, setEditingBlock] = useState<ScheduleBlock | null>(null);
  const [scoreEditing, setScoreEditing] = useState(false);
  const [linkEditor, setLinkEditor] = useState<{ kind: "task" | "block"; id: string; title: string; value: string } | null>(null);
  const [linkSaving, setLinkSaving] = useState(false);
  const [harnessDraft, setHarnessDraft] = useState("");
  const [harnessBusy, setHarnessBusy] = useState(false);
  const [harnessResult, setHarnessResult] = useState("");
  const [restRatingTask, setRestRatingTask] = useState<Task | null>(null);
  const [newTask, setNewTask] = useState({
    title: "",
    category: "work" as TaskCategory,
    time: "15:10",
    minutes: 30,
    appLink: "",
  });
  const startTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecognitionRef = useRef<{ stop: () => void } | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTranscriptRef = useRef("");
  const recordingBaseTextRef = useRef("");
  const recordingStartedRef = useRef(0);
  const startupUsedVoiceRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [bootstrap, suggestionData] = await Promise.all([
        requestJson<BootstrapData>("/api/v1/bootstrap"),
        requestJson<{ suggestions: Suggestion[] }>("/api/v1/ui/suggestions"),
      ]);
      setData(bootstrap);
      setSuggestions(suggestionData.suggestions);
      setDiaryDraft(bootstrap.diary?.user_written_content || "");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "数据加载失败");
    }
  }, [showToast]);

  useEffect(() => {
    const initialLoad = setTimeout(() => void loadData(), 0);
    const interval = setInterval(() => setClock(new Date()), 30_000);
    return () => {
      clearTimeout(initialLoad);
      clearInterval(interval);
      if (startTimer.current) clearTimeout(startTimer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [loadData]);

  const activeTask = useMemo(
    () => data?.tasks.find((task) => task.status === "in_progress") || data?.tasks.find((task) => task.category === "work" && task.status === "pending") || null,
    [data],
  );

  const upcomingTasks = useMemo(() => {
    const now = clock.getHours() * 60 + clock.getMinutes();
    return data?.tasks.filter((task) => {
      if (!["work", "rest", "sleep"].includes(task.category)) return false;
      const end = timeMinutes(task.scheduled_end_time);
      return end === null || end >= now;
    }) || [];
  }, [clock, data]);

  const visibleTasks = useMemo(
    () => expandedTasks ? upcomingTasks : upcomingTasks.slice(0, 4),
    [expandedTasks, upcomingTasks],
  );

  const reminderTasks = useMemo(
    () => [...(data?.tasks || [])].sort((a, b) => b.importance_score - a.importance_score).slice(0, 5),
    [data],
  );

  const leisureTasks = useMemo(
    () => data?.tasks.filter((task) => task.category === "entertainment" || task.category === "rest") || [],
    [data],
  );

  async function startDay() {
    if (recordingMode === "startup") stopRecording();
    if (!startupUsedVoiceRef.current && startupNote.trim()) {
      try {
        await requestJson("/api/v1/diary/entries", {
          method: "POST",
          body: JSON.stringify({ content: startupNote, source: "startup_text" }),
        });
      } catch (error) {
        showToast(error instanceof Error ? error.message : "现在的状态没有保存");
      }
    }
    setPhase("loading");
    startTimer.current = setTimeout(() => setPhase("main"), 1450);
  }

  async function updateImportance(task: Task, dots: number) {
    setData((current) => current ? {
      ...current,
      tasks: current.tasks.map((item) => item.id === task.id ? { ...item, importance_dots: dots, importance_score: dots } : item),
    } : current);
    try {
      const result = await requestJson<{ task: Task }>(`/api/v1/tasks/${task.id}/importance`, {
        method: "POST",
        body: JSON.stringify({ dots }),
      });
      setData((current) => current ? {
        ...current,
        tasks: current.tasks.map((item) => item.id === task.id ? result.task : item),
      } : current);
      setImportanceTask((current) => current?.id === task.id ? result.task : current);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "重要度没有保存");
      void loadData();
    }
  }

  async function completeTask(task: Task) {
    if (task.category === "rest") {
      setRestRatingTask(task);
      return;
    }
    try {
      await requestJson(`/api/v1/tasks/${task.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ actual_minutes: task.estimated_minutes }),
      });
      showToast("完成已记录。后面的安排不需要追赶。");
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "任务状态没有更新");
    }
  }

  async function holdTask(task: Task) {
    try {
      await requestJson(`/api/v1/tasks/${task.id}/hold`, {
        method: "POST",
        body: JSON.stringify({ reason: "从主控台主动挂起" }),
      });
      showToast("已经替你挂好，条件变化时再回来。");
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "任务没有挂起");
    }
  }

  function launchTask(task: Task) {
    if (!task.app_link) {
      setLinkEditor({ kind: "task", id: task.id, title: task.title, value: "" });
      return;
    }
    launchLink(task.app_link);
  }

  function launchLink(link: string) {
    if (/^https?:/i.test(link)) window.open(link, "_blank", "noopener,noreferrer");
    else window.location.assign(link);
  }

  async function saveLinkEditor() {
    if (!linkEditor) return;
    setLinkSaving(true);
    try {
      const value = normalizeAppLink(linkEditor.value) || null;
      const url = linkEditor.kind === "task"
        ? `/api/v1/tasks/${linkEditor.id}`
        : `/api/v1/schedule/blocks/${linkEditor.id}`;
      await requestJson(url, { method: "PATCH", body: JSON.stringify({ app_link: value }) });
      setLinkEditor(null);
      showToast(value ? "软件 / 网页入口已保存" : "入口已移除");
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "入口没有保存");
    } finally {
      setLinkSaving(false);
    }
  }

  async function addTask(event: FormEvent) {
    event.preventDefault();
    if (!newTask.title.trim()) return;
    const [hours, minutes] = newTask.time.split(":").map(Number);
    const end = new Date();
    end.setHours(hours, minutes + newTask.minutes, 0, 0);
    try {
      await requestJson("/api/v1/tasks", {
        method: "POST",
        body: JSON.stringify({
          title: newTask.title,
          category: newTask.category,
          scheduled_start_time: newTask.time,
          scheduled_end_time: end.toTimeString().slice(0, 5),
          estimated_minutes: newTask.minutes,
          app_link: normalizeAppLink(newTask.appLink) || null,
        }),
      });
      setNewTask({ title: "", category: "work", time: "15:10", minutes: 30, appLink: "" });
      showToast("已加入今天，排程会自动保持松弛度。");
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "安排没有保存");
    }
  }

  async function saveDiary() {
    try {
      const result = await requestJson<{ diary: Diary; created_tasks: Task[] }>("/api/v1/diary", {
        method: "PATCH",
        body: JSON.stringify({ user_written_content: diaryDraft, source: "diary_text" }),
      });
      setData((current) => current ? { ...current, diary: result.diary } : current);
      showToast(result.created_tasks.length ? `日记已保存，并识别出 ${result.created_tasks.length} 个新任务` : "今天的原话和 AI 档案都已保存");
      if (result.created_tasks.length) await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "日记没有保存");
    }
  }

  async function uploadRecording(blob: Blob, mode: "startup" | "diary" | "chat", transcript: string, durationSeconds: number) {
    const form = new FormData();
    form.append("audio", blob, `mindflow-${mode}.${blob.type.includes("mp4") ? "m4a" : "webm"}`);
    form.append("kind", mode);
    form.append("transcript", transcript);
    form.append("duration_seconds", String(durationSeconds));
    setRecordingBusy(true);
    try {
      const result = await requestJson<{ created_tasks: Task[] }>("/api/v1/recordings", { method: "POST", body: form });
      showToast(result.created_tasks.length
        ? `录音已归档，并识别出 ${result.created_tasks.length} 个新任务`
        : transcript ? "录音和转写已存入今天的档案" : "录音已保存；当前浏览器没有返回转写");
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "录音没有保存");
    } finally {
      setRecordingBusy(false);
    }
  }

  function stopRecording() {
    speechRecognitionRef.current?.stop();
    speechRecognitionRef.current = null;
    if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop();
  }

  async function toggleRecording(mode: "startup" | "diary" | "chat") {
    if (recordingMode) {
      stopRecording();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !("MediaRecorder" in window)) {
      showToast("当前浏览器不能直接录音，请检查麦克风权限");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordingChunksRef.current = [];
      recordingTranscriptRef.current = "";
      recordingBaseTextRef.current = mode === "startup" ? startupNote : mode === "diary" ? diaryDraft : chatDraft;
      recordingStartedRef.current = Date.now();
      if (mode === "startup") startupUsedVoiceRef.current = true;
      recorder.ondataavailable = (event) => { if (event.data.size) recordingChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const duration = Math.max(1, Math.round((Date.now() - recordingStartedRef.current) / 1000));
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        stream.getTracks().forEach((track) => track.stop());
        const transcript = recordingTranscriptRef.current.trim();
        setRecordingMode(null);
        void uploadRecording(blob, mode, transcript, duration);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecordingMode(mode);

      const speechWindow = window as typeof window & { webkitSpeechRecognition?: new () => {
        lang: string; interimResults: boolean; continuous: boolean;
        onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void; start: () => void; stop: () => void;
      } };
      const Recognition = speechWindow.webkitSpeechRecognition;
      if (Recognition) {
        const recognition = new Recognition();
        recognition.lang = "zh-CN";
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.onresult = (event) => {
          const transcript = Array.from(event.results).map((result) => result[0].transcript).join("");
          recordingTranscriptRef.current = transcript;
          const value = [recordingBaseTextRef.current.trim(), transcript.trim()].filter(Boolean).join("\n");
          if (mode === "startup") setStartupNote(value);
          else if (mode === "diary") setDiaryDraft(value);
          else setChatDraft(value);
        };
        recognition.onend = () => { speechRecognitionRef.current = null; };
        speechRecognitionRef.current = recognition;
        recognition.start();
      }
    } catch {
      showToast("没有取得麦克风权限，录音未开始");
      setRecordingMode(null);
    }
  }

  function speak(text: string) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.rate = 0.94;
    window.speechSynthesis.speak(utterance);
  }

  async function sendChat(text = chatDraft) {
    const message = text.trim();
    if (!message || chatBusy) return;
    setChatBusy(true);
    setChatDraft("");
    const optimistic: ChatMessage = { id: `local-${Date.now()}`, role: "user", content: message };
    setData((current) => current ? { ...current, messages: [...current.messages, optimistic] } : current);
    try {
      const result = await requestJson<{ response: string; action: string }>("/api/v1/chat", {
        method: "POST",
        body: JSON.stringify({ message, active_task_id: activeTask?.id || null }),
      });
      setData((current) => current ? {
        ...current,
        messages: [...current.messages, { id: `assistant-${Date.now()}`, role: "assistant", content: result.response }],
      } : current);
      if (result.action === "ENTER_EYE_CARE_MODE") setEyeCare(true);
      if (data?.settings.feedback_mode === "active") speak(result.response);
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "对话暂时没有回应");
    } finally {
      setChatBusy(false);
    }
  }

  async function compareImportance(event: FormEvent) {
    event.preventDefault();
    if (!importanceTask || !benchmarkId || importanceTask.id === benchmarkId) return;
    try {
      const result = await requestJson<{ task: Task; comparison_summary: string }>("/api/v1/tasks/importance/compare", {
        method: "POST",
        body: JSON.stringify({
          target_task_id: importanceTask.id,
          benchmark_task_id: benchmarkId,
          user_context_input: compareContext,
        }),
      });
      setImportanceTask(result.task);
      setCompareContext("");
      showToast(result.comparison_summary);
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "比较没有完成");
    }
  }

  async function updatePreference(item: RestPreference, preference: Preference) {
    try {
      const result = await requestJson<{ preference: RestPreference }>(`/api/v1/rest/preferences/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ user_preference: preference }),
      });
      setData((current) => current ? {
        ...current,
        rest_preferences: current.rest_preferences.map((entry) => entry.id === item.id ? result.preference : entry),
      } : current);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "偏好没有保存");
    }
  }

  async function updateSetting(key: string, value: string) {
    setData((current) => current ? { ...current, settings: { ...current.settings, [key]: value } } : current);
    try {
      await requestJson("/api/v1/settings", {
        method: "PATCH",
        body: JSON.stringify({ [key]: value }),
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "设置没有保存");
    }
  }

  async function saveScheduleBlock(event: FormEvent) {
    event.preventDefault();
    if (!editingBlock) return;
    try {
      const result = await requestJson<{ block: ScheduleBlock }>(`/api/v1/schedule/blocks/${editingBlock.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editingBlock.title,
          block_type: editingBlock.block_type,
          start_time: editingBlock.start_time,
          end_time: editingBlock.end_time,
          app_link: normalizeAppLink(editingBlock.app_link || "") || null,
        }),
      });
      setData((current) => current ? {
        ...current,
        schedule: current.schedule.map((block) => block.id === result.block.id ? result.block : block),
      } : current);
      setEditingBlock(null);
      showToast("时间线已更新，关联事务也同步了");
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "时间线没有保存");
    }
  }

  async function runTaskHarness() {
    if (!harnessDraft.trim() || harnessBusy) return;
    setHarnessBusy(true);
    try {
      const result = await requestJson<{ created_tasks: Task[]; task_engine: string; analyzed_count: number }>("/api/v1/harness/task-plan", {
        method: "POST",
        body: JSON.stringify({ text: harnessDraft, source: "任务判断试验台" }),
      });
      setHarnessResult(result.created_tasks.length
        ? `${result.task_engine} 识别并新增 ${result.created_tasks.length} 项：${result.created_tasks.map((task) => task.title).join("、")}`
        : `${result.task_engine} 判断完成，没有发现未添加的新任务。`);
      if (result.created_tasks.length) await loadData();
    } catch (error) {
      setHarnessResult(error instanceof Error ? error.message : "任务判断没有完成");
    } finally {
      setHarnessBusy(false);
    }
  }

  async function rateRest(score: number) {
    if (!restRatingTask) return;
    try {
      await Promise.all([
        requestJson("/api/v1/rest/log_end", {
          method: "POST",
          body: JSON.stringify({ rest_action: restRatingTask.title, recovery_score: score }),
        }),
        requestJson(`/api/v1/tasks/${restRatingTask.id}/complete`, {
          method: "POST",
          body: JSON.stringify({ actual_minutes: restRatingTask.estimated_minutes }),
        }),
      ]);
      setRestRatingTask(null);
      showToast("恢复感已记录，之后会结合工作衔接效果继续学习。");
      await loadData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "反馈没有保存");
    }
  }

  if (phase === "startup") {
    return (
      <main className="startup-page">
        <div className="startup-orbit" aria-hidden="true"><span>01</span><span>今天</span></div>
        <section className="startup-card">
          <div className="brand-lockup"><span className="brand-mark">M</span><span>MINDFLOW / OS</span></div>
          <p className="startup-kicker">GOOD MORNING, AUDREY</p>
          <h1>先说说现在，<br />再开始今天。</h1>
          <p className="startup-copy">不检查昨天，不要求满格。告诉我你的精力和一件想完成的事，其余交给今天重新排列。</p>
          <label className="startup-input-wrap">
            <span>现在的状态</span>
            <textarea value={startupNote} onChange={(event) => setStartupNote(event.target.value)} rows={3} />
          </label>
          <div className="startup-actions">
            <button className="primary-button start-button" type="button" onClick={() => void startDay()}>开启今天 <span>↗</span></button>
            <button className={`voice-disc ${recordingMode === "startup" ? "is-listening" : ""}`} type="button" onClick={() => void toggleRecording("startup")} aria-label="录音描述今天"><span>●</span> {recordingMode === "startup" ? "停止并保存" : "语音"}</button>
          </div>
        </section>
        <p className="startup-footnote">你的原话会保留在个人档案里 · 只服务于你</p>
      </main>
    );
  }

  if (phase === "loading") {
    return (
      <main className="loading-page" role="status" aria-live="polite">
        <div className="loading-pulse" aria-hidden="true"><span /><span /><span /></div>
        <p>今日主题 / TODAY&apos;S THEME</p>
        <h1>{data?.today_theme || "轻装上阵，留出呼吸"}</h1>
        <div className="loading-line"><span /></div>
        <small>正在根据「{startupNote.slice(0, 18)}{startupNote.length > 18 ? "…" : ""}」整理今天</small>
      </main>
    );
  }

  return (
    <main className={`mindflow-shell ${eyeCare ? "eye-care" : ""} ${data?.settings.theme_mode === "night" ? "theme-night" : "theme-light"}`}>
      <header className="app-header">
        <div className="brand-lockup light"><span className="brand-mark">M</span><span>MINDFLOW / OS</span></div>
        <div className="header-center">
          <span className="live-dot" />
          <span>今天不追赶过去</span>
        </div>
        <button className="theme-toggle" type="button" onClick={() => void updateSetting("theme_mode", data?.settings.theme_mode === "night" ? "light" : "night")}>
          {data?.settings.theme_mode === "night" ? "☀ 日间" : "☾ 夜间"}
        </button>
        <div className="header-clock">
          <strong>{clock.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}</strong>
          <span>{clock.toLocaleDateString("zh-CN", { month: "short", day: "numeric", weekday: "short" })}</span>
        </div>
      </header>

      {eyeCare && (
        <div className="eye-care-banner">
          <span>护眼模式 · 先听，不必继续看屏幕</span>
          <button type="button" onClick={() => setEyeCare(false)}>结束休息</button>
        </div>
      )}

      <div className="dashboard-grid">
        <div className="left-stack">
          <section className="dashboard-panel schedule-panel">
            <PanelHeading
              eyebrow="01 / TODAY"
              title="接下来的安排"
              action={<span className="panel-meta">向后推算 · 自动留白</span>}
            />
            <div className="task-list">
              {visibleTasks.map((task, index) => (
                <article className={`timeline-task is-${task.category}`} key={task.id}>
                  <div className="task-time">
                    <strong>{task.scheduled_start_time || "待排"}</strong>
                    <span>{task.scheduled_end_time || `${task.estimated_minutes}m`}</span>
                  </div>
                  <div className="timeline-rule"><span>{String(index + 1).padStart(2, "0")}</span></div>
                  <div className="task-main">
                    <div className="task-topline">
                      <span className={`category-tag is-${task.category}`}>{categoryCopy[task.category].label}</span>
                      <span className={`status-label is-${task.status}`}>{statusCopy[task.status]}</span>
                    </div>
                    <h3>{task.title}</h3>
                    <DotScale compact value={task.importance_dots} onChange={(dots) => void updateImportance(task, dots)} label={`${task.title}的重要度`} />
                  </div>
                  <div className="task-actions">
                    <span className="link-launcher" data-tooltip={getAppLinkLabel(task.app_link)}>
                      <button type="button" className="round-action" onClick={() => launchTask(task)} aria-label={getAppLinkLabel(task.app_link)}>↗</button>
                    </span>
                    <button type="button" className="text-action" onClick={() => void completeTask(task)}>完成</button>
                  </div>
                </article>
              ))}
            </div>
            {upcomingTasks.length > 4 && (
              <button className="expand-button" type="button" onClick={() => setExpandedTasks((value) => !value)}>
                {expandedTasks ? "收起安排" : `展开其余 ${upcomingTasks.length - 4} 项`} <span>{expandedTasks ? "↑" : "↓"}</span>
              </button>
            )}
          </section>

          <section className="dashboard-panel reminder-panel">
            <PanelHeading
              eyebrow="02 / HOLDING"
              title="事务提醒"
              action={<button className="panel-link" type="button" onClick={() => { setImportanceTask(reminderTasks[0] || null); setBenchmarkId(reminderTasks[1]?.id || ""); }}>调整重要度 ↗</button>}
            />
            <div className="reminder-table" role="table" aria-label="按重要度排列的事务">
              <div className="reminder-row header-row" role="row">
                <span>事务</span><span>待办状态</span><span>重要度</span>
              </div>
              {reminderTasks.map((task) => (
                <div className="reminder-row" role="row" key={task.id}>
                  <div className="reminder-title">
                    <span className={`mini-mark is-${task.category}`}>{categoryCopy[task.category].mark}</span>
                    <div><strong>{task.title}</strong><small>{task.hold_reason || task.gpt_feedback || "条件齐全"}</small></div>
                  </div>
                  <button className={`status-button is-${task.status}`} type="button" onClick={() => task.status === "hold" ? showToast(task.gpt_feedback || "已经挂起") : void holdTask(task)}>{statusCopy[task.status]}</button>
                  <button className="score-button" type="button" onClick={() => { setImportanceTask(task); setBenchmarkId(reminderTasks.find((item) => item.id !== task.id)?.id || ""); }}>
                    <strong>{formatScore(task.importance_score)}</strong><span>重要度</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="right-stack">
          <button className="calendar-trigger" type="button" onClick={() => setDrawerOpen(true)}>
            <span className="calendar-icon">19</span>
            <span><small>日历与时间规划</small><strong>查看并调整今天</strong></span>
            <span className="trigger-arrow">↗</span>
          </button>

          <section className="dashboard-panel leisure-panel">
            <PanelHeading
              eyebrow="03 / RECOVER"
              title="娱乐与放松"
              action={<span className="energy-chip"><i /> 精力中等</span>}
            />
            <div className="leisure-grid">
              {leisureTasks.slice(0, 4).map((task, index) => (
                <article className={`leisure-card accent-${index % 3}`} key={task.id}>
                  <div className="leisure-number">0{index + 1}</div>
                  <div>
                    <span>{task.category === "rest" ? "引导式休息" : "无负担娱乐"}</span>
                    <h3>{task.title}</h3>
                    <p>{task.gpt_feedback || "今天的计划已经为它留出了位置。"}</p>
                  </div>
                  <div className="leisure-bottom">
                    <span>{task.scheduled_start_time || "随时"} · {task.estimated_minutes} min</span>
                  <span className="link-launcher" data-tooltip={getAppLinkLabel(task.app_link)}><button type="button" onClick={() => launchTask(task)}>开始 ↗</button></span>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="dashboard-panel diary-panel">
            <PanelHeading
              eyebrow="04 / MEMORY"
              title="今天的记忆"
              action={<span className="archive-status"><i /> 自动归档中</span>}
            />
            <div className="diary-columns">
              <div className="diary-write">
                <div className="diary-label"><span>你的原话</span><small>{diaryDraft.length} 字</small></div>
                <textarea value={diaryDraft} onChange={(event) => setDiaryDraft(event.target.value)} placeholder="写下现在真实的感受，不需要整理成道理。" />
                <div className="diary-actions">
                  <button className={`upload-button ${recordingMode === "diary" ? "is-recording" : ""}`} disabled={recordingBusy} type="button" onClick={() => void toggleRecording("diary")}>{recordingMode === "diary" ? "■ 停止并保存" : "● 录音叙述"}</button>
                  <button className="upload-button" type="button" onClick={() => setRecordingsOpen(true)}>♫ 原音 {data?.recordings.length || 0}</button>
                  <button type="button" onClick={() => void saveDiary()}>保存此刻</button>
                </div>
              </div>
              <article className="ai-archive">
                <div className="archive-top"><span>AI · 今日档案</span><small>{data?.diary?.cognitive_level || "等待记录"}</small></div>
                <blockquote>“{data?.diary?.gpt_summary || "写下一点今天的感受，我会替你整理成可以回看的线索。"}”</blockquote>
                <div className="archive-footer">
                  <span>{data?.recordings.length ? `${data.recordings.length} 条原音已归档` : "原音尚未添加"}</span>
                  <Link href="/archive">查看全部档案 ↗</Link>
                </div>
              </article>
            </div>
          </section>

          <section className="chat-console">
            <div className="chat-status"><span className="assistant-avatar">M</span><span><small>MINDFLOW 正在听 · {data?.task_harness.enabled ? data.task_harness.model : "本地任务判断"}</small><strong>{activeTask ? `当前：${activeTask.title}` : "今天没有必须赶上的事"}</strong></span></div>
            <div className="suggestion-row">
              {suggestions.slice(0, 3).map((suggestion) => (
                <button type="button" key={suggestion.label} onClick={() => setChatDraft(suggestion.action_text)}>{suggestion.label}</button>
              ))}
            </div>
            <div className="chat-input-row">
              <button className={`mic-button ${recordingMode === "chat" ? "is-listening" : ""}`} type="button" onClick={() => void toggleRecording("chat")} aria-label={recordingMode === "chat" ? "停止并保存语音" : "录音并转写"}>{recordingMode === "chat" ? "■" : "●"}</button>
              <input
                value={chatDraft}
                onChange={(event) => setChatDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") void sendChat(); }}
                placeholder="告诉我：暂停、换任务、重新安排，或者只是现在有点累……"
              />
              <button className="send-button" type="button" disabled={!chatDraft.trim() || chatBusy || recordingMode === "chat"} onClick={() => void sendChat()}>{chatBusy ? "…" : recordingMode === "chat" ? "录音中" : "发送 ↗"}</button>
            </div>
            {data?.messages.length ? <p className="last-reply">{data.messages[data.messages.length - 1].content}</p> : null}
          </section>
        </div>
      </div>

      {drawerOpen && (
        <div className="drawer-layer" role="dialog" aria-modal="true" aria-label="日历与时间规划">
          <button className="drawer-scrim" type="button" aria-label="关闭设置" onClick={() => setDrawerOpen(false)} />
          <aside className="calendar-drawer">
            <div className="drawer-header">
              <div><span className="eyebrow">PLAN / 08.19</span><h2>让今天保持可调整</h2></div>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="关闭">×</button>
            </div>
            <div className="drawer-scroll">
              <section className="drawer-section">
                <div className="drawer-section-title"><span>01</span><div><h3>今日时间线</h3><p>所有安排都会向后推算，不制造逾期。</p></div></div>
                <div className="drawer-schedule">
                  {data?.schedule.map((block) => (
                    editingBlock?.id === block.id ? (
                      <form className="drawer-block-edit" key={block.id} onSubmit={(event) => void saveScheduleBlock(event)}>
                        <input type="time" aria-label="开始时间" value={editingBlock.start_time} onChange={(event) => setEditingBlock({ ...editingBlock, start_time: event.target.value })} />
                        <input aria-label="安排名称" value={editingBlock.title} onChange={(event) => setEditingBlock({ ...editingBlock, title: event.target.value })} />
                        <select aria-label="安排类型" value={editingBlock.block_type} onChange={(event) => setEditingBlock({ ...editingBlock, block_type: event.target.value as TaskCategory })}><option value="work">办公</option><option value="entertainment">娱乐</option><option value="rest">休息</option><option value="sleep">睡眠</option></select>
                        <input type="time" aria-label="结束时间" value={editingBlock.end_time} onChange={(event) => setEditingBlock({ ...editingBlock, end_time: event.target.value })} />
                        <div className="block-link-editor"><AppLinkPicker compact value={editingBlock.app_link || ""} onChange={(value) => setEditingBlock({ ...editingBlock, app_link: value })} /></div>
                        <div className="block-edit-actions"><button type="submit">保存</button><button type="button" onClick={() => setEditingBlock(null)}>取消</button></div>
                      </form>
                    ) : (
                      <div className="drawer-block-row" key={block.id}>
                        <button type="button" title="双击修改" onDoubleClick={() => setEditingBlock({ ...block })} className={`drawer-block is-${block.block_type}`}>
                          <span>{block.start_time}</span><i /><strong>{block.title}</strong><small>{block.end_time}</small>
                        </button>
                        <button className={block.app_link ? "block-link-button has-link" : "block-link-button"} type="button" title={getAppLinkLabel(block.app_link)} onClick={() => setLinkEditor({ kind: "block", id: block.id, title: block.title, value: block.app_link || "" })}>↗</button>
                      </div>
                    )
                  ))}
                </div>
                <p className="edit-hint">双击任意时间块，可直接修改名称、类型和起止时间。</p>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title"><span>02</span><div><h3>添加工作 / 娱乐</h3><p>只添加确定要占用时间的事情。</p></div></div>
                <form className="task-form" onSubmit={(event) => void addTask(event)}>
                  <label className="wide-field"><span>事情</span><input value={newTask.title} onChange={(event) => setNewTask((value) => ({ ...value, title: event.target.value }))} placeholder="例如：整理访谈问题" /></label>
                  <label><span>类型</span><select value={newTask.category} onChange={(event) => setNewTask((value) => ({ ...value, category: event.target.value as TaskCategory }))}><option value="work">办公</option><option value="entertainment">娱乐</option><option value="rest">休息</option><option value="sleep">睡眠</option></select></label>
                  <label><span>开始</span><input type="time" value={newTask.time} onChange={(event) => setNewTask((value) => ({ ...value, time: event.target.value }))} /></label>
                  <label><span>分钟</span><input type="number" min="5" max="480" value={newTask.minutes} onChange={(event) => setNewTask((value) => ({ ...value, minutes: Number(event.target.value) }))} /></label>
                  <div className="wide-field app-picker field-group"><span>网页 / 软件链接</span><AppLinkPicker value={newTask.appLink} onChange={(value) => setNewTask((current) => ({ ...current, appLink: value }))} /></div>
                  <button className="add-task-button" type="submit">加入今天 ↗</button>
                </form>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title"><span>03</span><div><h3>休息偏好</h3><p>偏好和后续工作衔接会共同调整推荐权重。</p></div></div>
                <div className="preference-list">
                  {data?.rest_preferences.map((item) => (
                    <div className="preference-row" key={item.id}>
                      <div><strong>{item.action_name}</strong><span>恢复效果 {item.effectiveness_score.toFixed(1)} / 5</span></div>
                      <div className="preference-buttons">
                        <button className={item.user_preference === "like" ? "active" : ""} type="button" onClick={() => void updatePreference(item, item.user_preference === "like" ? "neutral" : "like")}>喜欢</button>
                        <button className={item.user_preference === "dislike" ? "active dislike" : ""} type="button" onClick={() => void updatePreference(item, item.user_preference === "dislike" ? "neutral" : "dislike")}>不喜欢</button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title"><span>04</span><div><h3>反馈与 Break 调整</h3><p>控制挂起反馈方式，以及休息后的默认方向。</p></div></div>
                <div className="setting-card">
                  <div><strong>挂起反馈</strong><span>默认保持安静，需要时才播报。</span></div>
                  <div className="segmented-control">
                    <button type="button" className={data?.settings.feedback_mode !== "active" ? "active" : ""} onClick={() => void updateSetting("feedback_mode", "static")}>静默</button>
                    <button type="button" className={data?.settings.feedback_mode === "active" ? "active" : ""} onClick={() => void updateSetting("feedback_mode", "active")}>语音</button>
                  </div>
                </div>
                <div className="setting-card vertical">
                  <div><strong>休息结束后，更想……</strong><span>这只是默认倾向，每次仍会询问恢复感。</span></div>
                  <div className="bias-options">
                    {[["work", "继续做事"], ["balanced", "看状态决定"], ["rest", "继续休息"], ["entertainment", "转为娱乐"]].map(([value, label]) => (
                      <button type="button" key={value} className={data?.settings.break_bias === value ? "active" : ""} onClick={() => void updateSetting("break_bias", value)}>{label}</button>
                    ))}
                  </div>
                </div>
              </section>
              <section className="drawer-section">
                <div className="drawer-section-title"><span>05</span><div><h3>任务判断试验台</h3><p>输入一段自然语言，检查是否会识别新任务并按当前时钟排进空档。</p></div></div>
                <div className="harness-card">
                  <div className="harness-meta"><span>{data?.task_harness.enabled ? `GPT · ${data.task_harness.model}` : "本地规则回退"}</span><small>{clock.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })} 起排</small></div>
                  <textarea rows={4} value={harnessDraft} onChange={(event) => setHarnessDraft(event.target.value)} placeholder="例如：我今天必须回复导师邮件，然后想散步 15 分钟。" />
                  <button type="button" disabled={!harnessDraft.trim() || harnessBusy} onClick={() => void runTaskHarness()}>{harnessBusy ? "判断中…" : "判断并加入今天 ↗"}</button>
                  {harnessResult && <p>{harnessResult}</p>}
                </div>
              </section>
            </div>
          </aside>
        </div>
      )}

      {importanceTask && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="调整事情重要度">
          <button className="modal-scrim" type="button" aria-label="关闭" onClick={() => setImportanceTask(null)} />
          <section className="importance-modal">
            <div className="modal-header"><div><span className="eyebrow">PAIRWISE / IMPORTANCE</span><h2>这件事有多重要？</h2></div><button type="button" onClick={() => setImportanceTask(null)}>×</button></div>
            <div className="importance-current">
              <span className={`category-tag is-${importanceTask.category}`}>{categoryCopy[importanceTask.category].label}</span>
              <h3>{importanceTask.title}</h3>
              <p>直接点击八个点中的任意一个，或者用下面的相对比较让系统判断。</p>
              <DotScale value={importanceTask.importance_dots} onChange={(dots) => void updateImportance(importanceTask, dots)} />
              <div className="importance-score" title="双击数字可输入整数">
                {scoreEditing ? (
                  <input aria-label="输入整数重要度" type="number" min="1" max="8" step="1" defaultValue={Math.round(importanceTask.importance_score)} onBlur={(event) => { const value = Math.max(1, Math.min(8, Math.round(Number(event.target.value) || 1))); setScoreEditing(false); void updateImportance(importanceTask, value); }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
                ) : <strong onDoubleClick={() => setScoreEditing(true)}>{formatScore(importanceTask.importance_score)}</strong>}
                <span>{Number.isInteger(importanceTask.importance_score) ? "整数重要度" : "重复事务的小数排序位"}</span>
              </div>
            </div>
            <form className="compare-form" onSubmit={(event) => void compareImportance(event)}>
              <div className="compare-intro"><span>AI 相对比较</span><p>先选最接近平均重要度的一件事做基准，再补一句上下文。</p></div>
              <label><span>和这件事比较</span><select value={benchmarkId} onChange={(event) => setBenchmarkId(event.target.value)}><option value="">选择基准事务</option>{data?.tasks.filter((task) => task.id !== importanceTask.id).map((task) => <option value={task.id} key={task.id}>{task.title} · {formatScore(task.importance_score)}</option>)}</select></label>
              <label><span>为什么更重要 / 没那么急</span><textarea rows={3} value={compareContext} onChange={(event) => setCompareContext(event.target.value)} placeholder={`例如：“${importanceTask.title}”更紧急，因为明天要交。`} /></label>
              <button className="primary-button" disabled={!benchmarkId || !compareContext.trim()} type="submit">重新判断并排序 ↗</button>
            </form>
          </section>
        </div>
      )}

      {restRatingTask && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="休息恢复反馈">
          <button className="modal-scrim" type="button" aria-label="关闭" onClick={() => setRestRatingTask(null)} />
          <section className="rating-modal">
            <span className="eyebrow">BREAK / FEEDBACK</span>
            <h2>休息结束，恢复了多少？</h2>
            <p>“{restRatingTask.title}”之后，现在的身体和注意力更接近哪一格？</p>
            <div className="rating-dots">
              {[1, 2, 3, 4, 5].map((score) => <button type="button" key={score} onClick={() => void rateRest(score)}><i /><span>{score}</span></button>)}
            </div>
            <small>1 = 几乎没有 · 5 = 很想继续做事</small>
          </section>
        </div>
      )}

      {recordingsOpen && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="今天的原音">
          <button className="modal-scrim" type="button" aria-label="关闭" onClick={() => setRecordingsOpen(false)} />
          <section className="recordings-modal">
            <div className="modal-header"><div><span className="eyebrow">RAW VOICE / TODAY</span><h2>今天的原音</h2></div><button type="button" onClick={() => setRecordingsOpen(false)}>×</button></div>
            <p>这里展示在 MindFlow 内直接录下的声音。点击播放，不再跳到文件选择器。</p>
            <div className="recording-list">
              {data?.recordings.length ? data.recordings.map((recording) => (
                <article key={recording.id} className="recording-item">
                  <div><span>{recording.kind === "startup" ? "晨间状态" : recording.kind === "diary" ? "日记叙述" : "语音对话"}</span><time>{new Date(recording.created_at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })} · {recording.duration_seconds}s</time></div>
                  {recording.transcript && <p>{recording.transcript}</p>}
                  <audio controls preload="none" src={`/api/v1/recordings/${recording.id}/audio`}><track kind="captions" srcLang="zh" label="语音转写" src="data:text/vtt,WEBVTT" />当前浏览器不支持音频播放。</audio>
                </article>
              )) : <EmptyState>今天还没有录音。点击“录音叙述”开始第一条。</EmptyState>}
            </div>
          </section>
        </div>
      )}

      {linkEditor && (
        <div className="modal-layer" role="dialog" aria-modal="true" aria-label="添加软件或网页入口">
          <button className="modal-scrim" type="button" aria-label="关闭" onClick={() => setLinkEditor(null)} />
          <section className="link-editor-modal">
            <div className="modal-header"><div><span className="eyebrow">LINK / LAUNCH</span><h2>连接软件或网页</h2></div><button type="button" onClick={() => setLinkEditor(null)}>×</button></div>
            <div className="link-editor-body">
              <p>“{linkEditor.title}”还没有入口。可以扫描 Mac 应用程序文件夹、选择常见应用，或直接粘贴网页、应用协议和 .app 地址。</p>
              <AppLinkPicker value={linkEditor.value} onChange={(value) => setLinkEditor((current) => current ? { ...current, value } : current)} />
              {linkEditor.value && <div className="link-preview"><span>将保存</span><strong>{getAppLinkLabel(normalizeAppLink(linkEditor.value))}</strong></div>}
              <div className="link-editor-actions"><button type="button" onClick={() => setLinkEditor(null)}>取消</button><button className="primary-button" type="button" disabled={linkSaving} onClick={() => void saveLinkEditor()}>{linkSaving ? "保存中…" : "保存入口 ↗"}</button></div>
            </div>
          </section>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
