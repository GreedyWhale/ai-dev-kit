# ai-dev-kit

零第三方依赖、跨平台（macOS / Windows / Linux）的命令行初始化工具，用于为新建或存量仓库一键部署跨工具 AI 研发工作流与多层次质量门禁，内置上游技能漂移检测与 AI 修复机制。

---

## 1. 安装与升级

在目标项目根目录直接执行（推荐归档包地址，兼容 npm 10 / 11 / 12，无需配置 GitHub SSH，且不会触发 npm 12+ 的 `EALLOWGIT` 拦截）：

```bash
npx --yes https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz
```

> 若使用 `github:` 简写且本机为 npm 12+（默认 `allow-git=none`），需附加 `--allow-git=root`（或 `--allow-git=all`）：
> `npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit`

### 常用参数

```bash
# 默认适配 Antigravity 与 Codex；按需扩展其他运行时：
npx --yes https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz --tools=antigravity,codex,claude,cursor

# 预览执行步骤，不修改文件：
npx --yes https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz --dry-run

# 跳过远程拉取，仅同步本地模板与质量门禁：
npx --yes https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz --skip-install

# 跳过生成 .github/workflows/ci.yml：
npx --yes https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz --no-ci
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

## 3. 仓库维护（不依赖历史对话）

1. 巡检上游仓库技能变更（改名、下架、新增）：
   ```bash
   node bin/init.mjs --check-upstream
   ```
2. 架构边界与筛选准则见 [DESIGN.md](./DESIGN.md)，上游源与技能清单集中声明在 [kit-manifest.json](./kit-manifest.json)（`bin/init.mjs` 中无硬编码技能名）。
3. 在任意新会话中打开本仓库，要求 AI 阅读 `DESIGN.md`、`kit-manifest.json` 并结合 `--check-upstream` 输出更新清单即可完成维护迭代。
