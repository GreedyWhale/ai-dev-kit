# ai-dev-kit

零第三方依赖、跨平台（macOS / Windows / Linux）的命令行初始化工具，为新建或存量仓库一键部署 AI 研发工作流（Open-GSD + 精选 8 项工程技能）与五层跨语言质量门禁，内置上游漂移检测与 AI 自愈修复单。

> **环境前提**：本机已安装 `Git` 与 `Node.js`（>= 18）。当前正式支持并端到端实测验证 **Antigravity** 与 **Codex**。

---

## 1. 快速开始（首次接入）

在目标项目根目录执行 1 次命令，按终端菜单选择要激活的工具（推荐单工具激活，避免重复技能与约 19 MB 冗余引擎）：

```bash
# 情况 1：已配置 GitHub SSH Key（npm 12+，推荐）：
npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit

# 情况 2：未配置 GitHub SSH Key（公开环境，npm 12+）：
npx --yes --allow-remote=root https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz

# 情况 3：旧版 npm（< 11.10）：
npx --yes github:GreedyWhale/ai-dev-kit
```

安装完成后，本仓库的操作手册与启动前配置指南会自动复制到目标项目的 `docs/AI-WORKFLOW-GUIDE.zh-CN.md` 和 `docs/GSD-CONFIG-GUIDE.zh-CN.md`。

---

## 2. 文档导航（单一事实来源）

为避免文档维护漂移，日常操作步骤与命令清单仅在操作手册中集中维护：

| 你想做什么 | 阅读入口 |
| --- | --- |
| **立项前配好 GSD 节奏、语言与质检开关（极简扫盲）** | [GSD 启动前配置指南（GSD-CONFIG-GUIDE.zh-CN.md）](./templates/docs/GSD-CONFIG-GUIDE.zh-CN.md) |
| 新项目 / 老项目上手、日常主线开发流程、第三方技能插拔 | [操作手册（AI-WORKFLOW-GUIDE.zh-CN.md）](./templates/docs/AI-WORKFLOW-GUIDE.zh-CN.md) |
| **已有旧版项目升级、单工具切换、双装去重与新设备克隆** | [操作手册 · 第 0.2 / 0.3 节](./templates/docs/AI-WORKFLOW-GUIDE.zh-CN.md#02-已有项目同步升级与工具切换) |
| **全部非 Skill 终端命令速查表与高频故障排错** | [操作手册 · 第 7 / 8 节](./templates/docs/AI-WORKFLOW-GUIDE.zh-CN.md#7-非-skill-命令速查表与实时查询入口) |
| 四层架构设计、技能筛选与排除红线、上游漂移自愈协议 | [架构设计与维护规范（DESIGN.md）](./DESIGN.md) |

---

## 3. 安装产物速览

- **工作流与技能层**：按所选工具本地安装 Open-GSD（`standard` 档位）与精选 8 项低冲突 `addyosmani/agent-skills`；双工具并存时自动在 `.codex/config.toml` 写入受管去重块。
- **统一规则契约**：写入或无损升级根目录 `AGENTS.md`（使用 `<!-- ai-dev-kit:start/end -->` 受管区块，保留存量项目自定义规则）。
- **五层跨语言质量门禁**：零 `package.json` 依赖污染，包含 `< 3s` 暂存区 `pre-commit`、带硬超时与进程树终止的 `pre-push` / `verify`、单一验证契约 `.ai-dev-kit/gates.json`、`.gitignore` 基线与 `.github/workflows/ci.yml` 云端模板。
- **项目手册与配置指南**：自动同步至目标项目的 `docs/AI-WORKFLOW-GUIDE.zh-CN.md` 与 `docs/GSD-CONFIG-GUIDE.zh-CN.md`（可运行项目在首次建基后还会自动维护 `docs/OPERATIONS.md` 全生命周期运行与部署档案）。

---

## 4. 工具包仓库维护（仅维护 `ai-dev-kit` 源码库时使用）

在任意新会话中打开本仓库，阅读 [AGENTS.md](./AGENTS.md)、[DESIGN.md](./DESIGN.md) 与 [kit-manifest.json](./kit-manifest.json) 即可独立维护（`bin/init.mjs` 中无硬编码技能名）：

| 维护场景 | 命令 |
| --- | --- |
| 巡检上游技能仓库是否改名、下架或上新 | `node bin/init.mjs --check-upstream` |
| 运行全量门禁与升级安全回归测试 | `npm test` |
| 本地预览初始化流程（不写入文件） | `node bin/init.mjs --tools=codex --dry-run` |
