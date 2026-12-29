import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KIT_ROOT = path.resolve(__dirname, "..");
const INIT_BIN = path.join(KIT_ROOT, "bin", "init.mjs");

function run(cmd, args, cwd) {
  const res = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (res.error) throw res.error;
  return res;
}

function runInit(args, cwd = KIT_ROOT) {
  return run("node", [INIT_BIN, ...args], cwd);
}

function existsAny(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("fresh init, dry-run, idempotent upgrade, and custom hook / worktree preservation", (t) => {
  const base = makeTempDir("ai-dev-kit-init-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const target = path.join(base, "repo");
  const dry = runInit(["--skip-install", "--dry-run", `--target=${target}`]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(fs.existsSync(target), false, "--dry-run must not create target dir");

  const init1 = runInit(["--skip-install", "--tools=antigravity,codex,claude", `--target=${target}`]);
  assert.equal(init1.status, 0, init1.stderr);
  assert.equal(fs.existsSync(path.join(target, "AGENTS.md")), true);
  assert.equal(fs.existsSync(path.join(target, "CLAUDE.md")), true);
  assert.equal(fs.existsSync(path.join(target, ".ai-dev-kit/gates.json")), true);
  assert.equal(fs.existsSync(path.join(target, ".github/workflows/ci.yml")), true);
  assert.equal(
    run("git", ["config", "--local", "--get", "core.hooksPath"], target).stdout.trim(),
    ".ai-dev-kit/hooks",
  );

  // Add user custom sections and custom config; re-running init must preserve all of them
  fs.appendFileSync(path.join(target, "AGENTS.md"), "\n# Custom User Rules\nKeep this.\n");
  fs.appendFileSync(path.join(target, ".gitignore"), "\ncustom-ignored.tmp\n");
  fs.writeFileSync(path.join(target, ".github/workflows/ci.yml"), "# custom ci\n");
  const gatesPath = path.join(target, ".ai-dev-kit/gates.json");
  const customGates = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  customGates.verify.command = "npm test";
  fs.writeFileSync(gatesPath, JSON.stringify(customGates, null, 2));

  const init2 = runInit(["--skip-install", "--tools=antigravity,codex,claude", `--target=${target}`]);
  assert.equal(init2.status, 0, init2.stderr);
  assert.match(fs.readFileSync(path.join(target, "AGENTS.md"), "utf8"), /Keep this\./);
  assert.match(fs.readFileSync(path.join(target, ".gitignore"), "utf8"), /custom-ignored\.tmp/);
  assert.equal(fs.readFileSync(path.join(target, ".github/workflows/ci.yml"), "utf8"), "# custom ci\n");
  assert.equal(JSON.parse(fs.readFileSync(gatesPath, "utf8")).verify.command, "npm test");

  // Existing custom core.hooksPath must not be overwritten
  const customHookRepo = path.join(base, "custom-hooks");
  fs.mkdirSync(customHookRepo, { recursive: true });
  run("git", ["init"], customHookRepo);
  run("git", ["config", "--local", "core.hooksPath", ".husky"], customHookRepo);
  const initCustom = runInit(["--skip-install", `--target=${customHookRepo}`]);
  assert.equal(initCustom.status, 0, initCustom.stderr);
  assert.equal(
    run("git", ["config", "--local", "--get", "core.hooksPath"], customHookRepo).stdout.trim(),
    ".husky",
  );

  // Git worktree must detect main repo's legacy .git/hooks/pre-commit and skip overwriting core.hooksPath
  const mainRepo = path.join(base, "main-wt");
  fs.mkdirSync(mainRepo, { recursive: true });
  run("git", ["init"], mainRepo);
  run("git", ["config", "user.email", "t@e.com"], mainRepo);
  run("git", ["config", "user.name", "T"], mainRepo);
  fs.writeFileSync(path.join(mainRepo, "README.md"), "# main\n");
  run("git", ["add", "README.md"], mainRepo);
  run("git", ["commit", "-m", "init"], mainRepo);
  fs.writeFileSync(path.join(mainRepo, ".git/hooks/pre-commit"), "#!/bin/sh\nexit 0\n");
  fs.chmodSync(path.join(mainRepo, ".git/hooks/pre-commit"), 0o755);
  const wtDir = path.join(base, "linked-wt");
  run("git", ["worktree", "add", "-b", "feat", wtDir], mainRepo);
  const wtRes = runInit(["--skip-install", `--target=${wtDir}`]);
  assert.equal(wtRes.status, 0, wtRes.stderr);
  assert.equal(
    run("git", ["config", "--local", "--get", "core.hooksPath"], mainRepo).stdout.trim(),
    "",
  );
});

test("NON-DESTRUCTIVE UPGRADE: detects retired v0.1 skills and prints cleanup command, NEVER deletes ANY skill dir or modifies skills-lock.json", (t) => {
  const base = makeTempDir("ai-dev-kit-nondestructive-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const extRepo = path.join(base, "external-repo");
  fs.mkdirSync(path.join(extRepo, "skills/using-agent-skills"), { recursive: true });
  fs.writeFileSync(path.join(extRepo, "skills/using-agent-skills/SKILL.md"), "EXTERNAL\n");
  const extLock = path.join(extRepo, "skills-lock.json");
  const extLockOriginal = JSON.stringify(
    {
      skills: {
        "using-agent-skills": { source: "addyosmani/agent-skills", sourceType: "github" },
        "karpathy-guidelines": { source: "multica-ai/andrej-karpathy-skills", sourceType: "github" },
      },
    },
    null,
    2,
  );
  fs.writeFileSync(extLock, extLockOriginal);

  const repo = path.join(base, "repo");
  fs.mkdirSync(path.join(repo, ".agents/skills/using-agent-skills"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".agents/skills/using-agent-skills/SKILL.md"), "V01\n");
  // User hand-built same-name skill in .codex/skills
  fs.mkdirSync(path.join(repo, ".codex/skills/using-agent-skills"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".codex/skills/using-agent-skills/SKILL.md"), "USER CUSTOM CODEX SKILL\n");
  // Symlinked skills-lock.json pointing to external repo
  fs.symlinkSync(extLock, path.join(repo, "skills-lock.json"));

  const res = runInit(["--skip-install", `--target=${repo}`]);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stderr, /using-agent-skills/);
  assert.match(res.stderr, /npx --yes skills remove/);

  // ZERO files deleted and external skills-lock.json completely untouched
  assert.equal(
    fs.readFileSync(path.join(repo, ".agents/skills/using-agent-skills/SKILL.md"), "utf8"),
    "V01\n",
  );
  assert.equal(
    fs.readFileSync(path.join(repo, ".codex/skills/using-agent-skills/SKILL.md"), "utf8"),
    "USER CUSTOM CODEX SKILL\n",
  );
  assert.equal(fs.readFileSync(extLock, "utf8"), extLockOriginal);
  assert.equal(
    fs.readFileSync(path.join(extRepo, "skills/using-agent-skills/SKILL.md"), "utf8"),
    "EXTERNAL\n",
  );
});

test("WRITE BOUNDARY SAFETY: refuses to write through symlinked files or symlinked directories pointing outside repo", (t) => {
  const base = makeTempDir("ai-dev-kit-write-safe-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const extRepo = path.join(base, "external");
  fs.mkdirSync(path.join(extRepo, "hooks"), { recursive: true });
  const extAgents = path.join(extRepo, "AGENTS.md");
  fs.writeFileSync(extAgents, "EXTERNAL AGENTS\n");
  const extGuide = path.join(extRepo, "AI-WORKFLOW-GUIDE.zh-CN.md");
  fs.writeFileSync(extGuide, "EXTERNAL GUIDE\n");

  // Case 1: symlinked AGENTS.md pointing outside repo -> blocked, external file untouched
  const repo1 = path.join(base, "repo1");
  fs.mkdirSync(repo1, { recursive: true });
  fs.symlinkSync(extAgents, path.join(repo1, "AGENTS.md"));
  const res1 = runInit(["--skip-install", `--target=${repo1}`]);
  assert.notEqual(res1.status, 0, "must refuse writing through symlinked AGENTS.md");
  assert.match(res1.stderr, /符号链接/);
  assert.equal(fs.readFileSync(extAgents, "utf8"), "EXTERNAL AGENTS\n");

  // Case 2: symlinked docs/ directory pointing outside repo -> blocked, external guide untouched
  const repo2 = path.join(base, "repo2");
  fs.mkdirSync(repo2, { recursive: true });
  fs.symlinkSync(extRepo, path.join(repo2, "docs"));
  const res2 = runInit(["--skip-install", `--target=${repo2}`]);
  assert.notEqual(res2.status, 0, "must refuse writing into external symlinked docs/ dir");
  assert.match(res2.stderr, /仓库外部/);
  assert.equal(fs.readFileSync(extGuide, "utf8"), "EXTERNAL GUIDE\n");

  // Case 3: symlinked .ai-dev-kit/ directory pointing outside repo -> blocked, external hooks untouched
  const repo3 = path.join(base, "repo3");
  fs.mkdirSync(repo3, { recursive: true });
  fs.symlinkSync(extRepo, path.join(repo3, ".ai-dev-kit"));
  const res3 = runInit(["--skip-install", `--target=${repo3}`]);
  assert.notEqual(res3.status, 0, "must refuse writing into external symlinked .ai-dev-kit/ dir");
  assert.match(res3.stderr, /仓库外部/);
  assert.equal(existsAny(path.join(extRepo, "hooks/runner.mjs")), false);
});
