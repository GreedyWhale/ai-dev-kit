# ai-dev-kit 架构设计与维护规范

本文件为 `ai-dev-kit` 的唯一架构规范，独立于任何历史对话。仓库维护者与终端用户的 AI 助手均可依据本文件完成上游版本同步、缺陷修复或等效组件替换。

---

## 1. 设计目标与原则

本工具包用于解决 AI 辅助开发中的四类高频工程失控问题：**上下文窗口退化导致精度丢失、逻辑重复实现、未受控文档膨胀、测试挂起及质量门禁弱化**。

核心约束：
1. **工具无关与实测范围约束**：基于开放标准（`AGENTS.md`、`SKILL.md`、多运行时安装器、Git 钩子与标准 CI），当前仅正式支持并完成端到端实测验证 **Antigravity** 与 **Codex**（不宣称未实测的运行时；未来如需新增其他工具，须同步补齐实测验证后再写入 `kit-manifest.json`）。由于 Open-GSD 必须按目标运行时安装专属版本且 Codex 同时扫描 `.agents/skills/` 与 `.codex/skills/`，初始化默认引导用户主动激活单个目标工具（交互选单或显式 `--tools=<tool>`）；确需同仓库双装 `antigravity,codex` 时，自动在 `.codex/config.toml` 受管区块中通过 `[[skills.config]]` 屏蔽 `.agents/skills/gsd-*/SKILL.md`，避免 Codex 技能列表重复与上下文浪费。
2. **职责正交与低误触发**：严格隔离规划层、执行层、行为契约层与机械门禁层；技能池仅保留高净增且触发边界清晰的技能，避免通配描述引起误匹配与规则打架。
3. **上下文预算可控**：大任务通过分波次拉起独立子上下文执行；技能按需加载；常驻契约 `AGENTS.md` 保持英文精炼（< 50 行）。
4. **低认知负担与机器可读**：配置与门禁契约面向 AI 标准化设计，使用者只需使用主线命令，无需手动编辑底层配置或背诵技能清单。

---

## 2. 四层架构与替换红线

当上游组件改名、停维护或接口变更时，替代方案必须严格满足各层职责边界：

| 层级 | 核心职责 | 当前选型 | 筛选与替换约束 |
| --- | --- | --- | --- |
| **第 1 层：规划、状态、上下文调度与独立评审** | 阶段拆解、前期灰区决策锁定、代码库调研、状态持久化至 `.planning/`、分波次在干净子上下文执行、阶段尾段独立代码评审与验证 | `Open-GSD`（`--profile=standard`） | 必须支持项目级本地安装与多运行时，且完整展开依赖闭包（包含 `gsd-code-review` 等主线依赖）；禁止引入第二套规划系统 |
| **第 2 层：执行与质量技能层** | 覆盖 8 项低冲突能力意图：增量实现、测试设计品位、代码化简去重、多维评审、根因排错、文档与 ADR、安全加固、官方文档核对 | `addyosmani/agent-skills`（精选 8 项，见 `kit-manifest.json`） | 必须排除与第 1 层重叠的 `spec` / `plan` / `interview` 类技能；必须排除无豁免停等路由技能（`using-agent-skills`）、与 GSD worktree 禁令硬冲突且通配触发的技能（`git-workflow-and-versioning`）、会导致双重验证契约的建基技能（`constraint-driven-development`）及强绑定特定技术栈的技能 |
| **第 3 层：常驻行为契约与冲突仲裁** | 内化 4 项 Karpathy 编码原则（含孤儿清理与报错日志防注入）、4 条经源码实证的 GSD-技能冲突仲裁条款及单一验证契约声明 | `templates/AGENTS.md` | 根目录仅保留单一契约 `AGENTS.md`，存量项目通过受管标记 `<!-- ai-dev-kit:start/end -->` 无损合并 |
| **第 4 层：五层跨语言质量门禁** | 用近零误报的确定性轻护栏兜底高频 AI 工程失误：`< 3s` 暂存区 `pre-commit`（覆盖 `A/C/D/M/R/T` 全状态防重命名与软链替换绕过；防删除/重命名/去可执行位门禁文件与清空 `verify.command`、密钥与 `.env`、垃圾与大文件、根目录新增或移入临时文档、无歧义单行反降标字面量检查，语言语义/多行 AST 检查归属项目自身 Linter、`verify.command` 执行；孤立删测试非阻塞提醒）+ `pre-push`（拦截非当前 `HEAD` 推送与脏工作区推送；除纯标记文档/静态媒体/仓库元数据/`.github/workflows/` 外存在任何代码或构建清单且 `verify.command` 为空时直接阻断；配置后按硬超时与进程树终止执行）+ `.ai-dev-kit/gates.json` + `.gitignore` 基线 + GitHub Actions CI（对远端真实提交做最终权威验证） | 零依赖 Node Hook Runner（`.ai-dev-kit/hooks/` + `core.hooksPath`）+ `.github/workflows/ci.yml` | 复用 Node >= 18，禁止向非 JS 项目写入 `package.json`；禁止将全量测试或高误报启发式（如纯文本断言计数、跨语言语法正则、查重）放入 `pre-commit`；禁止强覆盖存量项目已有自定义 Git Hooks；安装器对存量升级遵循零破坏原则（绝不自动 `rm -rf` 技能目录或改写 `skills-lock.json`，只检测旧版残留并给出清理命令，且所有写入路径强制仓库内非软链校验） |

---

## 3. 终端用户 AI 自愈协议

当自动安装触发上游漂移或执行失败时，脚本会在 `.agents/ai-dev-kit-repair.md` 生成诊断单。AI 助手按以下步骤处理：

1. 读取 `.agents/ai-dev-kit-repair.md`，定位受影响层级与失败原因：
   - **单个或多个技能改名/下架**：对照缺失技能的原 `intent` 与附带的上游实时技能列表，匹配等效新技能名并执行 `npx --yes skills add <repo> -p -y -a <tools> -s <name>` 补装。
   - **整个上游技能库不可用**：检索开放 `SKILL.md` 生态，按第 2 层 8 项意图补齐核心质量能力，严格遵守排除红线。
   - **Open-GSD 安装失败或参数变更**：执行 `npx --yes @opengsd/gsd-core@latest --help` 核对最新参数重试；若上游停维护，按第 1 层职责选用等效轻量状态编排方案替代。
2. 验收补装结果：确认根目录无新增临时文档、未引入冲突的规划工具、`AGENTS.md` 受管区块完整。
3. 删除 `.agents/ai-dev-kit-repair.md`。

---

## 4. 仓库维护流程

在任意新会话中维护本仓库：

1. 运行上游巡检，核对 `kit-manifest.json` 与上游仓库最新状态：
   ```bash
   node bin/init.mjs --check-upstream
   ```
2. 依据本文件第 2 节的筛选与替换约束，更新 `kit-manifest.json`（处理改名/下架项并评估上游新增技能）。
3. 运行 `npm test` 与 `node bin/init.mjs --tools=codex --dry-run` 验证通过后提交变更。
