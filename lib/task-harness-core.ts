export type HarnessCategory = "work" | "entertainment" | "rest" | "sleep";

export type TaskCandidate = {
  title: string;
  category: HarnessCategory;
  estimatedMinutes: number;
  importanceDots: number;
  appLink: string | null;
};

export type ExistingBlock = {
  start_time: string;
  end_time: string;
};

export type PlannedTask = TaskCandidate & {
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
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
    candidates.push({
      title,
      category: inferCategory(segment),
      estimatedMinutes: estimateDuration(segment),
      importanceDots: importance,
      appLink: null,
    });
  }
  return candidates.slice(0, 6);
}

export function scheduleCandidates(
  candidates: TaskCandidate[],
  existingBlocks: ExistingBlock[],
  currentClock: string,
): PlannedTask[] {
  const occupied = existingBlocks
    .map((block) => ({ start: clockToMinutes(block.start_time), end: clockToMinutes(block.end_time) }))
    .filter((block) => block.end > block.start)
    .sort((a, b) => a.start - b.start);
  let cursor = Math.ceil((clockToMinutes(currentClock) + 5) / 5) * 5;
  const dayEnd = 23 * 60 + 30;

  return [...candidates]
    .sort((a, b) => b.importanceDots - a.importanceDots)
    .map((candidate) => {
      if (candidate.category === "sleep") cursor = Math.max(cursor, 22 * 60);
      let start = cursor;
      for (const block of occupied) {
        if (block.end <= start) continue;
        if (start + candidate.estimatedMinutes <= block.start) break;
        start = Math.ceil((block.end + 10) / 5) * 5;
      }
      const end = start + candidate.estimatedMinutes;
      if (end > dayEnd) return { ...candidate, scheduledStartTime: null, scheduledEndTime: null };
      occupied.push({ start, end });
      occupied.sort((a, b) => a.start - b.start);
      cursor = end + 10;
      return {
        ...candidate,
        scheduledStartTime: minutesToClock(start),
        scheduledEndTime: minutesToClock(end),
      };
    });
}
