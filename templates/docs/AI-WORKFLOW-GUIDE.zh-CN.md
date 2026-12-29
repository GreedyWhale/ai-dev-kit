# AI 工程工作流操作手册

本手册覆盖 `ai-dev-kit` 从**安装初始化、日常开发到异常处理**的标准流程。使用者只需运行主线命令，无需手动管理底层配置或记忆各工程技能名称。

---

## 0. 安装与初始化

### 环境前提
- 本机已安装 `Git` 与 `Node.js`（>= 18）。

### 安装步骤
1. **在目标项目目录（空白目录或存量项目均可）执行 1 次安装命令**：
   ```bash
   npx --yes github:<owner>/ai-dev-kit
   ```
   - 默认适配 **Antigravity + Codex**；如需扩展至 Claude Code 或 Cursor，追加参数：`--tools=antigravity,codex,claude,cursor`。
   - 后续升级规则、门禁或技能时，重跑同一命令即可（保留存量项目自定义配置）。
2. **检查终端输出**：
   - 输出 `✓ ai-dev-kit 初始化完成` → 安装成功，直接进入第 1 节。
   - **仅当**终端输出 `⚠` 并提示生成 `.agents/ai-dev-kit-repair.md`（上游个别技能改名或拉取失败）→ 在 AI 对话中发送终端给出的修复指令：
     > `读取 .agents/ai-dev-kit-repair.md，按四层架构规范补齐缺失技能并删除修复单。`
3. **新设备克隆已有仓库时（仅执行 1 次）**：
   ```bash
   git config --local core.hooksPath .ai-dev-kit/hooks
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
| **主线任务（大/中型）** | 新建项目、跨会话功能、多模块改动 | Open-GSD 四步主线循环 | 4 个 GSD 主命令 |
| **常规任务（小型）** | 单次会话可完成（< 2 小时）的缺陷修复或局部修改 | 直接自然语言描述目标与验收条件 | 0 个命令 |

> 命令前缀：**Antigravity** 使用 `/`（如 `/gsd-new-project`）；**Codex** 使用 `$`（如 `$gsd-new-project`）。下文统一以 `/` 表示。

---

## 3. 主线任务标准流程

```text
[项目立项，仅 1 次]              [每个 Phase 按顺序循环]
/gsd-new-project  ──▶  /gsd-discuss-phase N  ──▶  /gsd-plan-phase N  ──▶  /gsd-execute-phase N
                                                                              │
                                                        自动按需介入 8 项 agent-skills + 尾段独立评审与验证
```

| 阶段 | 用户输入命令 | 用户动作 | 系统行为与产物 |
| --- | --- | --- | --- |
| **1. 立项** | `/gsd-new-project` | 描述产品目标并确认范围与偏好 | 在 `.planning/` 生成项目定义、配置与分阶段路线图（Phase 1..N） |
| **2. 需求对齐** | `/gsd-discuss-phase 1` | 逐项确认该阶段的实现细节与边界 | 将编号决策持久化到阶段上下文文件 |
| **3. 调研与规划** | `/gsd-plan-phase 1` | 审阅拆解后的任务计划 | 检索现有代码库与外部官方文档（`source-driven-development`），拆解为带依赖波次的原子计划 |
| **4. 实施与验收** | `/gsd-execute-phase 1` | 验收最终运行结果 | 按波次在独立子上下文实现与验证（按需介入 `incremental-implementation`、`test-driven-development`、`debugging-and-error-recovery`、`security-and-hardening`、`code-simplification`、`documentation-and-adrs`），并在阶段尾段自动运行 `gsd-code-review`（结合 `code-review-and-quality`）与 `gsd-verifier` |

### 阶段切换与上下文重置
- 完成 Phase N 后，**直接开启新对话**，输入 `/gsd-discuss-phase <N+1>` 进入下一阶段。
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

> **按需可选扩展（不默认安装）**：若中大型项目需要专门建立覆盖率棘轮（measure-and-hold）、性能/无障碍预算和带过期时间的例外台账（`CONSTRAINTS.md`），可在项目建基期按需单独安装 `constraint-driven-development`（`npx --yes skills add addyosmani/agent-skills -p -y -a antigravity codex -s constraint-driven-development`）。日常防降标底线已内置于 `.ai-dev-kit/hooks/runner.mjs`，无需额外安装。

---

## 6. 完整指令与技能清单实时查询入口

| 查询对象 | 实时查询方式 | 本地文件位置 |
| --- | --- | --- |
| **Open-GSD 全部命令与参数** | 在 AI 对话中执行 `/gsd-help`（Codex 用 `$gsd-help`） | `.agents/skills/gsd-*/SKILL.md`（或 `.codex/skills/`） |
| **本项目已安装的全部技能** | 在终端执行 `npx skills list` | `.agents/skills/` 与 `skills-lock.json` |
| **质量门禁子命令与配置** | 在终端执行 `node .ai-dev-kit/hooks/runner.mjs`（支持 `pre-commit` / `pre-push` / `verify` / `ci`） | `.ai-dev-kit/gates.json` |

---

## 7. 异常与按需场景处理表

| 触发条件 | 是否需用户介入 | 标准操作 / 发送给 AI 的指令 |
| --- | --- | --- |
| **安装终端出现 `⚠` 并生成 `.agents/ai-dev-kit-repair.md`** | 是（仅异常时） | `读取 .agents/ai-dev-kit-repair.md，按四层架构规范补齐缺失技能并删除修复单。` |
| **`git push` 或 CI 因 `verify.command` 为空被阻断** | 是 | `按 AGENTS.md 第 4 节要求，为当前技术栈配置非交互带超时测试与静态检查，并写入 .ai-dev-kit/gates.json 与 .github/workflows/ci.yml。` |
| **提交被 `pre-commit` 门禁阻断** | 是 | `提交被质量门禁阻断，请修复根本原因后重新提交，禁止跳过钩子或清空 gates.json。` |
| **单次对话过长导致输出质量下降** | 是 | 开启新对话，执行 `/gsd-progress` 或当前阶段命令继续。 |
| **需增删改项目阶段** | 按需 | 在对话中执行 `/gsd-phase`。 |
