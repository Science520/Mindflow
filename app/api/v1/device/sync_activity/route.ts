import { createId, ensureDatabase, json, readJson } from "@/lib/db";

type DevicePayload = {
  device_id?: string;
  platform?: string;
  foreground_app_package?: string;
  package_name?: string;
  app_name?: string;
  category?: string;
  is_entertainment?: boolean;
  timestamp?: number;
};

export async function POST(request: Request) {
  const payload = await readJson<DevicePayload>(request);
  if (!payload.app_name) return json({ error: "缺少应用名称" }, { status: 400 });
  const database = await ensureDatabase();
  const activeWork = await database
    .prepare("SELECT id FROM schedule_blocks WHERE block_type = 'work' AND status = 'active' LIMIT 1")
    .first();
  const isEntertainment = payload.category === "entertainment" || Boolean(payload.is_entertainment);
  const isStray = Boolean(activeWork && isEntertainment);
  const timestamp = payload.timestamp
    ? new Date(payload.timestamp * 1000).toISOString()
    : new Date().toISOString();
  await database
    .prepare(`INSERT INTO device_activity_logs (
      id, device_id, device_type, platform, app_name, package_name, category, is_stray, timestamp
    ) VALUES (?, ?, 'mobile', ?, ?, ?, ?, ?, ?)`) 
    .bind(
      createId("activity"),
      payload.device_id ?? "unknown-device",
      payload.platform ?? "android",
      payload.app_name,
      payload.foreground_app_package ?? payload.package_name ?? null,
      payload.category ?? (isEntertainment ? "entertainment" : "work"),
      isStray ? 1 : 0,
      timestamp,
    )
    .run();
  return json({
    is_distracting: isStray,
    action_required: isStray ? "TRIGGER_GPT_VOICE_WARNING" : "NONE",
    message: isStray ? `检测到手机正在打开${payload.app_name}` : "状态正常",
  });
}
