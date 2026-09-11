export type HarnessCategory = "work" | "entertainment" | "rest" | "sleep";

export type TaskCandidate = {
  title: string;
  category: HarnessCategory;
  estimatedMinutes: number;
  importanceDots: number;
  appLink: string | null;
  isTrivial?: boolean;
  isFixedTime?: boolean;
  fixedDate?: string | null;
  fixedStartTime?: string | null;
};

export type ExistingBlock = {
  start_time: string;
  end_time: string;
  event_date?: string | null;
};

export type PlannedTask = TaskCandidate & {
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  eventDate: string;
  isImportant: boolean;
  batchGroupId: string | null;
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function clockToMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function minutesToClock(value: number) {
  const safe = clamp(Math.round(value), 0, 23 * 60 + 59);
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

export function normalizeTaskTitle(value: string) {
  return value
    .toLowerCase()
    .replace(/[\s，。！？、,.!?：:；;“”"'（）()【】]/g, "")
    .replace(/^(今天|今晚|下午|上午|明天|待会儿|等一下)/, "");
}

function estimateDuration(segment: string) {
  const minutes = segment.match(/(\d{1,3})\s*(?:分钟|min)/i);
  if (minutes) return clamp(Number(minutes[1]), 5, 240);
  const hours = segment.match(/(\d(?:\.\d)?)\s*(?:小时|钟头|h)/i);
  if (hours) return clamp(Math.round(Number(hours[1]) * 60), 10, 240);
  if (/(邮件|消息|电话|预约|购买|缴费|提交)/.test(segment)) return 20;
  if (/(复盘|整理|写|制作|报告|方案|学习|研究)/.test(segment)) return 45;
  if (/(散步|休息|冥想|播客)/.test(segment)) return 15;
  return 30;
}

function inferCategory(segment: string): HarnessCategory {
  if (/(睡觉|睡眠|入睡|睡前)/.test(segment)) return "sleep";
  if (/(休息|散步|冥想|拉伸|闭眼|呼吸)/.test(segment)) return "rest";
  if (/(游戏|电影|追剧|娱乐|漫画|播客|音乐)/.test(segment)) return "entertainment";
  return "work";
}

function cleanTaskTitle(segment: string) {
  const afterContrast = segment.includes("但") ? segment.split("但").at(-1) || segment : segment;
  return afterContrast
    .replace(/^(?:所以|然后|另外|还有|接着|我)?(?:今天|今晚|下午|上午|待会儿|等一下|明天)?(?:我)?(?:想要?|需要|得|必须|记得|准备|计划|打算|先要|还要|要先|要)?\s*/u, "")
    .replace(/(?:吧|一下|这件事|这个事情)$/u, "")
    .replace(/\s*(?:\d{1,3}\s*(?:分钟|min)|\d(?:\.\d)?\s*(?:小时|钟头|h))\s*/giu, " ")
    .trim()
    .slice(0, 60);
}

function inferFixedTime(segment: string) {
  const colon = segment.match(/(?:上午|下午|晚上|今晚)?\s*(\d{1,2}):(\d{2})/u);
  const chinese = segment.match(/(上午|下午|晚上|今晚)?\s*(\d{1,2})\s*点(?:半|(\d{1,2})\s*分)?/u);
  if (!colon && !chinese) return null;
  const period = (colon?.[0] || chinese?.[1] || "").match(/下午|晚上|今晚/)?.[0];
  let hour = Number(colon?.[1] || chinese?.[2]);
  const minute = colon ? Number(colon[2]) : chinese?.[0].includes("半") ? 30 : Number(chinese?.[3] || 0);
  if (period && hour < 12) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function extractRuleCandidates(text: string): TaskCandidate[] {
  const actionSignal = /(要|需要|得|必须|记得|准备|计划|打算|想把|想去|回复|整理|完成|提交|购买|预约|写|制作|学习|复盘|开会|打电话|散步|看电影|玩游戏|睡觉)/;
  const stateOnly = /^(?:我)?(?:有点|很|太)?(?:累|困|焦虑|烦|开心|难受|没精神|不想动)(?:了|啊|呢)?$/;
  const segments = text
    .split(/[。！？!?；;\n]+|(?:然后|另外|还有|接着)/u)
    .map((item) => item.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const candidates: TaskCandidate[] = [];

  for (const segment of segments) {
    if (!actionSignal.test(segment) || stateOnly.test(segment)) continue;
    const title = cleanTaskTitle(segment);
    const normalized = normalizeTaskTitle(title);
    if (title.length < 2 || !normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    const importance = /(必须|截止|今天|尽快|紧急|交付|导师|客户)/.test(segment) ? 7 : /(明天|记得|需要)/.test(segment) ? 5 : 4;
    const estimatedMinutes = estimateDuration(segment);
    const fixedStartTime = inferFixedTime(segment);
    const category = inferCategory(segment);
    candidates.push({
      title,
      category,
      estimatedMinutes,
      importanceDots: importance,
      appLink: null,
      isTrivial: category === "work" && estimatedMinutes <= 20 && importance <= 5 && !fixedStartTime && /(邮件|消息|电话|购买|缴费|提交|预约|确认)/.test(segment),
      isFixedTime: Boolean(fixedStartTime),
      fixedDate: null,
      fixedStartTime,
    });
  }
  return candidates.slice(0, 6);
}

export function scheduleCandidates(
  candidates: TaskCandidate[],
  existingBlocks: ExistingBlock[],
  currentClock: string,
  currentDate = "1970-01-01",
): PlannedTask[] {
  const occupiedByDate = new Map<string, Array<{ start: number; end: number }>>();
  for (const block of existingBlocks) {
    const interval = { start: clockToMinutes(block.start_time), end: clockToMinutes(block.end_time) };
    if (interval.end <= interval.start) continue;
    const date = block.event_date || currentDate;
    occupiedByDate.set(date, [...(occupiedByDate.get(date) || []), interval].sort((a, b) => a.start - b.start));
  }
  const occupied = occupiedByDate.get(currentDate) || [];
  occupiedByDate.set(currentDate, occupied);
  let cursor = Math.ceil((clockToMinutes(currentClock) + 5) / 5) * 5;
  const dayEnd = 23 * 60 + 30;
  let batchNumber = 0;
  const normalized = candidates.map((candidate, index) => ({
    ...candidate,
    isTrivial: Boolean(candidate.isTrivial),
    isFixedTime: Boolean(candidate.isFixedTime && candidate.fixedStartTime),
    fixedDate: candidate.fixedDate || null,
    fixedStartTime: candidate.fixedStartTime || null,
    sourceIndex: index,
    batchGroupId: null as string | null,
  }));
  const eligible = normalized.filter((task) => task.category === "work" && task.isTrivial && !task.isFixedTime && task.importanceDots <= 5 && task.estimatedMinutes <= 20);
  const groups = new Map<HarnessCategory, typeof eligible>();
  for (const task of eligible) groups.set(task.category, [...(groups.get(task.category) || []), task]);
  for (const group of groups.values()) {
    let chunk: typeof group = [];
    let duration = 0;
    const commit = () => {
      if (chunk.length >= 2) {
        batchNumber += 1;
        for (const task of chunk) task.batchGroupId = `batch-${batchNumber}`;
      }
      chunk = [];
      duration = 0;
    };
    for (const task of group) {
      const extra = task.estimatedMinutes + (chunk.length ? 2 : 0);
      if (duration + extra > 45) commit();
      chunk.push(task);
      duration += task.estimatedMinutes + (chunk.length > 1 ? 2 : 0);
    }
    commit();
  }

  const consumed = new Set<string>();
  const units = normalized.flatMap((task) => {
    if (!task.batchGroupId) return [[task]];
    if (consumed.has(task.batchGroupId)) return [];
    consumed.add(task.batchGroupId);
    return [normalized.filter((item) => item.batchGroupId === task.batchGroupId).sort((a, b) => a.sourceIndex - b.sourceIndex)];
  });
  const ordered = units
    .sort((a, b) => {
      const aFixed = a.some((task) => task.isFixedTime);
      const bFixed = b.some((task) => task.isFixedTime);
      if (aFixed !== bFixed) return aFixed ? -1 : 1;
      return Math.max(...b.map((task) => task.importanceDots)) - Math.max(...a.map((task) => task.importanceDots))
        || Math.min(...a.map((task) => task.sourceIndex)) - Math.min(...b.map((task) => task.sourceIndex));
    })
    .flat();

  return ordered
    .map((candidate, index) => {
      const eventDate = candidate.fixedDate || currentDate;
      const isImportant = candidate.isFixedTime || candidate.importanceDots >= 6 || /(会议|例会|开会|课程|预约|答辩)/.test(candidate.title);
      if (candidate.isFixedTime && candidate.fixedStartTime) {
        const start = clockToMinutes(candidate.fixedStartTime);
        const end = start + candidate.estimatedMinutes;
        const targetOccupied = occupiedByDate.get(eventDate) || [];
        const conflicts = targetOccupied.some((block) => start < block.end && end > block.start);
        if (conflicts || end > dayEnd) return { ...candidate, eventDate, isImportant, scheduledStartTime: null, scheduledEndTime: null };
        targetOccupied.push({ start, end });
        targetOccupied.sort((a, b) => a.start - b.start);
        occupiedByDate.set(eventDate, targetOccupied);
        return { ...candidate, eventDate, isImportant, scheduledStartTime: minutesToClock(start), scheduledEndTime: minutesToClock(end) };
      }
      if (candidate.category === "sleep") cursor = Math.max(cursor, 22 * 60);
      let start = cursor;
      for (const block of occupied) {
        if (block.end <= start) continue;
        if (start + candidate.estimatedMinutes <= block.start) break;
        start = Math.ceil((block.end + 10) / 5) * 5;
      }
      const end = start + candidate.estimatedMinutes;
      if (end > dayEnd) return { ...candidate, eventDate, isImportant, scheduledStartTime: null, scheduledEndTime: null };
      occupied.push({ start, end });
      occupied.sort((a, b) => a.start - b.start);
      const nextInBatch = Boolean(candidate.batchGroupId && ordered[index + 1]?.batchGroupId === candidate.batchGroupId);
      cursor = end + (nextInBatch ? 2 : 10);
      return {
        ...candidate,
        eventDate,
        isImportant,
        scheduledStartTime: minutesToClock(start),
        scheduledEndTime: minutesToClock(end),
      };
    });
}
