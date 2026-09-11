# MindFlow AI

个人精力与工作流主控台。当前交付包含 Web 前端、服务端 API、D1/SQLite 数据模型、音频对象存储和可部署的 Cloudflare Worker；Android 伴侣端暂不在本阶段实现。

## 已实现

- 启动对话、今日主题加载页与响应式六区主控台
- 一周重要时间表，以及待办、娱乐、休息、睡眠的向后时间推算
- 根据预估时长安排时间盒，并将低负荷琐事集中为连续批次
- `gpt-5.6-luna` Structured Outputs 任务识别；确定性规则仅作故障降级
- 八点重要度刻度与相对比较排序
- 任务挂起、完成、零罪恶感重排和灰字引导
- 休息偏好、恢复评分与后续工作效率闭环
- 双重日记：用户原话、AI 档案、原音 R2 存储
- Android 使用状态同步 API 契约（仅后端）

## 本地运行

需要 Node.js 22.13+ 与 pnpm。

```bash
pnpm install
pnpm run dev
```

常用命令：

```bash
pnpm run db:generate
pnpm run build
pnpm test
```

## 数据与接口

结构化数据由 D1/SQLite 持久化，音频文件由 R2 保存。数据库定义位于 `db/schema.ts`，迁移位于 `drizzle/`，主要接口位于 `app/api/v1/`。

AI 任务识别通过 OpenAI Responses API 调用 `gpt-5.6-luna`。部署环境需把 `OPENAI_API_KEY` 配置为服务端 secret，禁止写入源码或使用 `NEXT_PUBLIC_` 前缀；密钥不可用时会自动退回本地规则，保证语音与文字仍可保存。
