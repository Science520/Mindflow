# MindFlow AI

个人精力与工作流主控台。当前交付包含 Web 前端、服务端 API、D1/SQLite 数据模型、音频对象存储和可部署的 Cloudflare Worker；Android 伴侣端暂不在本阶段实现。

## 已实现

- 启动对话、今日主题加载页与响应式六区主控台
- 待办、娱乐、休息、睡眠的向后时间推算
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

对话与相对重要度当前使用可离线运行的规则编排器，不依赖第三方密钥；后续可在保持现有 API 契约的前提下接入真实 LLM。
