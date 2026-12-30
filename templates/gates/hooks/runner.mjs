#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_CONFIG = {
  preCommit: {
    maxFileSizeMB: 5,
    allowRootMarkdown: [
      "AGENTS.md",
      "CLAUDE.md",
      "GEMINI.md",
      "README.md",
      "README.zh-CN.md",
      "CONSTRAINTS.md",
      "CHANGELOG.md",
      "CONTRIBUTING.md",
      "SECURITY.md",
      "CODE_OF_CONDUCT.md",
      "LICENSE.md",
      "DESIGN.md",
      "ARCHITECTURE.md",
    ],
    blockedRootPatterns: [
      ".*_SUMMARY\\.md$",
      ".*_NOTES\\.md$",
      ".*_REPORT\\.md$",
      ".*_AUDIT\\.md$",
      "^PLAN.*\\.md$",
      "^TODO.*\\.md$",
      "^WALKTHROUGH.*\\.md$",
      "^HANDOFF.*\\.md$",
    ],
    allowSuppressionCommentMarker: "gate-allow:",
  },
  verify: {
    command: "",
    timeoutSeconds: 60,
    env: { CI: "true" },
  },
};

const LOCKFILE_NAMES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "poetry.lock",
  "uv.lock",
  "go.sum",
  "composer.lock",
  "Gemfile.lock",
  "pubspec.lock",
  "mix.lock",
  "Package.resolved",
  "flake.lock",
  "skills-lock.json",
]);

const ALLOWED_ENV_SUFFIXES = new Set([
  ".env.example",
  ".env.sample",
  ".env.template",
  ".env.dist",
]);

const JUNK_PATH_PATTERNS = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.venv(\/|$)/,
  /(^|\/)venv(\/|$)/,
  /(^|\/)__pycache__(\/|$)/,
  /(^|\/)\.DS_Store$/,
  /\.pyc$/,
];

const TOOL_VENDOR_PREFIXES = [
  ".ai-dev-kit/",
  ".agents/",
  ".codex/",
  ".claude/",
  ".cursor/",
];

const INTERNAL_TOOL_PREFIXES = [
  ...TOOL_VENDOR_PREFIXES,
  ".planning/",
  ".github/workflows/",
];

const PROTECTED_GATE_FILES = new Set([
  ".ai-dev-kit/gates.json",
  ".ai-dev-kit/hooks/runner.mjs",
  ".ai-dev-kit/hooks/pre-commit",
  ".ai-dev-kit/hooks/pre-push",
]);

const PROTECTED_EXECUTABLE_HOOKS = new Set([
  ".ai-dev-kit/hooks/runner.mjs",
  ".ai-dev-kit/hooks/pre-commit",
  ".ai-dev-kit/hooks/pre-push",
]);

const MAX_TIMEOUT_SECONDS = 86400; // 24h cap avoids Node 32-bit signed int setTimeout overflow (>2147483s)

// Fail-closed classification: any tracked file outside internal tool dirs that is NOT
// in this finite markup-docs / media / repo-metadata allowlist counts as project code or
// build input requiring verify.command. Intentionally excludes `.txt` (e.g. CMakeLists.txt,
// requirements.txt) and language lockfiles so build/dependency repos never silently pass.
const PROSE_DOC_EXTENSIONS = new Set([
  ".md",
  ".markdown",
  ".rst",
  ".adoc",
  ".org",
]);

const MEDIA_ASSET_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".svg",
  ".ico",
  ".bmp",
  ".tif",
  ".tiff",
  ".pdf",
  ".mp4",
  ".webm",
  ".mov",
  ".mp3",
  ".wav",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".drawio",
  ".excalidraw",
]);

const NON_SOURCE_EXTENSIONS = new Set([
  ...PROSE_DOC_EXTENSIONS,
  ...MEDIA_ASSET_EXTENSIONS,
]);

const NON_SOURCE_BASENAMES = new Set([
  ".gitignore",
  ".gitattributes",
  ".gitmodules",
  ".gitkeep",
  ".keep",
  ".editorconfig",
  ".mailmap",
  ".nvmrc",
  ".node-version",
  ".python-version",
  ".tool-versions",
  "LICENSE",
  "LICENSE.md",
  "LICENSE.txt",
  "COPYING",
  "NOTICE",
  "AUTHORS",
  "CODEOWNERS",
  "CNAME",
  "skills-lock.json",
  ...ALLOWED_ENV_SUFFIXES,
]);

const SECRET_PATTERNS = [
  { name: "Private Key Block", regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: "AWS Access Key ID", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "GitHub Personal Token", regex: /\bghp_[A-Za-z0-9]{36}\b/ },
  { name: "GitHub Fine-Grained Token", regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
  { name: "Anthropic API Key", regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: "OpenAI Project Key", regex: /\bsk-proj-[A-Za-z0-9_-]{20,}\b/ },
  { name: "Slack Token", regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: "Google API Key", regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
];

const ANTI_WEAKENING_PATTERNS = [
  { name: "@ts-ignore", regex: /@ts-ignore\b/ },
  { name: "@ts-nocheck", regex: /@ts-nocheck\b/ },
  { name: "eslint-disable", regex: /eslint-disable(?:-next-line|-line)?\b/ },
  { name: "# noqa", regex: /#\s*noqa\b/i },
  { name: "# type: ignore", regex: /#\s*type:\s*ignore\b/i },
  { name: "coverage ignore (istanbul/c8)", regex: /\b(?:istanbul|c8)\s+ignore\b/i },
  { name: "Dart coverage:ignore", regex: /\/\/\s*coverage:ignore-(?:line|start|file)\b/i },
  { name: "Stryker disable", regex: /\bStryker\s+disable\b/i },
  { name: "nosemgrep", regex: /\bnosemgrep\b/i },
  { name: "gitleaks:allow", regex: /\bgitleaks:allow\b/i },
  { name: "test .skip()", regex: /\b(?:test|it|describe)\.skip\s*\(/ },
  { name: "test .only()", regex: /\b(?:test|it|describe)\.only\s*\(/ },
  { name: "pytest.mark.skip", regex: /@pytest\.mark\.skip\b/ },
  { name: "Go t.Skip()", regex: /\bt\.Skip(?:Now|f)?\s*\(/ },
];

function git(args, cwd) {
  const res = spawnSync("git", ["--literal-pathspecs", "-c", "core.quotepath=false", ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  return { status: res.status ?? 1, stdout: res.stdout || "", stderr: res.stderr || "" };
}

function getRepoRoot() {
  const res = git(["rev-parse", "--show-toplevel"], process.cwd());
  if (res.status !== 0) {
    throw new Error("Not inside a Git repository.");
  }
  return res.stdout.trim();
}

function mergeConfigObject(userCfg) {
  if (!userCfg || typeof userCfg !== "object" || Array.isArray(userCfg)) {
    throw new Error("Invalid .ai-dev-kit/gates.json: top-level value must be a JSON object.");
  }
  return {
    preCommit: { ...DEFAULT_CONFIG.preCommit, ...(userCfg.preCommit || {}) },
    verify: {
      ...DEFAULT_CONFIG.verify,
      ...(userCfg.verify || {}),
      env: { ...DEFAULT_CONFIG.verify.env, ...(userCfg.verify?.env || {}) },
    },
  };
}

function getHeadFileMode(repoRoot, filePath) {
  const res = git(["ls-tree", "-z", "HEAD", "--", filePath], repoRoot);
  if (res.status !== 0 || !res.stdout) return "";
  const firstRecord = res.stdout.split("\0")[0] || "";
  const match = firstRecord.match(/^(\d{6})\s+/);
  return match ? match[1] : "";
}

function loadConfig(repoRoot, mode) {
  const gatesRel = ".ai-dev-kit/gates.json";
  const configPath = path.join(repoRoot, gatesRel);

  // pre-commit reads the staged index version (falling back to HEAD) so unstaged working-tree edits
  // cannot weaken pre-commit gates. pre-push reads HEAD so unstaged working-tree edits cannot bypass push gates.
  if (mode === "pre-commit") {
    const stagedMode = getStagedFileMode(repoRoot, gatesRel);
    if (stagedMode === "120000") {
      throw new Error("Blocked symlink .ai-dev-kit/gates.json in staged index (must be a regular file).");
    }
    if (stagedMode) {
      const blob = git(["show", `:0:${gatesRel}`], repoRoot);
      if (blob.status !== 0) {
        throw new Error(`Failed to read staged ${gatesRel} from Git index.`);
      }
      let parsed;
      try {
        parsed = JSON.parse(blob.stdout);
      } catch (err) {
        throw new Error(`Invalid staged ${gatesRel}: ${err.message}`);
      }
      return mergeConfigObject(parsed);
    }
    const headMode = getHeadFileMode(repoRoot, gatesRel);
    if (headMode === "120000") {
      throw new Error("Blocked symlink .ai-dev-kit/gates.json in HEAD (must be a regular file).");
    }
    if (headMode) {
      const blob = git(["show", `HEAD:${gatesRel}`], repoRoot);
      if (blob.status === 0) {
        try {
          return mergeConfigObject(JSON.parse(blob.stdout));
        } catch (err) {
          throw new Error(`Invalid HEAD ${gatesRel}: ${err.message}`);
        }
      }
    }
    return DEFAULT_CONFIG;
  }

  if (mode === "pre-push") {
    const headMode = getHeadFileMode(repoRoot, gatesRel);
    if (headMode === "120000") {
      throw new Error("Blocked symlink .ai-dev-kit/gates.json in HEAD (must be a regular file).");
    }
    if (headMode) {
      const blob = git(["show", `HEAD:${gatesRel}`], repoRoot);
      if (blob.status !== 0) {
        throw new Error(`Failed to read HEAD:${gatesRel}.`);
      }
      let parsed;
      try {
        parsed = JSON.parse(blob.stdout);
      } catch (err) {
        throw new Error(`Invalid HEAD ${gatesRel}: ${err.message}`);
      }
      return mergeConfigObject(parsed);
    }
  }

  // verify & ci (and pre-push fallback before initial commit): read working tree with symlink rejection
  let stat;
  try {
    stat = fs.lstatSync(configPath);
  } catch {
    return DEFAULT_CONFIG;
  }
  if (stat.isSymbolicLink()) {
    throw new Error("Blocked symlink .ai-dev-kit/gates.json (must be a regular file).");
  }
  try {
    return mergeConfigObject(JSON.parse(fs.readFileSync(configPath, "utf8")));
  } catch (err) {
    throw new Error(`Invalid .ai-dev-kit/gates.json: ${err.message}`);
  }
}

function isToolVendorPath(filePath) {
  return TOOL_VENDOR_PREFIXES.some((prefix) => filePath.startsWith(prefix));
}

function isInternalToolPath(filePath) {
  return INTERNAL_TOOL_PREFIXES.some((prefix) => filePath.startsWith(prefix));
}

function getNonSourceExtensions(config) {
  const extra = config?.preCommit?.extraNonSourceExtensions;
  if (!Array.isArray(extra) || extra.length === 0) return NON_SOURCE_EXTENSIONS;
  const merged = new Set(NON_SOURCE_EXTENSIONS);
  for (const raw of extra) {
    const ext = String(raw || "").trim().toLowerCase();
    if (!ext) continue;
    merged.add(ext.startsWith(".") ? ext : `.${ext}`);
  }
  return merged;
}

function isProjectSourceFile(filePath, nonSourceExtensions = NON_SOURCE_EXTENSIONS) {
  if (isInternalToolPath(filePath)) return false;
  const base = path.basename(filePath);
  if (NON_SOURCE_BASENAMES.has(base)) return false;
  const ext = path.extname(base).toLowerCase();
  if (ext && nonSourceExtensions.has(ext)) return false;
  return true;
}

function isAntiWeakeningScanTarget(filePath) {
  if (isToolVendorPath(filePath)) return false;
  const base = path.basename(filePath);
  if (LOCKFILE_NAMES.has(base)) return false;
  const ext = path.extname(base).toLowerCase();
  if (ext && (PROSE_DOC_EXTENSIONS.has(ext) || MEDIA_ASSET_EXTENSIONS.has(ext))) {
    return false;
  }
  return true;
}

function isTestFile(filePath) {
  if (isInternalToolPath(filePath)) return false;
  const normalized = filePath.replace(/\\/g, "/");
  if (/(^|\/)(?:tests?|__tests__|spec)(\/|$)/i.test(normalized)) return true;
  const base = path.basename(normalized);
  return /(?:\.(?:test|spec)\.[^.]+|_test\.[^.]+|^test_[^/]+\.[^.]+|^tests\.py)$/i.test(base);
}

function listTrackedFiles(repoRoot) {
  const result = git(["ls-files", "-z"], repoRoot);
  if (result.status !== 0) {
    throw new Error(`Cannot list tracked files (Git exit ${result.status}).`);
  }
  return result.stdout.split("\0").filter(Boolean);
}

function isSecretScanTarget(filePath) {
  if (filePath === ".ai-dev-kit/gates.json") return true;
  if (isToolVendorPath(filePath)) return false;
  if (LOCKFILE_NAMES.has(path.basename(filePath))) return false;
  return true;
}

function isRealEnvFile(filePath) {
  const base = path.basename(filePath).toLowerCase();
  if (ALLOWED_ENV_SUFFIXES.has(base)) return false;
  return base === ".env" || base.startsWith(".env.");
}

function decodeGitQuotedPath(quoted) {
  const inner = quoted.slice(1, -1);
  const bytes = [];
  const SIMPLE_ESCAPES = {
    a: 0x07,
    b: 0x08,
    t: 0x09,
    n: 0x0a,
    v: 0x0b,
    f: 0x0c,
    r: 0x0d,
    "\\": 0x5c,
    '"': 0x22,
  };

  for (let i = 0; i < inner.length; ) {
    if (inner[i] === "\\" && i + 1 < inner.length) {
      const next = inner[i + 1];
      if (
        i + 3 < inner.length &&
        /[0-7]/.test(inner[i + 1]) &&
        /[0-7]/.test(inner[i + 2]) &&
        /[0-7]/.test(inner[i + 3])
      ) {
        bytes.push(parseInt(inner.slice(i + 1, i + 4), 8));
        i += 4;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(SIMPLE_ESCAPES, next)) {
        bytes.push(SIMPLE_ESCAPES[next]);
        i += 2;
        continue;
      }
    }
    const cp = inner.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    for (const b of Buffer.from(ch, "utf8")) bytes.push(b);
    i += cp > 0xffff ? 2 : 1;
  }

  return Buffer.from(bytes).toString("utf8");
}

function parseAddedLinesByFile(diffText) {
  const results = [];
  let currentFile = null;
  let inHunk = false;

  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith("diff --git ")) {
      currentFile = null;
      inHunk = false;
      continue;
    }
    if (!inHunk) {
      if (line.startsWith("+++ ")) {
        // Git appends a trailing raw tab after paths containing spaces (GNU patch delimiter)
        const rawTarget = line.slice("+++ ".length).replace(/\t$/, "");
        if (rawTarget === "/dev/null") {
          currentFile = null;
          continue;
        }
        const decoded =
          rawTarget.startsWith('"') && rawTarget.endsWith('"')
            ? decodeGitQuotedPath(rawTarget)
            : rawTarget;
        currentFile = decoded.startsWith("b/") ? decoded.slice(2) : decoded;
        continue;
      }
      if (line.startsWith("@@ ")) {
        inHunk = true;
        continue;
      }
      continue;
    }

    // Inside a unified diff hunk (`-U0`): added code lines always start with `+`
    // (including lines whose content starts with `++ ` or `+++`!).
    if (line.startsWith("@@ ")) {
      continue;
    }
    if (line.startsWith("+")) {
      if (currentFile) {
        results.push({ file: currentFile, content: line.slice(1) });
      }
    }
  }
  return results;
}

function parseStagedNameStatusZ(rawStdout) {
  const tokens = rawStdout.split("\0");
  // Trailing empty token after final NUL
  if (tokens.length > 0 && tokens[tokens.length - 1] === "") {
    tokens.pop();
  }

  const entries = [];
  for (let i = 0; i < tokens.length; ) {
    const statusToken = tokens[i++];
    if (!statusToken) continue;
    const code = statusToken[0];
    if (code === "R" || code === "C") {
      const oldPath = tokens[i++];
      const newPath = tokens[i++];
      if (oldPath !== undefined && newPath !== undefined) {
        entries.push({ code, statusToken, oldPath, newPath });
      }
    } else {
      const filePath = tokens[i++];
      if (filePath !== undefined) {
        entries.push({ code, statusToken, path: filePath });
      }
    }
  }
  return entries;
}

function getStagedFileMode(repoRoot, filePath) {
  const res = git(["ls-files", "--stage", "-z", "--", filePath], repoRoot);
  if (res.status !== 0 || !res.stdout) return "";
  const firstRecord = res.stdout.split("\0")[0] || "";
  const match = firstRecord.match(/^(\d{6})\s+/);
  return match ? match[1] : "";
}

function checkGateIntegrity(repoRoot, stagedPresent, stagedRemoved, failures) {
  for (const file of stagedRemoved) {
    if (PROTECTED_GATE_FILES.has(file)) {
      failures.push({
        gate: "gate-integrity-guard",
        message: `Blocked deleting or renaming protected quality gate file: ${file}.`,
      });
    }
  }

  for (const file of stagedPresent) {
    if (!PROTECTED_GATE_FILES.has(file)) continue;
    const mode = getStagedFileMode(repoRoot, file);
    if (mode === "120000") {
      failures.push({
        gate: "gate-integrity-guard",
        message: `Blocked staging protected quality gate file as a symlink: ${file}.`,
      });
      continue;
    }
    if (PROTECTED_EXECUTABLE_HOOKS.has(file) && mode && mode !== "100755") {
      failures.push({
        gate: "gate-integrity-guard",
        message: `Blocked non-executable mode (${mode}) on protected hook file: ${file} (must be 100755).`,
      });
    }
  }

  if (stagedPresent.includes(".ai-dev-kit/gates.json")) {
    const mode = getStagedFileMode(repoRoot, ".ai-dev-kit/gates.json");
    if (mode === "120000") return;

    const stagedBlob = git(["show", ":0:.ai-dev-kit/gates.json"], repoRoot);
    let nextCfg;
    try {
      nextCfg = JSON.parse(stagedBlob.stdout);
    } catch (err) {
      failures.push({
        gate: "gate-integrity-guard",
        message: `Staged .ai-dev-kit/gates.json is not valid JSON: ${err.message}`,
      });
      return;
    }

    if (!nextCfg || typeof nextCfg !== "object" || Array.isArray(nextCfg)) {
      failures.push({
        gate: "gate-integrity-guard",
        message: "Staged .ai-dev-kit/gates.json must be a JSON object.",
      });
      return;
    }

    if (nextCfg?.verify && Object.prototype.hasOwnProperty.call(nextCfg.verify, "timeoutSeconds")) {
      const t = Number(nextCfg.verify.timeoutSeconds);
      if (!Number.isFinite(t) || t <= 0 || t > MAX_TIMEOUT_SECONDS) {
        failures.push({
          gate: "gate-integrity-guard",
          message: `Invalid verify.timeoutSeconds in .ai-dev-kit/gates.json (${nextCfg.verify.timeoutSeconds}): must be between 1 and ${MAX_TIMEOUT_SECONDS}.`,
        });
      }
    }

    const headBlob = git(["show", "HEAD:.ai-dev-kit/gates.json"], repoRoot);
    if (headBlob.status === 0) {
      try {
        const prevCfg = JSON.parse(headBlob.stdout);
        const prevCmd = String(prevCfg?.verify?.command || "").trim();
        const nextCmd = String(nextCfg?.verify?.command || "").trim();
        if (prevCmd && !nextCmd) {
          failures.push({
            gate: "gate-integrity-guard",
            message:
              'Blocked clearing verify.command in .ai-dev-kit/gates.json (was non-empty in HEAD). Update it to a valid verification command instead of emptying it.',
          });
        }
      } catch {
        // Ignore malformed legacy HEAD file
      }
    }
  }
}

function scanAddedLines(addedLines, allowMarker, failures) {
  for (const { file, content } of addedLines) {
    for (const pat of SECRET_PATTERNS) {
      if (pat.regex.test(content)) {
        failures.push({
          gate: "secret-guard",
          message: `Potential ${pat.name} detected in staged diff of ${file}. Remove secret and load from environment variables.`,
        });
        break;
      }
    }

    if (isAntiWeakeningScanTarget(file) && !content.includes(allowMarker)) {
      for (const pat of ANTI_WEAKENING_PATTERNS) {
        if (pat.regex.test(content)) {
          failures.push({
            gate: "anti-weakening-guard",
            message: `Detected "${pat.name}" added in ${file}. Fix the underlying issue instead of silencing checks/skipping tests (or document a justified exception with "${allowMarker} <reason>").`,
          });
          break;
        }
      }
    }
  }
}

function checkPreCommit(repoRoot, config) {
  const startedAt = Date.now();
  // Parse full staged status set (A/C/D/M/R/T) with NUL separation so renames and typechanges
  // can never bypass gate integrity, doc-sprawl, secret, or anti-weakening checks.
  const staged = git(["diff", "--cached", "--name-status", "-z", "-M", "--no-ext-diff"], repoRoot);
  if (staged.status !== 0) {
    console.error(`[ai-dev-kit:pre-commit] ✗ Cannot read staged changes (Git exit ${staged.status}).`);
    return 1;
  }
  const statusEntries = parseStagedNameStatusZ(staged.stdout);

  if (statusEntries.length === 0) {
    console.log("[ai-dev-kit:pre-commit] OK — no staged changes.");
    return 0;
  }

  const stagedPresent = [];
  const stagedRemoved = [];
  const stagedNewPaths = [];
  const stagedTypeChanged = [];
  const renameEntries = [];
  const nonRenamePresent = [];

  for (const entry of statusEntries) {
    if (entry.code === "D") {
      stagedRemoved.push(entry.path);
    } else if (entry.code === "R") {
      stagedRemoved.push(entry.oldPath);
      stagedPresent.push(entry.newPath);
      stagedNewPaths.push(entry.newPath);
      renameEntries.push(entry);
    } else if (entry.code === "C") {
      stagedPresent.push(entry.newPath);
      stagedNewPaths.push(entry.newPath);
      nonRenamePresent.push(entry.newPath);
    } else if (entry.code === "A") {
      stagedPresent.push(entry.path);
      stagedNewPaths.push(entry.path);
      nonRenamePresent.push(entry.path);
    } else if (entry.code === "T") {
      stagedPresent.push(entry.path);
      stagedTypeChanged.push(entry.path);
      nonRenamePresent.push(entry.path);
    } else {
      // M (modified) or any other present status
      stagedPresent.push(entry.path);
      nonRenamePresent.push(entry.path);
    }
  }

  const failures = [];

  // 0. Gate integrity guard (blocks deleting, renaming, symlinking, chmod -x gate files or clearing verify.command)
  checkGateIntegrity(repoRoot, stagedPresent, stagedRemoved, failures);

  // 1. Secret files & Junk paths & Large staged blobs (applies to ALL present paths including renames)
  const maxBytes = (config.preCommit.maxFileSizeMB || 5) * 1024 * 1024;
  for (const file of stagedPresent) {
    if (isRealEnvFile(file)) {
      failures.push({
        gate: "secret-guard",
        message: `Blocked real environment file: ${file} (commit .env.example instead and add ${path.basename(file)} to .gitignore).`,
      });
    }
    for (const pat of JUNK_PATH_PATTERNS) {
      if (pat.test(file)) {
        failures.push({
          gate: "junk-path-guard",
          message: `Blocked build/cache artifact in index: ${file} (remove from staging and ensure it is in .gitignore).`,
        });
        break;
      }
    }
    if (isToolVendorPath(file)) continue;
    const sizeRes = git(["cat-file", "-s", `:0:${file}`], repoRoot);
    if (sizeRes.status === 0) {
      const sizeBytes = Number(sizeRes.stdout.trim());
      if (Number.isFinite(sizeBytes) && sizeBytes > maxBytes) {
        const mb = (sizeBytes / (1024 * 1024)).toFixed(2);
        failures.push({
          gate: "large-file-guard",
          message: `Blocked large staged file: ${file} (${mb} MB > ${config.preCommit.maxFileSizeMB} MB limit).`,
        });
      }
    }
  }

  // 2. Root newly-added or renamed-into-root Markdown (.md/.markdown) sprawl guard
  // allowRootMarkdown explicitly takes precedence over blockedRootPatterns so user overrides work.
  const allowSet = new Set(config.preCommit.allowRootMarkdown || []);
  for (const file of stagedNewPaths) {
    if (file.includes("/") || !/\.(?:md|markdown)$/i.test(file)) continue;
    if (!allowSet.has(file)) {
      failures.push({
        gate: "doc-sprawl-guard",
        message: `Blocked new root Markdown file: ${file}. Put planning state under .planning/ or long-lived docs under docs/ (or add to .ai-dev-kit/gates.json allowRootMarkdown if truly needed).`,
      });
    }
  }

  // 3 & 4. Staged diff scan: high-confidence secrets + single-line anti-weakening markers
  // Exclude third-party AI tool vendor dirs (except .ai-dev-kit/gates.json for secret scan) and lockfiles.
  const nonSourceExtensions = getNonSourceExtensions(config);
  const allowMarker = config.preCommit.allowSuppressionCommentMarker || "gate-allow:";
  const BATCH_SIZE = 50;

  const fullScanTargets = nonRenamePresent.filter((file) => isSecretScanTarget(file));
  const incrementalRenamePairs = [];

  for (const ren of renameEntries) {
    if (!isSecretScanTarget(ren.newPath)) continue;
    // If renamed from an unscanned vendor/lockfile/prose file into a more strictly scanned target,
    // scan the entire new file so secrets or test.skip cannot be smuggled via rename.
    const escalatedSecretScope = !isSecretScanTarget(ren.oldPath) && isSecretScanTarget(ren.newPath);
    const escalatedCodeScope =
      !isAntiWeakeningScanTarget(ren.oldPath) && isAntiWeakeningScanTarget(ren.newPath);
    if (escalatedSecretScope || escalatedCodeScope) {
      fullScanTargets.push(ren.newPath);
    } else {
      incrementalRenamePairs.push(ren);
    }
  }

  for (let i = 0; i < fullScanTargets.length; i += BATCH_SIZE) {
    const batch = fullScanTargets.slice(i, i + BATCH_SIZE);
    const diffRes = git(
      [
        "diff",
        "--cached",
        "--no-renames",
        "-U0",
        "--no-color",
        "--no-ext-diff",
        "--src-prefix=a/",
        "--dst-prefix=b/",
        "--",
        ...batch,
      ],
      repoRoot,
    );
    if (diffRes.status !== 0) {
      failures.push({
        gate: "diff-scan-error",
        message: `git diff failed (exit ${diffRes.status}) while scanning staged files: ${diffRes.stderr.trim().slice(0, 200)}`,
      });
      continue;
    }
    scanAddedLines(parseAddedLinesByFile(diffRes.stdout), allowMarker, failures);
  }

  // For code-to-code renames, pass oldPath + newPath together with -M so Git emits only
  // genuinely newly added lines (blocks `git mv` + `test.skip`, avoids false positives on
  // pure renames of legacy files).
  const RENAME_PAIR_BATCH = 25;
  for (let i = 0; i < incrementalRenamePairs.length; i += RENAME_PAIR_BATCH) {
    const pairBatch = incrementalRenamePairs.slice(i, i + RENAME_PAIR_BATCH);
    const pathArgs = [];
    for (const ren of pairBatch) {
      pathArgs.push(ren.oldPath, ren.newPath);
    }
    const diffRes = git(
      [
        "diff",
        "--cached",
        "-M",
        "-U0",
        "--no-color",
        "--no-ext-diff",
        "--src-prefix=a/",
        "--dst-prefix=b/",
        "--",
        ...pathArgs,
      ],
      repoRoot,
    );
    if (diffRes.status !== 0) {
      failures.push({
        gate: "diff-scan-error",
        message: `git diff failed (exit ${diffRes.status}) while scanning renamed files: ${diffRes.stderr.trim().slice(0, 200)}`,
      });
      continue;
    }
    scanAddedLines(parseAddedLinesByFile(diffRes.stdout), allowMarker, failures);
  }

  const elapsedMs = Date.now() - startedAt;

  if (failures.length > 0) {
    console.error(`\n[ai-dev-kit:pre-commit] BLOCKED (${failures.length} issue(s), ${elapsedMs}ms):`);
    for (const f of failures) {
      console.error(`  ✗ [${f.gate}] ${f.message}`);
    }
    console.error("\nFix the issues above and re-stage before committing.");
    return 1;
  }

  console.log(`[ai-dev-kit:pre-commit] ✓ Fast gates passed (${elapsedMs}ms).`);

  // Non-blocking notice when test files are deleted without any test file added/modified/renamed in the same commit
  const deletedTests = stagedRemoved.filter((f) => isTestFile(f));
  const touchedTests = stagedPresent.filter((f) => isTestFile(f));
  if (deletedTests.length > 0 && touchedTests.length === 0) {
    console.log(
      `⚠ [ai-dev-kit:pre-commit] Notice: deleted test file(s) with no test additions/updates in this commit: ${deletedTests.join(", ")}. Confirm in review this is intentional cleanup rather than dropping coverage.`,
    );
  }

  // Non-blocking hint when project source files are staged but verify.command is still empty
  const hasSourceStaged = stagedPresent.some((f) => isProjectSourceFile(f, nonSourceExtensions));
  if (hasSourceStaged && !config.verify.command?.trim()) {
    console.log(
      "ℹ [ai-dev-kit] verify.command in .ai-dev-kit/gates.json is not configured yet. Configure it before pushing (pre-push and CI block when source files exist without verify.command).",
    );
  }
  return 0;
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    try {
      child.kill("SIGKILL");
    } catch {
      // already exited
    }
  }
}

function runVerifyCommand(repoRoot, config, modeLabel) {
  const command = config.verify.command?.trim();
  const nonSourceExtensions = getNonSourceExtensions(config);
  if (!command) {
    let tracked;
    try {
      tracked = listTrackedFiles(repoRoot);
    } catch (err) {
      console.error(`[ai-dev-kit:${modeLabel}] ✗ ${err.message}`);
      return Promise.resolve(1);
    }
    if (tracked.some((file) => isProjectSourceFile(file, nonSourceExtensions))) {
      console.error(
        `\n[ai-dev-kit:${modeLabel}] ✗ BLOCKED: repository contains tracked project files outside docs/metadata, but verify.command in .ai-dev-kit/gates.json is empty.`,
      );
      console.error(
        "  Configure a non-interactive lint/typecheck/test command in .ai-dev-kit/gates.json (verify.command) before pushing or passing CI.",
      );
      return Promise.resolve(1);
    }
    console.log(
      `[ai-dev-kit:${modeLabel}] ↷ No tracked source files and no verify.command configured yet; skipping verification run.`,
    );
    return Promise.resolve(0);
  }

  const rawTimeout = Number(config.verify.timeoutSeconds ?? 60);
  if (!Number.isFinite(rawTimeout) || rawTimeout <= 0 || rawTimeout > MAX_TIMEOUT_SECONDS) {
    console.error(
      `\n[ai-dev-kit:${modeLabel}] ✗ BLOCKED: invalid verify.timeoutSeconds (${config.verify.timeoutSeconds}); must be between 1 and ${MAX_TIMEOUT_SECONDS}.`,
    );
    return Promise.resolve(1);
  }
  const timeoutSec = rawTimeout;
  const timeoutMs = timeoutSec * 1000;

  console.log(
    `\n[ai-dev-kit:${modeLabel}] ▶ Running verify command (hard timeout: ${timeoutSec}s):`,
  );
  console.log(`  $ ${command}`);

  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd: repoRoot,
      shell: true,
      stdio: "inherit",
      detached: process.platform !== "win32",
      env: { ...process.env, ...config.verify.env },
    });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      console.error(
        `\n[ai-dev-kit:${modeLabel}] ✗ TIMEOUT: verify.command exceeded ${timeoutSec}s. Terminating process tree to prevent hang.`,
      );
      killProcessTree(child);
    }, timeoutMs);

    child.on("error", (err) => {
      clearTimeout(timer);
      console.error(`[ai-dev-kit:${modeLabel}] ✗ Failed to spawn verify command: ${err.message}`);
      resolve(1);
    });

    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      if (timedOut) {
        resolve(124);
        return;
      }
      if (signal) {
        console.error(`[ai-dev-kit:${modeLabel}] ✗ Terminated by signal ${signal}`);
        resolve(1);
        return;
      }
      if (code === 0) {
        console.log(`[ai-dev-kit:${modeLabel}] ✓ verify.command passed.`);
      } else {
        console.error(`[ai-dev-kit:${modeLabel}] ✗ verify.command failed (exit ${code}).`);
      }
      resolve(code ?? 1);
    });
  });
}

async function checkCi(repoRoot, config) {
  console.log("[ai-dev-kit:ci] ▶ Running repository hygiene baseline...");
  let tracked;
  try {
    tracked = listTrackedFiles(repoRoot);
  } catch (err) {
    console.error(`[ai-dev-kit:ci] ✗ ${err.message}`);
    return 1;
  }
  const trackedSet = new Set(tracked);
  const failures = [];

  for (const requiredGateFile of PROTECTED_GATE_FILES) {
    if (!trackedSet.has(requiredGateFile)) {
      failures.push(`Missing protected quality gate file in tracked tree: ${requiredGateFile}`);
      continue;
    }
    const mode = getStagedFileMode(repoRoot, requiredGateFile);
    if (mode === "120000") {
      failures.push(`Protected quality gate file must not be a symlink: ${requiredGateFile}`);
    } else if (PROTECTED_EXECUTABLE_HOOKS.has(requiredGateFile) && mode && mode !== "100755") {
      failures.push(
        `Protected hook file must be executable (100755), found ${mode}: ${requiredGateFile}`,
      );
    }
  }

  const allowSet = new Set(config.preCommit.allowRootMarkdown || []);
  const blockedRegexes = (config.preCommit.blockedRootPatterns || []).map(
    (p) => new RegExp(p, "i"),
  );
  for (const file of tracked) {
    if (isRealEnvFile(file)) {
      failures.push(`Tracked real env file: ${file}`);
    }
    for (const pat of JUNK_PATH_PATTERNS) {
      if (pat.test(file)) {
        failures.push(`Tracked junk artifact: ${file}`);
        break;
      }
    }
    if (!file.includes("/") && /\.(?:md|markdown)$/i.test(file) && !allowSet.has(file)) {
      if (blockedRegexes.some((re) => re.test(file))) {
        failures.push(`Tracked temporary root Markdown: ${file}`);
      }
    }
  }

  if (failures.length > 0) {
    console.error("[ai-dev-kit:ci] ✗ Repository hygiene failed:");
    for (const msg of failures) console.error(`  - ${msg}`);
    return 1;
  }
  console.log("[ai-dev-kit:ci] ✓ Repository hygiene passed.");

  return runVerifyCommand(repoRoot, config, "ci");
}

function readPrePushStdin() {
  // Git invokes pre-push as `pre-push <remote-name> <remote-url>` and writes refspec lines to stdin.
  if (process.argv.length < 5 || process.stdin.isTTY) return "";
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function checkPrePushContext(repoRoot) {
  const stdinText = readPrePushStdin().trim();
  const zeroOidRe = /^0+$/;
  if (stdinText) {
    const lines = stdinText.split(/\r?\n/).filter(Boolean);
    const pushedCommits = [];
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 4) continue;
      const [localRef, localOid] = parts;
      if (zeroOidRe.test(localOid)) continue; // branch/tag deletion: no local commit pushed
      pushedCommits.push({ localRef, localOid });
    }

    if (pushedCommits.length === 0) {
      console.log("[ai-dev-kit:pre-push] ↷ Remote ref deletion only; skipping verification run.");
      return { skip: true, status: 0 };
    }

    const headRes = git(["rev-parse", "HEAD"], repoRoot);
    if (headRes.status !== 0 || !headRes.stdout.trim()) {
      console.error(`[ai-dev-kit:pre-push] ✗ Cannot resolve HEAD (Git exit ${headRes.status}).`);
      return { skip: false, status: 1 };
    }
    const headOid = headRes.stdout.trim();
    const mismatched = pushedCommits.filter(({ localOid }) => {
      if (localOid === headOid) return false;
      const commit = git(
        ["rev-parse", "--verify", "--end-of-options", `${localOid}^{commit}`],
        repoRoot,
      );
      return commit.status !== 0 || commit.stdout.trim() !== headOid;
    });
    if (mismatched.length > 0) {
      console.error(
        `\n[ai-dev-kit:pre-push] ✗ BLOCKED: pushing commit(s) that do not match current HEAD (${headOid.slice(0, 8)}):`,
      );
      for (const m of mismatched) {
        console.error(`  - ${m.localRef} (${m.localOid.slice(0, 8)})`);
      }
      console.error(
        "  Checkout the branch/commit you want to push before running git push so local verification runs on the exact pushed commit.",
      );
      return { skip: false, status: 1 };
    }
  }

  // Reject dirty working tree / index so uncommitted local fixes cannot mask broken committed code.
  const worktree = git(["status", "--porcelain", "-z"], repoRoot);
  if (worktree.status !== 0) {
    console.error(`[ai-dev-kit:pre-push] ✗ Cannot inspect working tree (Git exit ${worktree.status}).`);
    return { skip: false, status: 1 };
  }
  if (worktree.stdout.length > 0) {
    console.error(
      "\n[ai-dev-kit:pre-push] ✗ BLOCKED: working tree or staging index has uncommitted changes.",
    );
    console.error(
      "  Commit or stash your local changes before pushing so pre-push verifies the exact committed state.",
    );
    return { skip: false, status: 1 };
  }

  return { skip: false, status: 0 };
}

async function main() {
  const mode = process.argv[2];
  if (!mode || !["pre-commit", "pre-push", "ci", "verify"].includes(mode)) {
    console.error("Usage: node .ai-dev-kit/hooks/runner.mjs <pre-commit|pre-push|ci|verify>");
    process.exit(1);
  }

  let repoRoot;
  let config;
  try {
    repoRoot = getRepoRoot();
    config = loadConfig(repoRoot, mode);
  } catch (err) {
    console.error(`[ai-dev-kit] ERROR: ${err.message}`);
    process.exit(1);
  }

  if (mode === "pre-commit") {
    process.exit(checkPreCommit(repoRoot, config));
  }
  if (mode === "pre-push") {
    const preCheck = checkPrePushContext(repoRoot);
    if (preCheck.status !== 0) process.exit(preCheck.status);
    if (preCheck.skip) process.exit(0);
    process.exit(await runVerifyCommand(repoRoot, config, mode));
  }
  if (mode === "verify") {
    process.exit(await runVerifyCommand(repoRoot, config, mode));
  }
  if (mode === "ci") {
    process.exit(await checkCi(repoRoot, config));
  }
}

main();
