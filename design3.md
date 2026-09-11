# MindFlow OS V3 设计与技术交付规范

> 设计版本：Design V3
> 对应 PRD：V3.0
> 日期：2026-09-11
> 开发顺序：规格 → 测试 → Schema/API → 实现 → 验证 → 发布

## 1. 变更标注

| 标记 | 区域 | 成品状态 |
|---|---|---|
| `[-]` | 主界面 | 删除“任务判断试验台”全部可见 UI；不再向用户暴露模型开关、调试输入或引擎名称。 |
| `[-]` | 日历抽屉 | 删除“今日时间线”及逐条纵向时间线。 |
| `[+]` | 日历抽屉 | 新增“一周重要时间表”：周一至周日七列，展示会议、课程、预约和标记为重要的安排。 |
| `[+]` | AI | `gpt-5.6-luna` 使用 Structured Outputs 返回任务、固定时间、预估耗时、重要度和琐事属性。 |
| `[+]` | 排程 | 加入基于预估时长的时间盒和低认知负荷琐事成组。 |
| `[~]` | 编辑 | 周表卡片双击后复用链接选择模块，可改网页 URL 或本地软件路径。 |

## 2. UI 成品设计

### 2.1 主界面

保留现有蓝白护眼工作台、圆角卡片、待办、事务提醒、娱乐、今日记忆、中央输入和顶部日历入口。任务判断在语音/文字保存后自动运行，不新增提示面板。

### 2.2 日历抽屉：一周重要时间表

```
┌──────────────────────────── 本周重要时间 ────────────────────────────┐
│  9/7 周一 │ 9/8 周二 │ 9/9 周三 │ 9/10 周四 │ 9/11 周五 │ 周六 │ 周日 │
├────────────┼───────────┼───────────┼────────────┼────────────┼──────┼──────┤
│ 10:00–11:00│           │ 14:00–15:00│            │ 09:30–10:00│      │      │
│ 项目例会 🔗 │           │ 课程       │            │ 导师沟通 🔗 │      │      │
└────────────┴───────────┴───────────┴────────────┴────────────┴──────┴──────┘
```

交互：

- 默认显示包含今天的自然周，周一为第一列。
- 每列内部按开始时间升序；空白日显示“暂无重要安排”。
- 事件卡显示 `HH:mm–HH:mm`、标题、类型和可选链接图标。
- 双击事件卡打开既有编辑弹窗；日期、起止时间、标题、链接均可改。
- 周表只负责重要时间段概览；普通琐事继续在主界面的“接下来的安排”显示。

## 3. 排程规则

### 3.1 输入规范

模型输出每个任务：

- `title`: 2–60 字符。
- `category`: `work | entertainment | rest | sleep`。
- `estimated_minutes`: 5–240 的整数。
- `importance_dots`: 1–8 的整数。
- `is_trivial`: 布尔值。
- `is_fixed_time`: 布尔值。
- `fixed_date`: `YYYY-MM-DD | null`。
- `fixed_start_time`: `HH:mm | null`。
- `app_link`: 字符串或 `null`。

### 3.2 确定性约束

1. 固定时间任务先占位，冲突时保留既有日历块并将新任务标记为待确认，不静默覆盖。
2. 非固定任务从当前时间之后最近的 5 分钟边界开始寻找完整空档。
3. 排序键依次为：固定时间、重要度降序、创建顺序。
4. 两个及以上满足条件的琐事按类型成组；组内连续，切换缓冲为 2 分钟；批次前后保留正常缓冲。
5. 批次最多 45 分钟，超过后拆分为下一批。
6. 休息、娱乐、睡眠不与工作琐事混组；重要度 6–8 或固定时间任务不成组。

## 4. TDD：数据结构（Schema）

### 4.1 `tasks` 增量字段

```sql
ALTER TABLE tasks ADD COLUMN is_trivial INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN is_fixed_time INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN fixed_date TEXT;
ALTER TABLE tasks ADD COLUMN fixed_start_time TEXT;
ALTER TABLE tasks ADD COLUMN batch_group_id TEXT;
```

约束由 API 层和测试共同保证：日期 `YYYY-MM-DD`、时间 `HH:mm`、`estimated_minutes` 5–240、`importance_dots` 1–8。

### 4.2 `schedule_blocks` 增量字段

```sql
ALTER TABLE schedule_blocks ADD COLUMN event_date TEXT;
ALTER TABLE schedule_blocks ADD COLUMN is_important INTEGER NOT NULL DEFAULT 0;
ALTER TABLE schedule_blocks ADD COLUMN batch_group_id TEXT;
CREATE INDEX idx_schedule_blocks_week_importance
ON schedule_blocks(event_date, is_important, start_time);
```

- `event_date`: 日历日期；旧数据为空时由读取层按当天兼容。
- `is_important`: 周表是否显示。
- `batch_group_id`: 同一琐事批次共享标识。

## 5. TDD：接口契约（API）

### 5.1 自动分析并保存 `POST /api/v1/harness/task-plan`

该接口保留为后台业务接口，但不再有前端试验台。

请求：

```json
{ "text": "下午三点开组会，然后回复三封邮件和缴费", "source": "startup_voice", "dry_run": false }
```

成功响应：

```json
{
  "created_tasks": [],
  "engine": "gpt-5.6-luna",
  "analyzed_count": 3
}
```

约束：请求正文不返回到日志；响应不包含 API 密钥、系统 prompt 或模型原始推理。
发布烟雾测试可传 `dry_run=true`，此时只返回结构化候选项，不写入任务或日程表。

### 5.2 获取一周重要时间 `GET /api/v1/schedule/week?start=YYYY-MM-DD`

响应：

```json
{
  "week_start": "2026-09-07",
  "week_end": "2026-09-13",
  "days": [
    {
      "date": "2026-09-11",
      "weekday": 5,
      "blocks": [
        {
          "id": "block_x",
          "title": "项目例会",
          "block_type": "work",
          "start_time": "09:30",
          "end_time": "10:00",
          "app_link": "https://…",
          "is_important": true
        }
      ]
    }
  ]
}
```

校验：`start` 必须是合法日期；服务端归一化到该日期所在周一。

### 5.3 编辑日程 `PATCH /api/v1/schedule/blocks/:blockId`

请求增量：

```json
{
  "title": "导师沟通",
  "event_date": "2026-09-11",
  "start_time": "09:30",
  "end_time": "10:00",
  "app_link": "file:///Applications/Zoom.app",
  "is_important": true
}
```

规则：`end_time` 必须晚于 `start_time`；更新后同步关联任务的标题、日期/时间和链接。

## 6. TDD：技术栈规范（Tech Stack）

- 前端：React 19 + TypeScript 5.9 + Next-compatible App Router（Vinext）。
- 样式：现有 CSS 设计系统；不引入新的组件库。
- 后端：Route Handlers + Cloudflare Workers Runtime。
- 数据：Cloudflare D1（SQLite/Drizzle）+ R2（录音对象）。
- AI：OpenAI Responses API，模型固定 `gpt-5.6-luna`，`store=false`，Strict JSON Schema Structured Outputs。
- 时间：`Asia/Shanghai`；纯函数负责日期、周区间和时钟运算。
- 密钥：Sites secret `OPENAI_API_KEY`，禁止 `NEXT_PUBLIC_` 前缀。
- 测试：Node Test Runner；构建用 Vinext；静态检查 ESLint + `tsc --noEmit`。

## 7. 测试先行用例

在实现前先写失败测试，覆盖：

1. Luna 输出清洗保留整数重要度和合法预估时长。
2. 15 分钟同类低负荷任务至少两个时获得相同批次标识并连续排程。
3. 重要度 7 的短任务不进入琐事批次。
4. 固定 15:00 的会议不会被自动移动，且会进入周表。
5. 周起始日正确归一化为周一。
6. 周表 API 仅返回日期范围内 `is_important=1` 的安排。
7. 当前时间以前结束的安排不出现在主界面后续列表。
8. 生产渲染文本中不存在“任务判断试验台”和“今日时间线”。

## 8. 交付检查表

- [x] PRD 与 Design V3 已先于实现冻结。
- [x] 失败测试已建立。
- [x] Drizzle Schema 与 SQL migration 已生成并检查。
- [x] API、前端与样式实现完成。
- [x] Luna 真实请求烟雾测试通过（3 个结构化任务；固定会议与两项琐事识别正确；未落库）。
- [x] lint、类型、测试、build 通过。
- [x] GitHub 私有仓库已推送。
- [x] 既有私有 Sites 站点已部署并校验，生产环境变量修订为 1。
