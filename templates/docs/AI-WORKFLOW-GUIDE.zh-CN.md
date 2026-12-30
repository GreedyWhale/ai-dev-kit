# AI 工程工作流操作手册

本手册覆盖 `ai-dev-kit` 从**安装初始化、日常开发、按需插拔第三方技能到异常处理**的标准流程。使用者只需运行主线命令，无需手动管理底层配置或记忆各工程技能名称。

### 按场景速查（遇到问题直接跳）

| 你此刻卡在哪里 | 直接看这里 |
| --- | --- |
| 首次接入、升级旧版、切换 Codex / Antigravity 或换新电脑 | [第 0 节 · 安装、升级与环境配置](#0-安装升级与环境配置) |
| 讨论进不了角色、分不清 `mode` / `discuss_mode`，或不知何时该刹车 | [第 3.1 节 · 主线关键刹车点](#31-主线关键刹车点别一路点继续) & [第 3.2 节 · 模式对照](#32-核心运行模式对照mode-与-workflowdiscuss_mode) |
| 阶段做完看不到成果，不知道怎么亲眼验收 | [第 3 节 · 第 4–5 步（单行演示 + `/gsd-verify-work`）](#3-主线任务标准流程) |
| 页面太丑，拿不准现在要不要调 UI 或想外挂设计技能 | [第 3.1 节 · UI 打磨时机](#31-主线关键刹车点别一路点继续) & [第 6 节 · 按需插拔第三方 Skill](#6-按需插拔第三方-skill以补充-ui-设计技能为例) |
| 临时修个小 Bug / 改局部功能（< 2 小时） | [第 4 节 · 常规小型任务流程](#4-常规小型任务流程) |
| 找终端命令、排查提交/推送门禁拦截或增删阶段 | [第 7 节 · 命令速查表](#7-非-skill-命令速查表与实时查询入口) & [第 8 节 · 异常处理表](#8-异常与按需场景处理表) |

---

## 0. 安装、升级与环境配置

### 环境前提
- 本机已安装 `Git` 与 `Node.js`（>= 18）。当前仅正式支持并实测验证 **Antigravity** 与 **Codex**。

### 0.1 首次接入（空白项目或存量老项目）
1. **在目标项目根目录执行 1 次安装命令**（按你的本机环境直接复制对应的一行，下文附加参数时在对应命令末尾直接追加即可）：
   ```bash
   # 情况 1：已配置 GitHub SSH Key（npm 12+，推荐）：
   npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit

   # 情况 2：未配置 GitHub SSH Key（公开环境，npm 12+）：
   npx --yes --allow-remote=root https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz

   # 情况 3：旧版 npm（< 11.10）：
   npx --yes github:GreedyWhale/ai-dev-kit
   ```
   - 终端会弹出一步菜单让你选择当前项目要激活的工具（**推荐单工具激活**，仅选 **Antigravity** 或仅选 **Codex**，避免技能列表重复与约 19 MB 冗余引擎）；也可跳过菜单直接在末尾追加 `--tools=codex`、`--tools=antigravity` 或 `--tools=antigravity,codex`。
2. **检查终端输出**：
   - 输出 `✓ ai-dev-kit 初始化完成` → 安装成功，直接进入第 1–3 节开始开发。
   - **仅当**终端输出 `⚠` 并提示生成 `.agents/ai-dev-kit-repair.md`（上游个别技能改名或拉取失败）→ 在 AI 对话中发送：
     > `读取 .agents/ai-dev-kit-repair.md，按四层架构规范补齐缺失技能并删除修复单。`
3. **团队协作时哪些目录该提交进 Git**：
   - **建议提交共享**：`AGENTS.md`、`.ai-dev-kit/`、`.github/workflows/ci.yml`、`docs/AI-WORKFLOW-GUIDE.zh-CN.md`、`.planning/`（如团队共享规划）。
   - **按本机各自生成（不建议跨机器直接复用）**：`.agents/` 与 `.codex/` 中的 `hooks.json`（及双装时的 `.codex/config.toml` 去重路径）写入了本机 Node 与项目目录绝对路径，新设备或新成员克隆后按 0.3 节在本地生成即可。

### 0.2 已有项目同步升级与工具切换
旧版 `ai-dev-kit` 项目升级、单双工具切换或路径变更刷新均在项目根目录执行（**无损操作，不覆盖自定义的 `.ai-dev-kit/gates.json`、`.github/workflows/ci.yml` 或 `AGENTS.md` 受管区块外内容**；以下命令以 SSH 版 `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit` 为例，无 SSH/旧 npm 按 0.1 节替换前缀即可）：

| 目标形态 | 步骤 1（按需卸载多余运行时，保留共享 8 项 Addy 技能） | 步骤 2（同步模板/门禁/手册，或顺带升级技能） | 生效动作 |
| --- | --- | --- | --- |
| **场景 A：今后只用 Codex（推荐，0 重复省 ~19 MB）** | `npx --yes @opengsd/gsd-core@latest --antigravity --local --uninstall` | 仅同步本地门禁与手册并清旧去重块：`npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install`（顺带升级 Open-GSD 与技能改传 `--tools=codex`） | **重开 Codex 会话** |
| **场景 B：今后只用 Antigravity** | `npx --yes @opengsd/gsd-core@latest --codex --local --uninstall` | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install`（顺带升级改传 `--tools=antigravity`） | 直接生效 |
| **场景 C：同仓库双工具并存（Antigravity + Codex）** | 无需卸载 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install`（自动在 `.codex/config.toml` 受管区块屏蔽 `.agents/skills/gsd-*/SKILL.md`；移动路径、换机或切 Git worktree 时重跑刷新绝对路径） | **重开 Codex 会话** |

### 0.3 新设备或团队新成员克隆已有仓库
克隆完成后，在项目根目录执行以下两步（每台新设备仅需 1 次）：
```bash
# 1. 激活本地 Git 质量门禁（Git 克隆仓库时不会自动同步 core.hooksPath）
git config --local core.hooksPath .ai-dev-kit/hooks

# 2. 若仓库未提交本机运行时目录（或换机后路径变化），按你本机使用的工具补装/刷新一次（例如 Codex）：
npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=codex
```

---

## 1. 职责分工：GSD、agent-skills 与门禁如何协同

这套体系由三层自动协作：
- **Open-GSD（`standard` 档位，显式主线命令触发）**：负责立项、需求对齐、调研规划、`.planning/` 状态落盘、分波次拉起独立子上下文执行，并在阶段尾段自动调度独立代码评审（`gsd-code-review`）与目标验证（`gsd-verifier`）。
- **精选 8 项 `addyosmani/agent-skills` + 内化进 `AGENTS.md` 的 Karpathy 行为准则（按任务上下文自动介入）**：AI 根据当前工作内容（核对官方库文档、写测试、切片实现、排错、化简、安全加固、独立评审、记录 ADR）自动发现并加载对应 `SKILL.md`，无需用户背诵或手动点名。
- **跨语言机械门禁（确定性代码阻断）**：由 `.ai-dev-kit/hooks/runner.mjs`、`.ai-dev-kit/gates.json` 与 `.github/workflows/ci.yml` 组成，兜底文本规则无法 100% 保证的工程底线。

| 执行主体 | 负责事项 | 是否需要用户手动干预 |
| --- | --- | --- |
| **用户** | 1. 按任务规模选择主线任务或小型任务<br>2. 在需求对齐阶段确认产品与体验取舍<br>3. 验收最终功能结果 | — |
| **AI 助手（自动）** | 1. 遵循 `AGENTS.md` 行为准则与冲突仲裁条款，按需调用 8 项工程技能<br>2. **首次选定技术栈或引入测试框架时**，配置非交互且带超时的静态检查与测试命令，注册到 `.ai-dev-kit/gates.json`（`verify.command`）并补齐 `.github/workflows/ci.yml`<br>3. 完工前执行 `node .ai-dev-kit/hooks/runner.mjs verify` | **不需要**（已写入 `AGENTS.md` 契约） |
| **Git 与 CI 门禁（自动）** | 1. `git commit`（< 3s）：覆盖新增、修改、删除、重命名与软链替换；拦截密钥/`.env`、缓存垃圾与 >5MB 大文件、根目录新增或移入临时文档、无歧义单行反降标与跳测字面量（语言语义与多行 AST 级跳测由项目自身 Linter 在 `verify.command` 中检查）、删除/重命名/去可执行位门禁文件或清空 `verify.command`；孤立删除测试文件输出非阻塞提醒<br>2. `git push`：拦截非当前 `HEAD` 推送与脏工作区推送；除纯标记文档/媒体/元数据/`.github/workflows/` 外存在任何代码或构建清单（含 `CMakeLists.txt`、`requirements.txt` 等）且 `verify.command` 为空时直接阻断；配置后按硬超时与进程树终止执行 `verify.command`<br>3. 云端 CI：在干净环境对远端真实提交复跑门禁完整性、仓库卫生检查与 `verify.command` | **不需要**（提交/推送/CI 时自动触发） |

---

## 2. 任务分流标准

| 任务类型 | 适用范围 | 入口方式 | 需记忆命令数 |
| --- | --- | --- | --- |
| **主线任务（大/中型）** | 新建项目、跨会话功能、多模块改动 | Open-GSD 主线循环（4 步核心 + 按需人工验收） | 4 个核心命令（+1 个按需验收） |
| **常规任务（小型）** | 单次会话可完成（< 2 小时）的缺陷修复或局部修改 | 直接自然语言描述目标与验收条件 | 0 个命令 |

> 命令前缀：**Antigravity** 使用 `/`（如 `/gsd-new-project`）；**Codex** 使用 `$`（如 `$gsd-new-project`）。下文统一以 `/` 表示。

---

## 3. 主线任务标准流程

```text
[项目接入，仅 1 次]                                 [每个 Phase 按顺序循环]
新项目: /gsd-new-project  ─┐
                           ├──▶  /gsd-discuss-phase N  ──▶  /gsd-plan-phase N  ──▶  /gsd-execute-phase N  ──▶  [推荐] /gsd-verify-work N
老项目: /gsd-onboard      ─┘                                                                 │                          │
                                                                       自动按需介入 8 项技能 + 尾段自动评审/校验     你亲眼上手验收（不满意自动记缺口返工）
```

| 阶段 | 用户输入命令 | 用户动作 | 系统行为与产物 |
| --- | --- | --- | --- |
| **1. 立项 / 接入** | 新项目：`/gsd-new-project`<br>已有代码老项目：`/gsd-onboard` | 描述产品目标（老项目会先扫描现有代码库与文档），确认范围与偏好 | 在 `.planning/` 生成项目定义、代码库测绘（老项目）、配置与分阶段路线图（Phase 1..N） |
| **2. 需求对齐** | `/gsd-discuss-phase 1` | 逐项确认该阶段的实现细节与边界 | 将编号决策持久化到阶段上下文文件 |
| **3. 调研与规划** | `/gsd-plan-phase 1` | 审阅拆解后的任务计划 | 检索现有代码库与外部官方文档（`source-driven-development`），拆解为带依赖波次的原子计划 |
| **4. 实施与自动校验** | `/gsd-execute-phase 1` | 等待按波次实施并获取本地自检入口 | 按波次在独立子上下文实现与验证（按需介入 8 项工程技能），尾段自动运行 `gsd-code-review` 与 `gsd-verifier`；含可见界面/CLI/接口时，交付单行本地演示启动命令与 3 步手工自检清单 |
| **5. 人工亲眼验收（推荐，按需）** | `/gsd-verify-work 1` | 按提示亲自上手核对实际运行效果，反馈“正常”或指出问题 | 逐条引导用户验收并将结果持久化到 `UAT.md`；发现不满意项自动沉淀为缺口，可直接衔接规划修复，确认过关后再进下一阶段 |

### 3.1 主线关键刹车点（别一路点继续）

整个主线里**只需要在这 4 个节点停下来做判断**，其余施工与自动测试交给 AI 即可：

| 关键节点 | 什么时候必须刹车 | 推荐做法 |
| --- | --- | --- |
| **1. 立项确认门** | 首次 `/gsd-new-project` 生成路线图前 | 首次立项或目标尚未明确时建议先选 **`interactive`** 看清分几阶段、每阶段做什么再放行（熟手或目标明确后可按 [第 3.2 节](#32-核心运行模式对照mode-与-workflowdiscuss_mode) 切 **`yolo`** 避免确认疲劳）；手里已有大量原始文档（PRD、ADR 等）时，先放入仓库跑 **`/gsd-ingest-docs`** 让 AI 消化建库。 |
| **2. 讨论代入点** | 跑 `/gsd-discuss-phase N` 觉得对业务不熟、开始机械回“继续” | 立刻刹车——用 `/gsd-settings`（或改 `.planning/config.json`）把 `workflow.discuss_mode` 设为 **`assumptions`**，改为 AI 先出完整假设草案 + 演一遍用户剧本，你只做 2–4 次纠偏（也可用 `/gsd-discuss-phase N --assumptions` 仅预览假设）；与 `mode` 的完整搭配见 [第 3.2 节](#32-核心运行模式对照mode-与-workflowdiscuss_mode)。 |
| **3. 阶段完工验收点** | 看到 `Phase N is complete` 但没亲眼看到成果 | **别直接进下一阶段**：让 AI 给出单行本地演示启动命令和 3 步清单自己上手点一遍，再按需运行 **`/gsd-verify-work N`** 逐条核对并沉淀返工缺口。 |
| **4. UI 打磨时机** | 验收时觉得页面很丑、想马上调样式 | **无设计稿时**：默认 `standard` 档位隐藏了前端视觉设计阶段，MVP 早期出素颜页面属正常现象，**不建议在 Phase 1 逐像素精修 CSS**（后续阶段加导航/表单会推翻重调）；建议等核心功能页面齐了，按 [第 6 节](#6-按需插拔第三方-skill以补充-ui-设计技能为例) 外挂 UI 技能并用 `/gsd-phase --insert N` 集中打磨一次（偏前端项目也可用 `/gsd-surface` 开启 `ui` 技能簇）。**一开始已有设计稿时则相反**：将轻量规范/原型/切图（单文件 < 5MB）放入 `docs/design/` 并在 `/gsd-discuss-phase 1` 明确引用，从 Phase 1 就直接落齐样式基座与公共组件，不必后期集中返工，也无需再装创意类 UI 技能。 |

- **不必通读上千行 `*-PLAN.md`**：`.planning/` 中的 `*-PLAN.md` 是面向执行 AI 的技术施工单。根目录 `AGENTS.md` 已约定 AI 在立项、讨论与规划收尾时自动输出**一屏人话三段式导览**（全景进度图 + 3–5 步无技术黑话的用户画面剧本 + 你的行动清单）。如偶发未输出或隔天回来忘记进度，直接发一句即可：
  > `用一屏人话导览告诉我：现在到哪一步、这一阶段用户屏幕上会多出什么功能、接下来需要我做哪几件事。`

### 3.2 核心运行模式对照：`mode` 与 `workflow.discuss_mode`

`.planning/config.json` 中这两个名称相似的开关管的是**完全不同的维度**，可随时通过 `/gsd-settings` 或直接编辑配置动态切换，不必整个项目锁死同一套：

| 配置键 | 管什么维度 | 选项 A（默认） | 选项 B | 常见误区与真实风险 |
| --- | --- | --- | --- | --- |
| **`mode`** | **全流程审批松紧度**<br>（立项 → 规划 → 执行 → 切阶段时停下来等你点确认的频率） | **`interactive`**<br>路线图、计划启动、阶段切换与里程碑收尾均停下等待确认 | **`yolo`**<br>自动放行常规程序性确认，**仍保留**安全护栏、关键阻塞点、尾段代码评审/校验与 Git/CI 门禁 | **把 `interactive` 当唯一最优解很危险**：目标明确或熟手迭代时，过多低价值弹窗会诱发**确认疲劳**（机械点“继续”导致连关键业务分叉也一起放过）；**误用 `yolo`**：首次立项且范围模糊时，容易没看清路线图就直接锁死。注意 `mode: "yolo"` 只自动放行单条命令内部的常规确认，步骤之间仍会停下等你发下一条命令；若开启 `workflow.auto_advance: true`，不仅会把 `discuss → plan → execute` 自动连跑到底，还会一并跳过大部分中途人工确认环节（只留最高级别的强制拦截）。 |
| **`workflow.discuss_mode`** | **仅限讨论阶段谁先出题**<br>（只影响 `/gsd-discuss-phase N`） | **`discuss`**<br>AI 列灰区后逐项发问，由你主导定义规则 | **`assumptions`**<br>AI 先读代码库与文档交出完整假设草案，你只做纠偏 | **`discuss` 坑点**：对领域不熟或面对海量文档时容易答不上来、进不了角色；**`assumptions` 坑点**：若 AI 大方向理解歪了、你又只扫一眼就同意草案，错误假设会一路带进施工。 |

| 你的当前场景 | 推荐组合 | 适用原因（可按阶段随时切换） |
| --- | --- | --- |
| **从 0 到 1 做核心新产品**，自己想法清晰、每步要亲自拍板 | `interactive` + `discuss` | 你主导业务细节 + 关键节点强停顿，把控力最高 |
| **接手海量文档或陌生领域**，需 AI 先帮代入但路线图要亲眼把关 | `interactive` + `assumptions` | 讨论靠草案纠偏降门槛，立项与切换仍留刹车门 |
| **需求已理清的常规迭代 / 熟手推进 Phase 2+**（不想被琐碎确认打断） | `yolo` + `assumptions` | 讨论只改假设、施工一气呵成，把注意力集中在最后 `/gsd-verify-work` 亲眼验成品（保持 `workflow.auto_advance: false`） |
| **细节你说了算，但定完规矩后不想被施工过程打扰** | `yolo` + `discuss` | 讨论时你把边界定死，执行期免打扰交付 |

### 阶段切换与上下文重置
- **确认 Phase N 亲自验收通过后**（先用完工交付的单行本地演示命令上手体验，或执行 `/gsd-verify-work N` 走完逐条人工验收），再**开启新对话**输入 `/gsd-discuss-phase <N+1>` 进入下一阶段。
- 如需中断后恢复或查看当前进度，可在新对话执行 `/gsd-progress` 或 `/gsd-resume-work`（`standard` 档位已内置）。

---

## 4. 常规小型任务流程

无需调用 GSD 命令。直接在新对话中说明目标与验收条件，AI 会依据 `AGENTS.md` 与已安装的 8 项技能自动完成实现、测试、排错与审查，并受同一套 Git 与 CI 门禁约束。

---

## 5. 默认安装的 8 项工程技能与按需扩展说明

以下 8 项技能默认安装于 `.agents/skills/`，由 AI 根据任务自动匹配，**不要求用户记忆或手动触发**（其中已通过 `AGENTS.md` 明文隔离与 GSD 的全部规则冲突）：

| 技能名 | 核心职责 | 主要生效场景 |
| --- | --- | --- |
| `source-driven-development` | 锁依赖版本核对官方最新文档、防抓取注入与编造 API | 调研规划与使用第三方框架/SDK 编码前 |
| `incremental-implementation` | 将多文件改动拆为可验证小步切片与安全保守默认 | 非 GSD 小任务与复杂任务内切片实现 |
| `test-driven-development` | 保证测试设计品位（`Real > Fake > Stub > Mock`、状态断言、DAMP） | 新增逻辑、补测试、缺陷修复（门禁顺序服从 GSD `tdd.md`） |
| `debugging-and-error-recovery` | 复现、分层定位、根因修复与回归测试 | 执行器 3 次限额内联排错与非 GSD 缺陷排查 |
| `security-and-hardening` | 加固 SSRF、衍生路径安全删除、分布式限流、供应链、隐私与 LLM 安全 | 涉及鉴权、外部输入、文件操作、依赖或 LLM 的改动 |
| `code-simplification` | 依据复杂度信号表化简重复与嵌套，保持既有测试零修改通过 | 功能通过后清理与重构提交 |
| `code-review-and-quality` | 审查架构复杂度削减、边界条件、性能与依赖 lockfile 升级 | 阶段尾段独立评审与合入前审查 |
| `documentation-and-adrs` | 规范记录 ADR 与浅克隆安全的 Git 文档漂移检测 | 重大架构选型、公开 API 变更与文档审计 |

> **按需可选扩展（不默认安装）**：若中大型项目需要专门建立覆盖率棘轮（measure-and-hold）、性能/无障碍预算和带过期时间的例外台账（`CONSTRAINTS.md`），可在项目建基期按需单独安装 `constraint-driven-development`（安装方法见第 6 节）。日常防降标底线已内置于 `.ai-dev-kit/hooks/runner.mjs`，无需额外安装。

---

## 6. 按需插拔第三方 Skill（以补充 UI 设计技能为例）

本体系基于开放的 `SKILL.md` 规范。当你发现某一细分领域的产出未达预期（例如默认流程生成的页面 UI 风格、布局或交互细节不满意），可以直接向当前项目接入第三方或团队自研技能，无需改动 Open-GSD、默认 8 项技能或质量门禁。

### 6.1 选型准入红线（避免引入冲突）
在接入外部技能前，确认其满足以下三条边界：
1. **只补细分领域能力，不装第二套流程**：适合接入 UI/设计系统、动效、特定前端/后端框架最佳实践、无障碍规范、数据库优化等执行类技能；**不要**再安装另一套需求规划、任务拆解或 Git 工作流技能，以免与 Open-GSD 职责冲突。
2. **触发范围清晰**：优先选择 `description` 明确限定在具体场景（如 UI 设计、CSS/组件实现）的技能，避免通配“任意代码修改”导致干扰非 UI 任务。
3. **无强制人工停等冲突**：避免引入在每次改动前都强制暂停等待审批、且无自主执行豁免条款的技能。

### 6.2 安装到当前项目（项目级隔离，团队共享）
1. **（可选）先查看目标仓库提供的技能清单**：
   ```bash
   npx --yes skills add <owner>/<repo> --list
   ```
2. **只安装所需的单个技能到当前项目**（`-p` 表示项目级本地安装，按本项目激活的工具直接复制对应一行）：
   ```bash
   # 当前项目激活 Codex：
   npx --yes skills add <owner>/<repo> -p -y -a codex -s <skill-name>

   # 当前项目激活 Antigravity：
   npx --yes skills add <owner>/<repo> -p -y -a antigravity -s <skill-name>

   # 当前项目双工具并存：
   npx --yes skills add <owner>/<repo> -p -y -a antigravity codex -s <skill-name>
   ```
   - 若为团队自研单文件技能，直接放到 `.agents/skills/<skill-name>/SKILL.md` 即可（Antigravity 与 Codex 均原生扫描 `.agents/skills/`，无需向 `.codex/skills/` 重复复制）。

### 6.3 在工作流中生效与提高触发稳定性
- **默认自动生效（零配置）**：安装完成后，Open-GSD 与 AI 助手会自动发现新技能。后续进入 UI 相关阶段执行 `/gsd-plan-phase N`、`/gsd-execute-phase N` 或直接对话修改页面时，AI 会按技能描述自动加载。
- **提高核心技能的触发确定性（推荐用于 UI / 视觉规范类技能）**：
  在项目根目录 `AGENTS.md` 的 **`<!-- ai-dev-kit:end -->` 受管区块之外**（文件末尾）追加一条指向性路由：
  ```markdown
  ## Project-Specific Skills
  - UI layout, visual design, styling, or component polish -> read and follow `.agents/skills/<ui-skill-name>/SKILL.md`
  ```
- **针对既有不满意 UI 发起返工**：
  - **局部小修（< 2 小时、单页面或少量组件）**：无需开新阶段，直接在新对话中说明要调整的页面、视觉问题与验收标准，按常规小型任务执行即可。
  - **整体视觉返工（多页面重构、引入设计系统或重做交互）**：不建议直接修改已验收的历史阶段，推荐用 `/gsd-phase` 单独插入一个干净的 UI 打磨阶段：
    1. 在刚完成的阶段（如 Phase 2）之后插队：`执行 /gsd-phase --insert 2`（自动生成 `Phase 2.1`，无需重排后续编号）；若打算放到路线图最后，则执行 `/gsd-phase` 追加。（调整未执行阶段目标用 `/gsd-phase --edit <阶段号>`，取消用 `/gsd-phase --remove <阶段号>`。）
    2. 开启新对话，按主线闭环执行 `/gsd-discuss-phase 2.1`（对齐风格、配色、排版与交互细节）→ `/gsd-plan-phase 2.1` → `/gsd-execute-phase 2.1`。原有测试与质量门禁会继续兜底，确保重做 UI 不破坏已有业务逻辑。

### 6.4 卸载与回退（随时可拔）
若试用后效果不理想，可随时从当前项目移除，不影响基座流程：
```bash
npx --yes skills remove <skill-name> -a '*' -y
```
如曾在 `AGENTS.md` 受管区块外追加过自定义路由，同步删除对应行即可。

### 6.5 与质量门禁及基座升级的兼容性
- **不干扰门禁**：安装至 `.agents/skills/`（及各工具技能目录）的第三方技能属于工具目录，不会触发 `pre-commit` 反降标误报，也不会被 `pre-push`/`ci` 误判为待测源码。
- **升级零丢失**：后续按第 0.2 节步骤升级基座时，安装器不会删除用户自行安装的第三方技能，也不会覆盖 `AGENTS.md` 受管区块之外的自定义路由规则。

---

## 7. 非 Skill 命令速查表与实时查询入口

### 7.1 全部非 Skill 终端命令速查表

下表列出除 Open-GSD / 第三方 Skill 自带命令外的所有终端命令，均可在项目根目录直接复制执行。其中 **Git 门禁类命令平时随 `git commit` / `git push` 自动触发，无需人工记忆或手敲**，仅在预检或排错时按需使用；未配置 GitHub SSH Key 或使用旧版 npm 时，选用前 3 行对应的基础命令并在末尾追加相同参数即可：

| 分类 | 什么时候用（真实触发场景） | 日常需手敲？ | 完整可执行命令 |
| --- | --- | --- | --- |
| **初始化与激活** | **新建项目或老项目首次接入**（有 SSH Key，npm 12+，按菜单选工具） | 仅首次 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit` |
| **初始化与激活** | **新建项目或老项目首次接入**（无 SSH Key 公开环境，npm 12+） | 仅首次 | `npx --yes --allow-remote=root https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz` |
| **初始化与激活** | **新建项目或老项目首次接入**（旧版 npm < 11.10） | 仅首次 | `npx --yes github:GreedyWhale/ai-dev-kit` |
| **初始化与激活** | 明确只用 Codex，进行**首次安装**或**升级到最新版** Open-GSD / 技能 / 门禁 | 首次 / 升级时 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=codex` |
| **初始化与激活** | 明确只用 Antigravity，进行**首次安装**或**升级到最新版** | 首次 / 升级时 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=antigravity` |
| **初始化与激活** | 确需在**同一仓库交替使用** Antigravity 与 Codex（自动写入 `.codex/config.toml` 去重） | 仅双工具项目 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=antigravity,codex` |
| **初始化与激活** | 只想更新本地门禁/手册，或**移动了仓库目录、换机、切换 Git worktree、卸载完旧工具**后刷新/清理去重块（不重拉远程包） | 仅环境变动时 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install` |
| **初始化与激活** | 在重要存量仓库正式接入前，**先预览会改哪些文件**确认无风险 | 按需 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=codex --dry-run` |
| **初始化与激活** | 项目**不使用 GitHub Actions**（如用 GitLab CI 或纯本地开发），不想生成 `.github/workflows/ci.yml` | 按需 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=codex --no-ci` |
| **初始化与激活** | 终端当前不在目标仓库内，想从外部路径给指定目录初始化 | 按需 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=codex --target=<目录路径>` |
| **初始化与激活** | 忘记某个 CLI 参数拼写或说明 | 按需 | `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --help` |
| **运行时卸载** | 装错了工具、双装后想退回单用 Codex，或从 Antigravity 切换走时（仅清 GSD，保留 Addy 技能） | 仅切换工具时 | `npx --yes @opengsd/gsd-core@latest --antigravity --local --uninstall` |
| **运行时卸载** | 装错了工具、双装后想退回单用 Antigravity，或从 Codex 切换走时（仅清 GSD，保留 Addy 技能） | 仅切换工具时 | `npx --yes @opengsd/gsd-core@latest --codex --local --uninstall` |
| **技能管理** | 想确认当前仓库实际装了哪些技能，或排查是否残留旧版技能 | 按需 | `npx --yes skills list` |
| **技能管理** | 找到一个第三方技能仓库，安装前先查看里面提供哪些技能名 | 仅外挂技能前 | `npx --yes skills add <owner>/<repo> --list` |
| **技能管理** | 某细分领域产出不满意（如 UI 风格、特定框架），为 Codex 外挂单个技能 | 仅外挂技能时 | `npx --yes skills add <owner>/<repo> -p -y -a codex -s <skill-name>` |
| **技能管理** | 同上，为 Antigravity 外挂单个技能（双装项目传 `-a antigravity codex`） | 仅外挂技能时 | `npx --yes skills add <owner>/<repo> -p -y -a antigravity -s <skill-name>` |
| **技能管理** | 外挂技能不好用想拔掉，或升级时终端提示有旧版残留技能需手动清理 | 仅卸载清理时 | `npx --yes skills remove <skill-name> -a '*' -y` |
| **门禁与钩子** | **换了新电脑或团队新成员 `git clone` 已有仓库后**（Git 不会自动继承钩子路径，克隆后敲 1 次即可激活；本机刚初始化过则不用敲） | 每台新设备 1 次 | `git config --local core.hooksPath .ai-dev-kit/hooks` |
| **门禁与钩子** | 改完代码准备提交前，**主动跑一遍项目配置好的测试与静态检查**（带硬超时防卡死；AI 完工前通常会自动跑，你也可随时自检） | 按需自检 | `node .ai-dev-kit/hooks/runner.mjs verify` |
| **门禁与钩子** | 刚 `git add` 完文件、**不想真的提交但想先看会不会被门禁拦下**，或排查“刚才 `git commit` 为什么失败” | 平时自动，仅预检/排错 | `node .ai-dev-kit/hooks/runner.mjs pre-commit` |
| **门禁与钩子** | **不想真的推到远端但想提前验证当前分支能否过关**，或排查“刚才 `git push` 为什么被拦” | 平时自动，仅预检/排错 | `node .ai-dev-kit/hooks/runner.mjs pre-push` |
| **门禁与钩子** | **远端 GitHub Actions CI 失败了想在本机原样复现**，或提 PR 前想提前把云端完整检查（含门禁文件完整性）在本地过一遍 | 仅排查 CI / 提 PR 前 | `node .ai-dev-kit/hooks/runner.mjs ci` |

### 7.2 Skill 命令与配置实时查询入口

| 查询对象 | 实时查询方式 | 本地文件位置 |
| --- | --- | --- |
| **Open-GSD 全部命令与参数** | 在 AI 对话中执行 `/gsd-help`（Codex 用 `$gsd-help`） | `.agents/skills/gsd-*/SKILL.md`（或 `.codex/skills/`） |
| **本项目已安装的全部技能** | 在终端执行 `npx --yes skills list` | `.agents/skills/` 与 `skills-lock.json` |
| **质量门禁子命令与配置** | 在终端执行 `node .ai-dev-kit/hooks/runner.mjs`（支持 `pre-commit` / `pre-push` / `verify` / `ci`） | `.ai-dev-kit/gates.json` |

---

## 8. 异常与按需场景处理表

| 触发条件 | 是否需用户介入 | 标准操作 / 发送给 AI 的指令 |
| --- | --- | --- |
| **Codex 建议列表出现两份同名 `$gsd-*`** | 是 | 按第 0.2 节选择退回单工具（推荐卸载 Antigravity 版）或执行 `--skip-install` 生成 `.codex/config.toml` 去重块，随后**重开 Codex 会话**。 |
| **Codex 提问选项卡片在回合结束后消失、无法点击继续** | 是 | 将 `.planning/config.json` 中 `workflow.text_mode` 设为 `true`（单次命令可加 `--text`；长期用 Codex 可在 `~/.gsd/defaults.json` 设全局默认 `text_mode: true`），改为聊天正文编号列表等待回复。 |
| **GSD 每次开新阶段默认输出英文，希望全程中文** | 按需 | 在 `~/.gsd/defaults.json` 设 `"response_language": "Simplified Chinese"`（本机所有项目与子代理全局生效，可与 `"text_mode": true` 并排写入）；仅针对单项目覆盖时，运行 `/gsd-config --advanced` 或在 `.planning/config.json` 顶层加该键（非 GSD 日常对话则配各自客户端全局规则，如 `~/.codex/AGENTS.md`）。 |
| **安装终端出现 `⚠` 并生成 `.agents/ai-dev-kit-repair.md`** | 是（仅异常时） | `读取 .agents/ai-dev-kit-repair.md，按四层架构规范补齐缺失技能并删除修复单。` |
| **存量老项目已有 Husky / Lefthook / 自定义钩子，安装器提示已跳过覆盖** | 是（仅首次接入） | 按终端提示，在项目现有 `pre-commit` / `pre-push` 钩子中分别追加一行：`node .ai-dev-kit/hooks/runner.mjs pre-commit` 与 `node .ai-dev-kit/hooks/runner.mjs pre-push`。 |
| **`git push` 或 CI 因 `verify.command` 为空被阻断** | 是 | `按 AGENTS.md 第 4 节要求，为当前技术栈配置非交互带超时测试与静态检查，并写入 .ai-dev-kit/gates.json 与 .github/workflows/ci.yml。` |
| **提交被 `pre-commit` 门禁阻断** | 是 | `提交被质量门禁阻断，请修复根本原因后重新提交，禁止跳过钩子或清空 gates.json。` |
| **某一行确有合理原因需临时豁免反降标检查（如第三方 SDK 缺类型必须写 `@ts-ignore`）** | 按需 | 在该行注释末尾追加 `gate-allow: <具体原因>`（例如 `// @ts-ignore gate-allow: 第三方 SDK 类型定义缺失`），门禁将放行该行并保留审计记录。 |
| **单次对话过长导致输出质量下降** | 是 | 开启新对话，执行 `/gsd-progress` 或当前阶段命令继续。 |
| **需增删改项目阶段** | 按需 | 在对话中执行 `/gsd-phase`。 |
