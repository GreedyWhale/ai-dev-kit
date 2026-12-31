#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_ROOT = path.resolve(__dirname, "..");

const MANAGED_START = "<!-- ai-dev-kit:start -->";
const MANAGED_END = "<!-- ai-dev-kit:end -->";
const GITIGNORE_START = "# ai-dev-kit:gitignore:start";
const GITIGNORE_END = "# ai-dev-kit:gitignore:end";
const CODEX_DEDUP_START = "# ai-dev-kit:codex-dedup:start";
const CODEX_DEDUP_END = "# ai-dev-kit:codex-dedup:end";
const ANSI_RE = /\x1B\[[0-9;?]*[ -/]*[@-~]/g;

function stripAnsi(str) {
  return String(str || "").replace(ANSI_RE, "");
}

function loadManifest(manifestPath) {
  const resolved = manifestPath
    ? path.resolve(manifestPath)
    : path.join(PKG_ROOT, "kit-manifest.json");
  const raw = fs.readFileSync(resolved, "utf8");
  return { manifest: JSON.parse(raw), manifestPath: resolved };
}

function printHelp(manifest) {
  const toolList = Object.keys(manifest.supportedTools).join(", ");
  console.log(`
ai-dev-kit — 跨工具 AI 研发工作流与质量门禁初始化工具（含上游漂移检测与自愈诊断）

用法 (Usage):
  # npm 12+ 推荐（默认 allow-git=none / allow-remote=none）：
  npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit [options]
  # 无 SSH Key 的公开环境可用归档包地址：
  npx --yes --allow-remote=root https://github.com/GreedyWhale/ai-dev-kit/archive/refs/heads/main.tar.gz [options]
  # 旧版 npm (< 11.10) 去掉 --allow-git=root 即可：
  npx --yes github:GreedyWhale/ai-dev-kit [options]

选项 (Options):
  --tools=<list>     显式指定要激活的 AI 工具，逗号分隔（推荐单工具激活，如 --tools=codex 或 --tools=antigravity）
                     交互终端省略此参数时将弹出一步菜单供选择；非交互终端（不含 --skip-install）需显式传入
                     可选值: ${toolList}（双装 antigravity,codex 时自动写入 .codex/config.toml 去重）
  --target=<dir>     目标项目目录（默认: 当前工作目录）
  --check-upstream   维护者巡检模式：核对所有上游仓库技能是否改名/下架/上新，不修改任何文件
  --manifest=<path>  指定自定义 kit-manifest.json（用于测试或定制变体）
  --dry-run          仅预览操作，不修改任何文件
  --skip-install     跳过远程拉取，仅写入/升级本地模板、门禁与 Codex 去重配置
  --no-ci            不生成 .github/workflows/ci.yml 模板
  -h, --help         显示本帮助信息
`);
}

function parseArgs(argv, manifest) {
  const opts = {
    tools: null,
    toolsExplicit: false,
    target: process.cwd(),
    dryRun: false,
    skipInstall: false,
    noCi: false,
    checkUpstream: false,
    manifestPath: null,
    help: false,
  };

  for (const arg of argv) {
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--skip-install") {
      opts.skipInstall = true;
    } else if (arg === "--no-ci") {
      opts.noCi = true;
    } else if (arg === "--check-upstream") {
      opts.checkUpstream = true;
    } else if (arg.startsWith("--manifest=")) {
      opts.manifestPath = arg.slice("--manifest=".length).trim();
    } else if (arg.startsWith("--tools=")) {
      const raw = arg.slice("--tools=".length).trim();
      const parsed = raw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (parsed.length === 0) {
        throw new Error(`--tools 不能为空，可选值: ${Object.keys(manifest.supportedTools).join(", ")}`);
      }
      for (const tool of parsed) {
        if (!manifest.supportedTools[tool]) {
          throw new Error(
            `不支持的工具 "${tool}"，可选值: ${Object.keys(manifest.supportedTools).join(", ")}`,
          );
        }
      }
      opts.tools = [...new Set(parsed)];
      opts.toolsExplicit = true;
    } else if (arg.startsWith("--target=")) {
      opts.target = path.resolve(arg.slice("--target=".length).trim());
    } else {
      throw new Error(`未知参数: ${arg}（运行 --help 查看可用参数）`);
    }
  }
  return opts;
}

function detectInstalledGsdTools(targetDir, manifest) {
  const installed = new Set();
  if (!fs.existsSync(targetDir)) return installed;
  for (const [toolKey, cfg] of Object.entries(manifest.supportedTools || {})) {
    const gsdDir = cfg.gsdDir;
    if (!gsdDir) continue;
    if (fs.existsSync(path.join(targetDir, gsdDir, "gsd-core"))) {
      installed.add(toolKey);
    }
  }
  return installed;
}

async function resolveSelectedTools(opts, manifest) {
  if (opts.toolsExplicit && Array.isArray(opts.tools) && opts.tools.length > 0) {
    return opts.tools;
  }
  if (opts.skipInstall) {
    return [];
  }

  const isInteractive =
    (process.stdin.isTTY && process.stdout.isTTY) ||
    process.env.AI_DEV_KIT_INTERACTIVE_TEST === "1";

  if (!isInteractive) {
    const toolKeys = Object.keys(manifest.supportedTools || {});
    throw new Error(
      `非交互终端下请通过 --tools=<tool> 显式指定要激活的 AI 工具（可选值: ${toolKeys.join(", ")}）。` +
        `\n示例：单工具激活 --tools=codex 或 --tools=antigravity；同仓库双工具混用 --tools=antigravity,codex。`,
    );
  }

  const installed = detectInstalledGsdTools(opts.target, manifest);
  const supported = manifest.supportedTools || {};
  const menuItems = [];
  for (const [key, cfg] of Object.entries(supported)) {
    const label = cfg.label || key;
    const tag = installed.has(key) ? " [已检测到现有安装]" : "";
    const rec = key === "antigravity" || key === "codex" ? "（推荐单工具激活）" : "";
    menuItems.push({
      tools: [key],
      display: `${label}${rec}${tag}`,
    });
  }
  if (supported.antigravity && supported.codex) {
    menuItems.push({
      tools: ["antigravity", "codex"],
      display: "Antigravity + Codex（同仓库混用，将自动写入 .codex/config.toml 去重）",
    });
  }

  console.log("\n请选择当前项目要激活的 AI 工具（输入编号，回车默认 1）：");
  menuItems.forEach((item, idx) => {
    console.log(`  ${idx + 1}) ${item.display}`);
  });

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = (await rl.question(`请输入编号 [1-${menuItems.length}] (默认 1): `)).trim();
    if (answer === "") {
      return menuItems[0].tools;
    }
    const index = Number.parseInt(answer, 10);
    if (!Number.isInteger(index) || String(index) !== answer || index < 1 || index > menuItems.length) {
      throw new Error(`无效选项 "${answer}"，请输入 1 到 ${menuItems.length} 之间的整数编号。`);
    }
    return menuItems[index - 1].tools;
  } finally {
    rl.close();
  }
}

function listGsdSkillMdPaths(targetDir, relSkillsDir) {
  const skillsRoot = path.join(targetDir, relSkillsDir);
  if (!fs.existsSync(skillsRoot)) return [];
  const repoReal = fs.realpathSync(targetDir);
  const results = [];
  let entries;
  try {
    entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (!entry.name.startsWith("gsd-")) continue;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const skillMd = path.join(skillsRoot, entry.name, "SKILL.md");
    if (!fs.existsSync(skillMd)) continue;
    try {
      const realSkillMd = fs.realpathSync(skillMd);
      if (isStrictlyInside(repoReal, realSkillMd)) {
        results.push(realSkillMd);
      }
    } catch {
      // Ignore broken links
    }
  }
  results.sort();
  return results;
}

function stripManagedBlock(content, startMarker, endMarker) {
  const startIdx = content.indexOf(startMarker);
  const endIdx = content.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { changed: false, content };
  }
  const before = content.slice(0, startIdx).replace(/\n+$/, "");
  const after = content.slice(endIdx + endMarker.length).replace(/^\n+/, "");
  let combined = "";
  if (before && after) {
    combined = `${before}\n\n${after}\n`;
  } else if (before) {
    combined = `${before}\n`;
  } else if (after) {
    combined = `${after}\n`;
  }
  return { changed: true, content: combined };
}

function syncCodexSkillDedup(targetDir, dryRun) {
  if (!fs.existsSync(targetDir)) return { mode: "noop", count: 0 };

  const codexDir = path.join(targetDir, ".codex");
  const configTomlPath = path.join(codexDir, "config.toml");
  const agentGsdSkillMds = listGsdSkillMdPaths(targetDir, path.join(".agents", "skills"));
  const codexGsdSkillMds = listGsdSkillMdPaths(targetDir, path.join(".codex", "skills"));

  // Both Antigravity (.agents/skills/gsd-*) and Codex (.codex/skills/gsd-*) exist -> write/update dedup block
  if (agentGsdSkillMds.length > 0 && codexGsdSkillMds.length > 0) {
    const lines = [
      "# 避免同时安装 Antigravity 与 Codex 时，Codex 重复列出 .agents/skills/gsd-*。",
      "# 注：Codex 要求 [[skills.config]].path 为本机绝对路径；仓库移动、换机或切换 worktree 后重跑以下命令刷新：",
      "#   npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install",
    ];
    for (const absPath of agentGsdSkillMds) {
      lines.push("[[skills.config]]");
      lines.push(`path = ${JSON.stringify(absPath)}`);
      lines.push("enabled = false");
    }
    const blockBody = lines.join("\n");
    upsertHashManagedFile(
      targetDir,
      configTomlPath,
      blockBody,
      CODEX_DEDUP_START,
      CODEX_DEDUP_END,
      dryRun,
    );
    console.log(
      `  ✓ 已在 .codex/config.toml 同步 Codex 去重规则（屏蔽 ${agentGsdSkillMds.length} 项 .agents/skills/gsd-*）`,
    );
    return { mode: "deduped", count: agentGsdSkillMds.length };
  }

  // No longer dual-installed -> remove obsolete managed dedup block if present
  if (pathExistsIncludingSymlink(configTomlPath)) {
    const stat = fs.lstatSync(configTomlPath);
    if (stat.isSymbolicLink()) {
      // Only block if it actually contains our managed marker (avoid breaking unrelated symlinked configs)
      let raw = "";
      try {
        raw = fs.readFileSync(configTomlPath, "utf8");
      } catch {
        return { mode: "noop", count: 0 };
      }
      if (raw.includes(CODEX_DEDUP_START) && raw.includes(CODEX_DEDUP_END)) {
        assertSafeWriteTarget(targetDir, configTomlPath);
      }
      return { mode: "noop", count: 0 };
    }
    const existing = fs.readFileSync(configTomlPath, "utf8");
    const stripped = stripManagedBlock(existing, CODEX_DEDUP_START, CODEX_DEDUP_END);
    if (stripped.changed) {
      console.log("\n✓ 检测到当前已无双装冲突，自动清理 .codex/config.toml 中的去重区块");
      if (!dryRun) {
        safeWriteFile(targetDir, configTomlPath, stripped.content);
      }
      return { mode: "cleaned", count: 0 };
    }
  }

  return { mode: "noop", count: 0 };
}

function runCmd(cmd, args, cwd, dryRun, label, { capture = false, allowFail = false } = {}) {
  const printable = `${cmd} ${args.join(" ")}`;
  console.log(`\n▶ ${label}`);
  console.log(`  $ ${printable}`);
  if (dryRun) {
    console.log("  [dry-run] 跳过实际执行");
    return { ok: true, status: 0, stdout: "", stderr: "" };
  }
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  const ok = !result.error && result.status === 0;
  if (!ok && !allowFail) {
    const errMsg = result.error ? result.error.message : `退出码 ${result.status}`;
    throw new Error(`命令执行失败（${errMsg}）：${printable}`);
  }
  return {
    ok,
    status: result.status ?? 1,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    error: result.error ? result.error.message : "",
  };
}

function parseSkillsListOutput(rawText) {
  const clean = stripAnsi(rawText);
  const lines = clean.split(/\r?\n/);
  const names = [];
  let inAvailable = false;

  for (const line of lines) {
    if (line.includes("Available Skills")) {
      inAvailable = true;
      continue;
    }
    if (inAvailable) {
      if (line.includes("Use --skill")) break;
      const m = line.match(/^[│|]\s{4}([a-z0-9][a-z0-9-]*)\s*$/);
      if (m) {
        names.push(m[1]);
      }
    }
  }

  // Fallback for single-skill repos where `skills add --list` prints `Skill: <name>`
  if (names.length === 0) {
    for (const line of lines) {
      const m = line.match(/Skill:\s+([a-z0-9][a-z0-9-]*)/);
      if (m) names.push(m[1]);
    }
  }

  return [...new Set(names)];
}

function probeUpstreamSkills(repo, cwd) {
  const res = runCmd(
    "npx",
    ["--yes", "skills", "add", repo, "--list", "--no-telemetry"],
    cwd,
    false,
    `探活上游技能仓库清单: ${repo}`,
    { capture: true, allowFail: true },
  );
  const combined = `${res.stdout}\n${res.stderr}`;
  if (!res.ok) {
    return {
      ok: false,
      available: [],
      error: res.error || combined.trim().slice(-600),
    };
  }
  const available = parseSkillsListOutput(combined);
  if (available.length === 0) {
    return {
      ok: false,
      available: [],
      error: "无法从 `skills add --list` 输出中解析技能列表（上游 CLI 输出格式可能已变化）。",
    };
  }
  return { ok: true, available, error: "" };
}

function ensureGitRepo(targetDir, dryRun) {
  const gitDir = path.join(targetDir, ".git");
  if (fs.existsSync(gitDir)) {
    console.log("\n✓ 检测到已有 Git 仓库，保持原仓库状态不变。");
    return "existing";
  }
  runCmd("git", ["init"], targetDir, dryRun, "初始化独立 Git 仓库");
  runCmd("git", ["branch", "-M", "main"], targetDir, dryRun, "设置默认分支为 main");
  return "created";
}

function assertSafeWriteTarget(targetDir, filePath) {
  const repoReal = fs.realpathSync(targetDir);
  if (pathExistsIncludingSymlink(filePath)) {
    const stat = fs.lstatSync(filePath);
    if (stat.isSymbolicLink()) {
      throw new Error(`安全保护：拒绝向符号链接目标写入 (${filePath})，请改为普通文件后重试。`);
    }
    const fileReal = fs.realpathSync(filePath);
    if (!isStrictlyInside(repoReal, fileReal)) {
      throw new Error(`安全保护：写入目标解析到仓库外部 (${fileReal})，已中止。`);
    }
    return;
  }

  let cursor = path.dirname(filePath);
  while (cursor && cursor !== path.dirname(cursor) && !fs.existsSync(cursor)) {
    cursor = path.dirname(cursor);
  }
  if (cursor && fs.existsSync(cursor)) {
    const ancestorReal = fs.realpathSync(cursor);
    if (ancestorReal !== repoReal && !isStrictlyInside(repoReal, ancestorReal)) {
      throw new Error(`安全保护：目标父目录解析到仓库外部 (${ancestorReal})，拒绝跨仓库写入。`);
    }
  }
}

function safeWriteFile(targetDir, filePath, content) {
  assertSafeWriteTarget(targetDir, filePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  // Re-verify after mkdir in case intermediate dirs existed as symlinks
  assertSafeWriteTarget(targetDir, filePath);
  fs.writeFileSync(filePath, content, "utf8");
}

function safeCopyFile(targetDir, srcPath, dstPath, mode = null) {
  assertSafeWriteTarget(targetDir, dstPath);
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  assertSafeWriteTarget(targetDir, dstPath);
  fs.copyFileSync(srcPath, dstPath);
  if (mode !== null) {
    fs.chmodSync(dstPath, mode);
  }
}

function upsertManagedFile(targetDir, filePath, managedContent, dryRun) {
  const block = `${MANAGED_START}\n${managedContent.trim()}\n${MANAGED_END}\n`;

  if (!pathExistsIncludingSymlink(filePath)) {
    console.log(`\n✓ 创建 ${path.basename(filePath)}`);
    if (!dryRun) {
      safeWriteFile(targetDir, filePath, block);
    }
    return "created";
  }

  if (!dryRun) assertSafeWriteTarget(targetDir, filePath);
  const existing = fs.readFileSync(filePath, "utf8");
  const startIdx = existing.indexOf(MANAGED_START);
  const endIdx = existing.indexOf(MANAGED_END);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + MANAGED_END.length);
    const updated = `${before}${block.trimEnd()}${after}`;
    console.log(`\n✓ 升级 ${path.basename(filePath)} 中的受管区块（保留你的自定义内容）`);
    if (!dryRun) {
      safeWriteFile(targetDir, filePath, updated);
    }
    return "upgraded";
  }

  const separator = existing.endsWith("\n") ? "\n" : "\n\n";
  const merged = `${existing}${separator}${block}`;
  console.log(`\n✓ 在已有 ${path.basename(filePath)} 末尾安全追加受管区块（原内容完整保留）`);
  if (!dryRun) {
    safeWriteFile(targetDir, filePath, merged);
  }
  return "appended";
}

function upsertHashManagedFile(targetDir, filePath, managedContent, startMarker, endMarker, dryRun) {
  const block = `${startMarker}\n${managedContent.trim()}\n${endMarker}\n`;
  if (!pathExistsIncludingSymlink(filePath)) {
    console.log(`\n✓ 创建 ${path.basename(filePath)}`);
    if (!dryRun) safeWriteFile(targetDir, filePath, block);
    return "created";
  }
  if (!dryRun) assertSafeWriteTarget(targetDir, filePath);
  const existing = fs.readFileSync(filePath, "utf8");
  const startIdx = existing.indexOf(startMarker);
  const endIdx = existing.indexOf(endMarker);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + endMarker.length);
    console.log(`\n✓ 升级 ${path.basename(filePath)} 中的受管基线（保留你的自定义条目）`);
    if (!dryRun) safeWriteFile(targetDir, filePath, `${before}${block.trimEnd()}${after}`);
    return "upgraded";
  }
  const sep = existing.endsWith("\n") ? "\n" : "\n\n";
  console.log(`\n✓ 在已有 ${path.basename(filePath)} 末尾安全追加基线条目（原内容完整保留）`);
  if (!dryRun) safeWriteFile(targetDir, filePath, `${existing}${sep}${block}`);
  return "appended";
}

function pathExistsIncludingSymlink(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function isStrictlyInside(rootReal, candidateReal) {
  const rel = path.relative(rootReal, candidateReal);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function getAllToolSkillDirs(manifest) {
  const dirs = new Set([".agents/skills"]);
  for (const toolCfg of Object.values(manifest.supportedTools || {})) {
    if (toolCfg.skillDir) dirs.add(toolCfg.skillDir);
  }
  return [...dirs];
}

// Non-destructive upgrade check: NEVER deletes user files or modifies skills-lock.json.
// Detects retired v0.1 skills and prints a copy-pasteable cleanup hint instead.
function detectRetiredSkills(targetDir, manifest) {
  const retired = manifest.retiredSkills || [];
  if (retired.length === 0 || !fs.existsSync(targetDir)) return [];

  const skillDirs = getAllToolSkillDirs(manifest);
  const lockPath = path.join(targetDir, "skills-lock.json");
  let lockSkills = {};
  if (fs.existsSync(lockPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(lockPath, "utf8"));
      if (parsed && typeof parsed.skills === "object" && parsed.skills !== null) {
        lockSkills = parsed.skills;
      }
    } catch {
      // Ignore malformed lockfile in read-only detection
    }
  }

  const found = [];
  for (const entry of retired) {
    if (!entry?.name) continue;
    const locations = [];
    for (const relDir of skillDirs) {
      const fullPath = path.join(targetDir, relDir, entry.name);
      if (pathExistsIncludingSymlink(fullPath)) {
        locations.push(`${relDir}/${entry.name}`);
      }
    }
    const lockEntry = lockSkills[entry.name];
    if (lockEntry && (!entry.source || lockEntry.source === entry.source)) {
      locations.push("skills-lock.json");
    }
    if (locations.length > 0) {
      found.push({
        name: entry.name,
        locations,
        reason: entry.reason || "已移出默认技能包",
        optionalReinstall: Boolean(entry.optionalReinstall),
      });
    }
  }

  if (found.length > 0) {
    console.warn(
      `\n⚠ 检测到 ${found.length} 项旧版已移出默认包的技能（为防误删本地自定义技能，安装器不会自动删除文件）：`,
    );
    for (const item of found) {
      const optNote = item.optionalReinstall ? " [如为按需主动安装可忽略]" : "";
      console.warn(`  - ${item.name}（位于: ${item.locations.join(", ")}）— ${item.reason}${optNote}`);
    }
    const removeList = found.map((f) => f.name).join(" ");
    console.warn("  如确认均为旧版残留，可手动执行以下清理命令（或只删除对应旧目录）：");
    console.warn(`    npx --yes skills remove ${removeList} -a '*' -y`);
  }
  return found;
}

function installQualityGates(targetDir, { dryRun, noCi }) {
  const gatesDir = path.join(targetDir, ".ai-dev-kit");
  const hooksDir = path.join(gatesDir, "hooks");
  const tplGatesDir = path.join(PKG_ROOT, "templates", "gates");

  console.log("\n▶ 部署零依赖跨平台五层质量门禁 (.ai-dev-kit/hooks + gates.json + CI)");
  if (!dryRun) {
    for (const hookFile of ["runner.mjs", "pre-commit", "pre-push"]) {
      const src = path.join(tplGatesDir, "hooks", hookFile);
      const dst = path.join(hooksDir, hookFile);
      safeCopyFile(targetDir, src, dst, 0o755);
    }
  }
  console.log("  ✓ 已同步 .ai-dev-kit/hooks/{runner.mjs, pre-commit, pre-push}");

  const gatesJsonDst = path.join(gatesDir, "gates.json");
  if (!pathExistsIncludingSymlink(gatesJsonDst)) {
    if (!dryRun) {
      safeCopyFile(targetDir, path.join(tplGatesDir, "gates.json"), gatesJsonDst);
    }
    console.log("  ✓ 已创建单一验证契约 .ai-dev-kit/gates.json");
  } else {
    console.log("  ✓ 保留已有 .ai-dev-kit/gates.json（不覆盖项目自定义验证命令）");
  }

  // 安全补齐 .gitignore 基线，把密钥和缓存垃圾挡在 git add 之前
  const gitignoreBaseline = fs.readFileSync(
    path.join(PKG_ROOT, "templates", "gitignore-baseline.txt"),
    "utf8",
  );
  upsertHashManagedFile(
    targetDir,
    path.join(targetDir, ".gitignore"),
    gitignoreBaseline,
    GITIGNORE_START,
    GITIGNORE_END,
    dryRun,
  );

  // 生成零手改 GitHub Actions CI 模板（不覆盖已有 CI）
  if (!noCi) {
    const ciDst = path.join(targetDir, ".github", "workflows", "ci.yml");
    if (!pathExistsIncludingSymlink(ciDst)) {
      if (!dryRun) {
        safeCopyFile(targetDir, path.join(PKG_ROOT, "templates", "ci", "ci.yml"), ciDst);
      }
      console.log("  ✓ 已创建云端兜底门禁模板 .github/workflows/ci.yml");
    } else {
      console.log("  ✓ 保留已有 .github/workflows/ci.yml（未覆盖项目原有 CI）");
    }
  }

  // 安全激活 Git core.hooksPath（绝不强覆盖老项目已有的 Husky / Lefthook / 自定义 hooks）
  const existingHooksPathRes = spawnSync(
    "git",
    ["config", "--local", "--get", "core.hooksPath"],
    { cwd: targetDir, encoding: "utf8" },
  );
  const existingHooksPath = (existingHooksPathRes.stdout || "").trim();
  const legacyPreCommitRes = spawnSync(
    "git",
    ["rev-parse", "--git-path", "hooks/pre-commit"],
    { cwd: targetDir, encoding: "utf8" },
  );
  const legacyPreCommitRel = (legacyPreCommitRes.stdout || "").trim();
  const legacyPreCommit = legacyPreCommitRel
    ? path.resolve(targetDir, legacyPreCommitRel)
    : path.join(targetDir, ".git", "hooks", "pre-commit");
  const hasLegacyHook =
    fs.existsSync(legacyPreCommit) && !legacyPreCommit.endsWith(".sample");

  if (existingHooksPath && existingHooksPath !== ".ai-dev-kit/hooks") {
    console.warn(
      `  ⚠ 检测到老项目已使用自定义 core.hooksPath (${existingHooksPath})，已跳过覆盖。`,
    );
    console.warn(
      '    可在现有 pre-commit / pre-push 钩子中追加: node .ai-dev-kit/hooks/runner.mjs pre-commit',
    );
    return;
  }

  if (!existingHooksPath && hasLegacyHook) {
    console.warn(
      "  ⚠ 检测到老项目已存在自定义 .git/hooks/pre-commit，已跳过覆盖。",
    );
    console.warn(
      '    可在现有钩子中追加: node .ai-dev-kit/hooks/runner.mjs pre-commit',
    );
    return;
  }

  runCmd(
    "git",
    ["config", "--local", "core.hooksPath", ".ai-dev-kit/hooks"],
    targetDir,
    dryRun,
    "激活本地 Git 质量门禁 (core.hooksPath -> .ai-dev-kit/hooks)",
  );
}

function writeRepairReport(targetDir, issues, manifest, dryRun) {
  const designDoc = fs.readFileSync(path.join(PKG_ROOT, "DESIGN.md"), "utf8");
  const repairDir = path.join(targetDir, ".agents");
  const repairPath = path.join(repairDir, "ai-dev-kit-repair.md");

  const sections = [
    "# ai-dev-kit 安装诊断与修复单",
    "",
    `> 生成时间: ${new Date().toISOString()}`,
    "> 位置: `.agents/ai-dev-kit-repair.md`（修复完成后由 AI 助手删除）。",
    "",
    "## 1. 检测到的异常与上游变更",
    "",
  ];

  for (const issue of issues) {
    sections.push(`### [${issue.layer}] ${issue.title}`);
    sections.push(`- **目标意图**: ${issue.intent}`);
    if (issue.missingSkills?.length) {
      sections.push("- **缺失或已改名的技能**:");
      for (const s of issue.missingSkills) {
        sections.push(`  - \`${s.name}\`（原意图：${s.intent}）`);
      }
    }
    if (issue.availableSkills?.length) {
      sections.push(
        `- **上游当前真实可用技能清单（共 ${issue.availableSkills.length} 项）**: ${issue.availableSkills
          .map((n) => `\`${n}\``)
          .join(", ")}`,
      );
    }
    if (issue.excludeIntents?.length) {
      sections.push("- **筛选排除红线（切勿误装）**:");
      for (const ex of issue.excludeIntents) {
        sections.push(`  - ${ex}`);
      }
    }
    if (issue.detail) {
      sections.push(`- **错误详情**: ${issue.detail}`);
    }
    sections.push("");
  }

  sections.push(
    "## 2. AI 助手修复执行步骤",
    "",
    "依据下方《架构设计与维护规范》完成修复：",
    "1. 个别技能改名或拆分：对照原意图与上游实时可用清单，匹配等效技能名并执行 `npx --yes skills add <repo> -p -y -a <tools> -s <name>` 补装。",
    "2. 整个上游包不可用：按四层架构职责检索等效开源替代品或落盘替代规则，禁止引入与第 1 层冲突的第二套规划系统。",
    "3. 修复完成后确认根目录无新增临时文档，并删除 `.agents/ai-dev-kit-repair.md`。",
    "",
    "---",
    "",
    "## 3. 附：ai-dev-kit 架构设计与维护规范",
    "",
    designDoc,
  );

  if (!dryRun) {
    safeWriteFile(targetDir, repairPath, sections.join("\n"));
  }
  return repairPath;
}

function runCheckUpstream(manifest) {
  console.log("========================================");
  console.log("  ai-dev-kit 上游漂移巡检 (--check-upstream)");
  console.log("========================================");

  let hasDrift = false;
  for (const pack of manifest.skillPacks) {
    const probe = probeUpstreamSkills(pack.repo, PKG_ROOT);
    if (!probe.ok) {
      hasDrift = true;
      console.error(`\n✗ [${pack.id}] 无法探测 ${pack.repo}: ${probe.error}`);
      continue;
    }

    const availableSet = new Set(probe.available);
    const configuredNames = new Set(pack.skills.map((s) => s.name));
    const missing = pack.skills.filter((s) => !availableSet.has(s.name));
    const added = probe.available.filter((n) => !configuredNames.has(n));

    if (missing.length === 0) {
      console.log(
        `\n✓ [${pack.id}] ${pack.repo}: 清单内 ${pack.skills.length} 项技能全部在线有效（上游共 ${probe.available.length} 项）。`,
      );
    } else {
      hasDrift = true;
      console.error(`\n⚠ [${pack.id}] ${pack.repo}: 发现 ${missing.length} 项已改名或下架！`);
      for (const m of missing) {
        console.error(`    - 缺失: ${m.name}（原意图: ${m.intent}）`);
      }
    }

    if (added.length > 0 && pack.mode === "selected") {
      console.log(`  ℹ 上游存在未选入的 ${added.length} 项技能（含刻意排除项或新上技能）:`);
      console.log(`    ${added.join(", ")}`);
    }
  }

  console.log("\n========================================");
  if (hasDrift) {
    console.error("  ⚠ 检测到上游漂移或不可达！请阅读 DESIGN.md 并更新 kit-manifest.json。");
    process.exit(2);
  }
  console.log("  ✓ 巡检通过：所有清单技能与上游仓库保持同步。");
  process.exit(0);
}

async function main() {
  const preManifestArg = process.argv
    .slice(2)
    .find((a) => a.startsWith("--manifest="));
  const customManifestPath = preManifestArg
    ? preManifestArg.slice("--manifest=".length).trim()
    : null;

  let loaded;
  try {
    loaded = loadManifest(customManifestPath);
  } catch (err) {
    console.error(`无法读取 kit-manifest.json: ${err.message}`);
    process.exit(1);
  }
  const { manifest } = loaded;

  let opts;
  try {
    opts = parseArgs(process.argv.slice(2), manifest);
  } catch (err) {
    console.error(`参数错误: ${err.message}`);
    process.exit(1);
  }

  if (opts.help) {
    printHelp(manifest);
    process.exit(0);
  }

  if (opts.checkUpstream) {
    runCheckUpstream(manifest);
    return;
  }

  try {
    opts.tools = await resolveSelectedTools(opts, manifest);
  } catch (err) {
    console.error(`工具激活配置错误: ${err.message}`);
    process.exit(1);
  }

  if (!fs.existsSync(opts.target)) {
    console.log(`目标目录不存在，正在创建: ${opts.target}`);
    if (!opts.dryRun) {
      fs.mkdirSync(opts.target, { recursive: true });
    }
  }

  console.log("========================================");
  console.log("  ai-dev-kit 初始化开始");
  console.log(`  目标项目: ${opts.target}`);
  console.log(
    `  激活工具: ${opts.tools.length > 0 ? opts.tools.join(", ") : "（--skip-install 仅同步模板与门禁）"}`,
  );
  if (opts.dryRun) console.log("  模式: --dry-run（仅预览）");
  if (opts.skipInstall) console.log("  模式: --skip-install（跳过远程拉取）");
  console.log("========================================");

  const repairIssues = [];

  // 1. Git 初始化
  ensureGitRepo(opts.target, opts.dryRun);

  // 2. 安装 Open-GSD 与声明式技能包（带上游漂移门禁与部分降级容错）
  if (!opts.skipInstall) {
    const gsdFlags = opts.tools.map((t) => manifest.supportedTools[t].gsdFlag);
    const gsdRes = runCmd(
      "npx",
      [
        "--yes",
        manifest.gsd.package,
        ...gsdFlags,
        "--local",
        `--profile=${manifest.gsd.profile}`,
        "--relative-includes",
        "--no-legacy-cleanup",
      ],
      opts.target,
      opts.dryRun,
      `安装 Open-GSD（${manifest.gsd.profile} 轻量档位）`,
      { allowFail: true },
    );

    if (!gsdRes.ok) {
      repairIssues.push({
        layer: "第 1 层：Open-GSD",
        title: `${manifest.gsd.package} 安装失败`,
        intent: manifest.gsd.intent,
        detail: `${manifest.gsd.fallbackGuidance}（退出码 ${gsdRes.status}）`,
      });
    }

    const skillsAgents = opts.tools.map((t) => manifest.supportedTools[t].skillsAgent);

    for (const pack of manifest.skillPacks) {
      if (opts.dryRun) {
        runCmd(
          "npx",
          [
            "--yes",
            "skills",
            "add",
            pack.repo,
            "-p",
            "-y",
            "--no-telemetry",
            "-a",
            ...skillsAgents,
            ...(pack.mode === "selected" ? ["-s", ...pack.skills.map((s) => s.name)] : []),
          ],
          opts.target,
          true,
          `安装技能包 ${pack.repo}`,
        );
        continue;
      }

      if (pack.mode === "selected") {
        // 上游漂移门禁：先探活当前可用技能，避免 1 个改名导致整包安装失败
        const probe = probeUpstreamSkills(pack.repo, opts.target);
        if (!probe.ok) {
          repairIssues.push({
            layer: `第 2 层：${pack.repo}`,
            title: "上游技能仓库探活失败（可能断网、改名或 CLI 变更）",
            intent: pack.intent,
            missingSkills: pack.skills,
            excludeIntents: pack.excludeIntents,
            detail: probe.error,
          });
          continue;
        }

        const availableSet = new Set(probe.available);
        const validSkills = pack.skills.filter((s) => availableSet.has(s.name));
        const missingSkills = pack.skills.filter((s) => !availableSet.has(s.name));

        if (missingSkills.length > 0) {
          console.warn(
            `\n⚠ [漂移门禁触发] ${pack.repo} 中有 ${missingSkills.length} 项技能已改名或下架: ${missingSkills
              .map((s) => s.name)
              .join(", ")}`,
          );
          console.warn("  → 将继续安装其余有效技能，并生成 AI 自愈修复单。");
          repairIssues.push({
            layer: `第 2 层：${pack.repo}`,
            title: `${missingSkills.length} 项清单技能在上游已改名或下架`,
            intent: pack.intent,
            missingSkills,
            availableSkills: probe.available,
            excludeIntents: pack.excludeIntents,
          });
        }

        if (validSkills.length > 0) {
          const installRes = runCmd(
            "npx",
            [
              "--yes",
              "skills",
              "add",
              pack.repo,
              "-p",
              "-y",
              "--no-telemetry",
              "-a",
              ...skillsAgents,
              "-s",
              ...validSkills.map((s) => s.name),
            ],
            opts.target,
            false,
            `安装 ${pack.repo} 中有效的 ${validSkills.length}/${pack.skills.length} 项技能`,
            { allowFail: true },
          );
          if (!installRes.ok) {
            repairIssues.push({
              layer: `第 2 层：${pack.repo}`,
              title: "技能拉取命令执行失败",
              intent: pack.intent,
              missingSkills: validSkills,
              availableSkills: probe.available,
              excludeIntents: pack.excludeIntents,
              detail: `退出码 ${installRes.status}`,
            });
          }
        }
      } else {
        const installRes = runCmd(
          "npx",
          [
            "--yes",
            "skills",
            "add",
            pack.repo,
            "-p",
            "-y",
            "--no-telemetry",
            "-a",
            ...skillsAgents,
          ],
          opts.target,
          false,
          `安装全量技能包 ${pack.repo}`,
          { allowFail: true },
        );
        if (!installRes.ok) {
          repairIssues.push({
            layer: `第 3 层：${pack.repo}`,
            title: "常驻底线技能包安装失败",
            intent: pack.intent,
            missingSkills: pack.skills,
            detail: `退出码 ${installRes.status}`,
          });
        }
      }
    }
  } else {
    console.log("\n↷ 已按 --skip-install 跳过远程包拉取。");
  }

  // 2.5 存量项目升级检查：只读检测旧版已移出默认包的技能并提示手动清理命令（绝不自动删文件）
  detectRetiredSkills(opts.target, manifest);

  // 2.6 双工具并存去重：同时存在 .agents/skills/gsd-* 与 .codex/skills/gsd-* 时，自动同步 .codex/config.toml 屏蔽块
  const dedupStatus = syncCodexSkillDedup(opts.target, opts.dryRun);

  // 3. 安全写入/升级 AGENTS.md 与面向人类使用者的中文手册 (docs/AI-WORKFLOW-GUIDE.zh-CN.md & docs/GSD-CONFIG-GUIDE.zh-CN.md)
  const agentsTemplate = fs.readFileSync(
    path.join(PKG_ROOT, "templates", "AGENTS.md"),
    "utf8",
  );
  upsertManagedFile(opts.target, path.join(opts.target, "AGENTS.md"), agentsTemplate, opts.dryRun);

  const syncedDocs = [
    "AI-WORKFLOW-GUIDE.zh-CN.md",
    "GSD-CONFIG-GUIDE.zh-CN.md",
  ];
  for (const docName of syncedDocs) {
    const docSrc = path.join(PKG_ROOT, "templates", "docs", docName);
    const docDst = path.join(opts.target, "docs", docName);
    if (!opts.dryRun) {
      safeCopyFile(opts.target, docSrc, docDst);
    }
  }
  console.log(
    "\n✓ 已同步项目手册: docs/AI-WORKFLOW-GUIDE.zh-CN.md、docs/GSD-CONFIG-GUIDE.zh-CN.md",
  );

  // 4. 部署五层跨语言零依赖质量门禁（pre-commit + pre-push + gates.json + .gitignore + CI）
  installQualityGates(opts.target, { dryRun: opts.dryRun, noCi: opts.noCi });

  // 5. 若触发任何漂移或失败，生成不污染根目录的 AI 自愈修复单
  if (repairIssues.length > 0) {
    const repairPath = writeRepairReport(opts.target, repairIssues, manifest, opts.dryRun);
    console.log("\n========================================");
    console.warn("  ⚠ 部分步骤检测到上游漂移或执行失败，其余有效组件已完成安装。");
    console.warn(`  诊断与修复单已生成: ${repairPath}`);
    console.warn("\n  请将以下指令发送给 AI 助手以完成自动修复：");
    console.warn(
      '  > "读取 .agents/ai-dev-kit-repair.md，按四层架构规范补齐缺失技能并删除修复单。"',
    );
    console.log("========================================\n");
    process.exit(2);
  }

  console.log("\n========================================");
  if (opts.skipInstall) {
    console.log("  ✓ ai-dev-kit 本地同步完成（--skip-install 模式）！");
    console.log("  - 已跳过远程拉取 Open-GSD 与技能包");
  } else {
    console.log("  ✓ ai-dev-kit 初始化完成（所有上游门禁校验通过）！");
    console.log(`  - Open-GSD (${manifest.gsd.profile}) 工作流已按本机路径生成`);
    console.log("  - 清单内全部执行与质量技能已安装");
  }
  if (dedupStatus.mode === "deduped") {
    console.log(
      `  - 已自动在 .codex/config.toml 屏蔽 ${dedupStatus.count} 项重复的 .agents/skills/gsd-*（换机或切换 worktree 后重跑 npx --yes --allow-git=root github:GreedyWhale/ai-dev-kit --skip-install 即可刷新）`,
    );
  } else if (dedupStatus.mode === "cleaned") {
    console.log("  - 已自动清理 .codex/config.toml 中不再需要的去重区块");
  }
  console.log("  - AGENTS.md 已写入/无损升级");
  console.log("  - 五层质量门禁 (.ai-dev-kit/hooks + gates.json + .gitignore + CI) 已就绪");
  console.log("  - 项目手册已同步: docs/AI-WORKFLOW-GUIDE.zh-CN.md、docs/GSD-CONFIG-GUIDE.zh-CN.md");
  console.log("  - 下一步: 首次使用请先阅读 docs/GSD-CONFIG-GUIDE.zh-CN.md 完成配置，再启动立项");
  console.log("========================================\n");
}

main().catch((err) => {
  console.error(`\n✗ 初始化执行失败: ${err.message}`);
  process.exit(1);
});
