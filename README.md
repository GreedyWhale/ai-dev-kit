# ai-dev-kit

零第三方依赖、跨平台（macOS / Windows / Linux）的命令行初始化工具，用于为新建或存量仓库一键部署跨工具 AI 研发工作流与多层次质量门禁，内置上游技能漂移检测与 AI 修复机制。

---

## 1. 安装、升级与工具切换

> **环境前提**：本机已安装 `Git` 与 `Node.js`（>= 18）。当前正式支持并端到端实测验证 **Antigravity** 与 **Codex**。

### 1.1 首次接入（新项目或老项目）

在目标项目根目录执行 1 次命令，按终端菜单选择要激活的工具（推荐单工具激活，避免重复技能与约 19 MB 冗余引擎）。按你的本机环境直接复制对应的一行：

```bash
# 情况 1：已配置 GitHub SSH Key（npm 12+，推荐）：
npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit

# 情况 2：未配置 GitHub SSH Key（公开环境，npm 12+）：
npx --yes --allow-remote=root https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz

# 情况 3：旧版 npm（< 11.10）：
npx --yes github:GreedyWhale/ai-dev-kit
```

- 也可以跳过菜单直接在末尾追加工具参数（例如 `--tools=codex`、`--tools=antigravity` 或 `--tools=antigravity,codex`）。
- **团队协作与 Git 提交说明**：`AGENTS.md`、`.ai-dev-kit/`、`.github/workflows/ci.yml`、`docs/`、`.planning/` 适合提交进 Git 共享；`.agents/` 与 `.codex/` 中的 `hooks.json` 含本机 Node 与项目绝对路径，新成员或换机克隆后在本地各自运行一次初始化与 `git config --local core.hooksPath .ai-dev-kit/hooks` 即可。

### 1.2 已有项目同步升级与工具切换

如果项目之前已用旧版 `ai-dev-kit` 初始化过（例如早期默认同时装了 Antigravity 与 Codex，导致 Codex 出现两份 `$gsd-*`），在项目根目录按目标形态执行对应步骤（**无损同步，不会覆盖已自定义的 `.ai-dev-kit/gates.json`、`.github/workflows/ci.yml` 或 `AGENTS.md` 受管区块外规则**）：

- **场景 A：今后只用 Codex（推荐，0 重复且省约 19 MB）**
  ```bash
  # 1. 卸载多余的 Antigravity 版 Open-GSD（仅清 Antigravity 引擎，保留共享的 8 项 Addy 技能）
  npx --yes @opengsd/gsd-core@latest --antigravity --local --uninstall
  # 2. 同步最新版模板、门禁与手册（想顺带升级 Codex 版 Open-GSD 与技能则把 --skip-install 换为 --tools=codex）
  npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install
  ```
  完成后**重开一个 Codex 会话**即可生效。

- **场景 B：今后只用 Antigravity**
  ```bash
  # 1. 卸载多余的 Codex 版 Open-GSD
  npx --yes @opengsd/gsd-core@latest --codex --local --uninstall
  # 2. 同步最新版模板与门禁（想顺带升级 Antigravity 版 Open-GSD 与技能则把 --skip-install 换为 --tools=antigravity）
  npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install
  ```

- **场景 C：必须同时保留 Antigravity + Codex（双工具混用）**
  ```bash
  # 无需卸载，直接同步即可自动在 .codex/config.toml 写入去重区块屏蔽重复的 .agents/skills/gsd-*
  npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install
  ```
  完成后**重开 Codex 会话**即可消除重复列表（换机、移动目录或切换 Git worktree 后重跑此命令可刷新路径）。

### 1.3 其他常用参数

```bash
# 预览执行步骤，不修改任何文件：
npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=codex --dry-run

# 跳过生成 .github/workflows/ci.yml（非 GitHub Actions 项目）：
npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --tools=codex --no-ci
```

---

## 2. 安装产物与核心机制

- **工作流与技能层**：本地安装 Open-GSD（`standard` 档位，完整包含主线循环、状态管理与阶段尾段 `gsd-code-review` 入口）及精选 8 项低冲突 `addyosmani/agent-skills` 执行/质量技能。
- **统一规则契约**：写入或无损升级根目录 `AGENTS.md`（使用 `<!-- ai-dev-kit:start/end -->` 受管区块，内化 Karpathy 行为准则、4 条 GSD-技能冲突仲裁条款与单一验证契约，保留存量项目自定义规则）。
- **上游漂移容错**：安装前实时探测上游可用技能列表。若个别技能改名或移除，脚本会完成其余有效组件的安装，并在 `.agents/ai-dev-kit-repair.md` 生成包含缺失意图、上游最新清单与架构规范的修复单，供 AI 自动补齐。
- **五层跨语言质量门禁**（零 `package.json` 依赖污染，兼容老项目已有 Hooks 与 CI）：
  - `pre-commit`（< 3s，近零误报暂存区检查）：防删除门禁文件或清空 `verify.command`、密钥与 `.env` 拦截、缓存垃圾与 >5MB 大文件拦截、根目录新增临时文档拦截、新增行反降标检查（含 `@ts-ignore` / `eslint-disable` / `# noqa` / `.skip()` / `istanbul|c8 ignore` / `Stryker disable` / `nosemgrep` / `gitleaks:allow`），以及孤立删测试文件的非阻塞提醒。
  - `pre-push`、`verify` 与单一验证契约 `.ai-dev-kit/gates.json`：仓库已有源码但 `verify.command` 为空时直接阻断；配置后统一施加跨平台硬超时与进程树终止。
  - `.gitignore` 基线无损合并与 `.github/workflows/ci.yml` 云端兜底模板。
  - 新设备克隆仓库后激活本地钩子：`git config --local core.hooksPath .ai-dev-kit/hooks`。
- **工作流操作手册**：自动同步至目标项目的 `docs/AI-WORKFLOW-GUIDE.zh-CN.md`（模板见 [templates/docs/AI-WORKFLOW-GUIDE.zh-CN.md](./templates/docs/AI-WORKFLOW-GUIDE.zh-CN.md)）。

---

## 3. 非 Skill 命令速查表

下表汇总除 Open-GSD / 第三方 Skill 自带斜杠命令之外的全部终端命令（均可直接复制执行）。**Git 门禁命令平时随 `git commit` / `git push` 自动触发，仅在预检或排查故障时手动执行**；若本机未配置 GitHub SSH Key，请使用下方“无 SSH Key”完整命令并在末尾追加对应参数：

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
| **技能管理** | 某细分领域产出不满意（如 UI 风格、特定框架），按需外挂单个技能（按需改 `-a` 为 `codex` / `antigravity`） | 仅外挂技能时 | `npx --yes skills add <owner>/<repo> -p -y -a codex -s <skill-name>` |
| **技能管理** | 外挂技能不好用想拔掉，或升级时终端提示有旧版残留技能需手动清理 | 仅卸载清理时 | `npx --yes skills remove <skill-name> -a '*' -y` |
| **门禁与钩子** | **换了新电脑或团队新成员 `git clone` 已有仓库后**（Git 不会自动继承钩子路径，克隆后敲 1 次即可激活；本机刚初始化过则不用敲） | 每台新设备 1 次 | `git config --local core.hooksPath .ai-dev-kit/hooks` |
| **门禁与钩子** | 改完代码准备提交前，**主动跑一遍项目配置好的测试与静态检查**（带硬超时防卡死；AI 完工前通常会自动跑，你也可随时自检） | 按需自检 | `node .ai-dev-kit/hooks/runner.mjs verify` |
| **门禁与钩子** | 刚 `git add` 完文件、**不想真的提交但想先看会不会被门禁拦下**，或排查“刚才 `git commit` 为什么失败” | 平时自动，仅预检/排错 | `node .ai-dev-kit/hooks/runner.mjs pre-commit` |
| **门禁与钩子** | **不想真的推到远端但想提前验证当前分支能否过关**，或排查“刚才 `git push` 为什么被拦” | 平时自动，仅预检/排错 | `node .ai-dev-kit/hooks/runner.mjs pre-push` |
| **门禁与钩子** | **远端 GitHub Actions CI 失败了想在本机原样复现**，或提 PR 前想提前把云端完整检查（含门禁文件完整性）在本地过一遍 | 仅排查 CI / 提 PR 前 | `node .ai-dev-kit/hooks/runner.mjs ci` |
| **工具包维护** | 维护 `ai-dev-kit` 本身时，**定期核查上游技能仓库是否改名/下架/上新**（普通业务项目用不到） | 仅维护者 | `node bin/init.mjs --check-upstream` |
| **工具包维护** | 修改了 `ai-dev-kit` 安装器或门禁脚本后，**发版前跑全量回归测试验证没改坏**（普通业务项目用不到） | 仅维护者 | `npm test` |

---

## 4. 仓库维护（不依赖历史对话）

1. 巡检上游仓库技能变更（改名、下架、新增）：
   ```bash
   node bin/init.mjs --check-upstream
   ```
2. 架构边界与筛选准则见 [DESIGN.md](./DESIGN.md)，上游源与技能清单集中声明在 [kit-manifest.json](./kit-manifest.json)（`bin/init.mjs` 中无硬编码技能名）。
3. 在任意新会话中打开本仓库，要求 AI 阅读 `DESIGN.md`、`kit-manifest.json` 并结合 `--check-upstream` 输出更新清单即可完成维护迭代。
