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

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createGateRepo(baseDir, name) {
  const dir = path.join(baseDir, name);
  fs.mkdirSync(dir, { recursive: true });
  const initRes = run("node", [INIT_BIN, "--skip-install", `--target=${dir}`], KIT_ROOT);
  assert.equal(initRes.status, 0, initRes.stderr);
  run("git", ["config", "user.email", "test@example.com"], dir);
  run("git", ["config", "user.name", "Test User"], dir);
  // Force adversarial gitconfig options on every test repo
  run("git", ["config", "core.quotepath", "true"], dir);
  run("git", ["config", "diff.noprefix", "true"], dir);
  run("git", ["config", "diff.mnemonicPrefix", "true"], dir);
  run("git", ["add", "."], dir);
  const c = run("git", ["commit", "-m", "chore: baseline"], dir);
  assert.equal(c.status, 0, c.stdout + c.stderr);
  return dir;
}

function runGate(repo, mode) {
  return run("node", [".ai-dev-kit/hooks/runner.mjs", mode], repo);
}

function tryCommit(repo, msg = "test commit") {
  return run("git", ["commit", "-m", msg], repo);
}

function resetHardHead(repo) {
  run("git", ["reset", "--hard", "HEAD"], repo);
  run("git", ["clean", "-fd"], repo);
}

test("gate-integrity-guard blocks delete, rename, symlink typechange, invalid config, and clearing verify.command", (t) => {
  const base = makeTempDir("ai-dev-kit-integrity-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = createGateRepo(base, "repo");

  // 1. Real git mv of .ai-dev-kit/gates.json -> BLOCKED on real git commit
  run("git", ["mv", ".ai-dev-kit/gates.json", ".ai-dev-kit/gates.bak"], repo);
  let res = tryCommit(repo, "rename gates.json");
  assert.notEqual(res.status, 0, "renaming gates.json must be blocked");
  assert.match(res.stderr, /gate-integrity-guard/);
  resetHardHead(repo);

  // 2. Real git rm of .ai-dev-kit/gates.json -> BLOCKED
  run("git", ["rm", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "delete gates.json");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /gate-integrity-guard/);
  resetHardHead(repo);

  // 3. Real git mv of .ai-dev-kit/hooks/runner.mjs -> BLOCKED by shell pre-commit guard
  run("git", ["mv", ".ai-dev-kit/hooks/runner.mjs", ".ai-dev-kit/hooks/runner.bak"], repo);
  res = tryCommit(repo, "rename runner.mjs");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /gate-integrity-guard/);
  resetHardHead(repo);

  // 4. Real git mv of .ai-dev-kit/hooks/pre-push -> BLOCKED
  run("git", ["mv", ".ai-dev-kit/hooks/pre-push", ".ai-dev-kit/hooks/pre-push.bak"], repo);
  res = tryCommit(repo, "rename pre-push");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /gate-integrity-guard/);
  resetHardHead(repo);

  // 5. Typechange (T): replace .ai-dev-kit/gates.json with a symlink (both /dev/null and valid external JSON) -> BLOCKED
  fs.unlinkSync(path.join(repo, ".ai-dev-kit/gates.json"));
  fs.symlinkSync("/dev/null", path.join(repo, ".ai-dev-kit/gates.json"));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "symlink gates.json to /dev/null");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /symlink/i);
  resetHardHead(repo);

  const extGates = path.join(base, "external-valid-gates.json");
  fs.writeFileSync(extGates, JSON.stringify({ verify: { command: "echo pwned" } }));
  fs.unlinkSync(path.join(repo, ".ai-dev-kit/gates.json"));
  fs.symlinkSync(extGates, path.join(repo, ".ai-dev-kit/gates.json"));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "symlink gates.json to external valid JSON");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /symlink/i);
  assert.equal(runGate(repo, "verify").status, 1, "verify must reject working-tree symlink gates.json");
  // Even if committed via --no-verify, pre-push reads HEAD and rejects symlink gates.json
  run("git", ["commit", "--no-verify", "-m", "forced symlink gates"], repo);
  assert.equal(runGate(repo, "pre-push").status, 1, "pre-push must reject HEAD symlink gates.json");
  run("git", ["reset", "--hard", "HEAD~1"], repo);

  // 6. Invalid JSON, null JSON (partial-staged), and invalid timeoutSeconds (0 and >86400 overflow) -> BLOCKED
  fs.writeFileSync(path.join(repo, ".ai-dev-kit/gates.json"), "{ bad json");
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "bad json");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /Invalid staged \.ai-dev-kit\/gates\.json|not valid JSON/);
  resetHardHead(repo);

  // Partial-stage `null` into gates.json while working tree has valid JSON -> BLOCKED
  const origGatesText = fs.readFileSync(path.join(repo, ".ai-dev-kit/gates.json"), "utf8");
  fs.writeFileSync(path.join(repo, ".ai-dev-kit/gates.json"), "null\n");
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  fs.writeFileSync(path.join(repo, ".ai-dev-kit/gates.json"), origGatesText);
  res = tryCommit(repo, "partial-staged null gates.json");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /must be a JSON object/);
  resetHardHead(repo);

  const gatesPath = path.join(repo, ".ai-dev-kit/gates.json");
  const cfg = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  cfg.verify.timeoutSeconds = 0;
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "zero timeout");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /timeoutSeconds/);
  resetHardHead(repo);

  cfg.verify.timeoutSeconds = 3000000; // would overflow 32-bit setTimeout ms
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "overflow timeout");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /timeoutSeconds/);
  resetHardHead(repo);

  // 6b. Removing executable bit (chmod -x) on pre-push hook -> BLOCKED by pre-commit AND CI
  fs.chmodSync(path.join(repo, ".ai-dev-kit/hooks/pre-push"), 0o644);
  run("git", ["add", ".ai-dev-kit/hooks/pre-push"], repo);
  res = tryCommit(repo, "chmod -x pre-push");
  assert.notEqual(res.status, 0, "chmod -x on pre-push must be blocked");
  assert.match(res.stderr, /non-executable mode/);
  // Even if forced with --no-verify, CI backstop must catch non-executable hook
  run("git", ["commit", "--no-verify", "-m", "forced chmod -x"], repo);
  const ciChmod = runGate(repo, "ci");
  assert.equal(ciChmod.status, 1);
  assert.match(ciChmod.stderr, /must be executable/);
  run("git", ["reset", "--hard", "HEAD~1"], repo);

  // 7. Setting valid verify.command succeeds, then clearing it back to empty is BLOCKED
  cfg.verify.timeoutSeconds = 30;
  cfg.verify.command = "node -e \"process.exit(0)\"";
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "set verify.command");
  assert.equal(res.status, 0, res.stderr);

  cfg.verify.command = "";
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "clear verify.command");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /Blocked clearing verify\.command/);
  resetHardHead(repo);

  // 8. CI backstop catches missing protected gate file even if someone bypassed local hooks with --no-verify
  run("git", ["rm", ".ai-dev-kit/hooks/pre-commit"], repo);
  run("git", ["commit", "--no-verify", "-m", "bypassed deletion"], repo);
  const ciRes = runGate(repo, "ci");
  assert.equal(ciRes.status, 1);
  assert.match(ciRes.stderr, /Missing protected quality gate file.*pre-commit/);
});

test("rename (git mv) vectors: blocks test.skip on rename, doc->code rename, root md rename, .env rename; allows clean legacy rename", (t) => {
  const base = makeTempDir("ai-dev-kit-rename-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = createGateRepo(base, "repo");

  // Seed files for rename tests
  fs.mkdirSync(path.join(repo, "tests"), { recursive: true });
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  const baseTestLines = Array.from({ length: 20 }, (_, i) => `test("case ${i}", () => { expect(${i}).toBe(${i}); });`).join("\n") + "\n";
  fs.writeFileSync(path.join(repo, "tests/auth.test.js"), baseTestLines);
  fs.writeFileSync(path.join(repo, "docs/sample.md"), "# Example\n```js\ntest.skip('doc example', () => {});\n```\n");
  fs.writeFileSync(path.join(repo, "docs/plain.txt"), "KEY=val\n");
  run("git", ["add", "tests/auth.test.js", "docs/sample.md", "docs/plain.txt"], repo);
  assert.equal(tryCommit(repo, "seed files").status, 0);

  // Also seed a pre-existing legacy file containing @ts-ignore (committed with --no-verify)
  fs.writeFileSync(path.join(repo, "src/legacy.ts"), "// @ts-ignore\nexport const x = 1;\n");
  run("git", ["add", "src/legacy.ts"], repo);
  assert.equal(run("git", ["commit", "--no-verify", "-m", "legacy"], repo).status, 0);

  // 1. Real git mv of test file + adding test.skip() (high similarity R09x) -> BLOCKED
  run("git", ["mv", "tests/auth.test.js", "tests/auth-renamed.test.js"], repo);
  fs.appendFileSync(path.join(repo, "tests/auth-renamed.test.js"), 'test.skip("sneaky", () => {});\n');
  run("git", ["add", "tests/auth-renamed.test.js"], repo);
  let res = tryCommit(repo, "rename + skip");
  assert.notEqual(res.status, 0, "renaming test file while adding test.skip must be blocked");
  assert.match(res.stderr, /anti-weakening-guard/);
  resetHardHead(repo);

  // 2. Real git mv with Chinese filename + it.skip() -> BLOCKED
  run("git", ["mv", "tests/auth.test.js", "tests/权限校验.test.js"], repo);
  fs.appendFileSync(path.join(repo, "tests/权限校验.test.js"), 'it.skip("中文跳过", () => {});\n');
  run("git", ["add", "tests/权限校验.test.js"], repo);
  res = tryCommit(repo, "rename to Chinese + skip");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /anti-weakening-guard/);
  assert.match(res.stderr, /tests\/权限校验\.test\.js/);
  resetHardHead(repo);

  // 3. Pure rename of pre-existing legacy file with NO new lines -> PASSES (zero legacy FP)
  run("git", ["mv", "src/legacy.ts", "src/legacy-moved.ts"], repo);
  res = tryCommit(repo, "pure legacy rename");
  assert.equal(res.status, 0, res.stdout + res.stderr);

  // 4. Clean rename of test file -> PASSES with zero deleted-test notice
  run("git", ["mv", "tests/auth.test.js", "tests/auth-clean.test.js"], repo);
  res = tryCommit(repo, "clean test rename");
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.doesNotMatch(res.stdout + res.stderr, /deleted test file/);

  // 5. Pure R100 rename from unscanned .md containing test.skip() into scannable .test.js -> BLOCKED
  run("git", ["mv", "docs/sample.md", "tests/sample.test.js"], repo);
  res = tryCommit(repo, "md to test.js rename");
  assert.notEqual(res.status, 0, "renaming .md with test.skip into .test.js must be blocked");
  assert.match(res.stderr, /anti-weakening-guard/);
  resetHardHead(repo);

  // 6. Rename into non-whitelisted root .md -> BLOCKED by doc-sprawl-guard
  run("git", ["mv", "docs/sample.md", "RANDOM_NOTES.md"], repo);
  res = tryCommit(repo, "rename to root md");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /doc-sprawl-guard/);
  resetHardHead(repo);

  // 7. Rename into real .env -> BLOCKED by secret-guard
  run("git", ["mv", "docs/plain.txt", ".env"], repo);
  res = tryCommit(repo, "rename to .env");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /secret-guard/);
  resetHardHead(repo);
});

test("anti-weakening patterns: all literal suppression markers, negative controls (incl. Dart callbacks), and gate-allow", (t) => {
  const base = makeTempDir("ai-dev-kit-antiweak-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = createGateRepo(base, "repo");

  const blockedSamples = [
    ["a.ts", "// @ts-ignore\n"],
    ["a.ts", "// @ts-nocheck\n"],
    ["a.js", "// eslint-disable-next-line no-unused-vars\n"],
    ["a.py", "x = 1  # noqa: F401\n"],
    ["a.py", "x = 1  # type: ignore\n"],
    ["a.js", "/* istanbul ignore next */\n"],
    ["a.js", "/* c8 ignore next */\n"],
    ["a.dart", "// coverage:ignore-line\n"],
    ["a.dart", "// coverage:ignore-file\n"],
    ["a.js", "// Stryker disable next-line\n"],
    ["a.py", "eval(x)  # nosemgrep\n"],
    ["a.go", "tok := \"x\" // gitleaks:allow\n"],
    ["a.test.js", 'test.skip("a", () => {});\n'],
    ["a.test.js", 'it.skip("a", () => {});\n'],
    ["a.test.js", 'describe.skip("a", () => {});\n'],
    ["a.test.js", 'test.only("a", () => {});\n'],
    ["a.test.js", 'it.only("a", () => {});\n'],
    ["a.test.js", 'describe.only("a", () => {});\n'],
    ["test_a.py", "@pytest.mark.skip(reason='wip')\n"],
    ["a_test.go", "t.Skip(\"wip\")\n"],
    ["a_test.go", "t.SkipNow()\n"],
    ["a_test.go", "t.Skipf(\"wip %d\", 1)\n"],
  ];

  for (const [file, content] of blockedSamples) {
    const full = path.join(repo, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    run("git", ["add", file], repo);
    const res = runGate(repo, "pre-commit");
    assert.equal(res.status, 1, `Expected BLOCK for ${file}: ${content.trim()}`);
    assert.match(res.stderr, /anti-weakening-guard/);
    resetHardHead(repo);
  }

  // Negative controls: MUST PASS without false positive (including Dart callbacks with `skip:` named args)
  const allowedSamples = [
    ["test/safe_test.dart", "test('auth', () {}, skip: false);\n"],
    ["test/safe_test.dart", "test('should handle, skip: true safely', () {});\n"],
    ["test/safe_test.dart", "test('skips header', () => parse(data, skip: true));\n"],
    ["test/safe_test.dart", "test('callback arg', () { paginate(limit: 10, skip: true); });\n"],
    ["lib/query.dart", "final rows = query(limit: 10, skip: 5);\n"],
    ["docs/guide.md", "Never use test.skip() or eslint-disable or @ts-ignore.\n"],
    ["中文测试.test.js", 'test.skip("wip", () => {}); // gate-allow: upstream issue #42\n'],
  ];
  for (const [file, content] of allowedSamples) {
    const full = path.join(repo, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    run("git", ["add", file], repo);
    const res = runGate(repo, "pre-commit");
    assert.equal(res.status, 0, `Expected PASS for ${file}: ${content.trim()}\n${res.stderr}`);
    resetHardHead(repo);
  }
});

test("unicode, spaces, quotes, emoji, dash-prefixed, and extensionless filenames", (t) => {
  const base = makeTempDir("ai-dev-kit-paths-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = createGateRepo(base, "repo");

  const trickyPaths = [
    "中文测试.test.js",
    "目录/用例.test.js",
    "my space test.test.js",
    '目录/测试 "引号" 🚀.test.js',
    "bin/测试脚本",
    "-dash-leading.test.js",
    "app/users/[id]/page.tsx",
    "pages/[...slug].ts",
    ":(bad)magic.test.js",
  ];

  for (const p of trickyPaths) {
    const full = path.join(repo, p);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, 'test.skip("x", () => {});\n');
    run("git", ["--literal-pathspecs", "add", "--", p], repo);
    const res = runGate(repo, "pre-commit");
    assert.equal(res.status, 1, `Expected BLOCK for tricky path: ${p}`);
    assert.match(res.stderr, /anti-weakening-guard/);
    resetHardHead(repo);
  }

  // Stage-prefix filename (1:big.bin) must NOT bypass large-file-guard
  fs.writeFileSync(path.join(repo, "1:big.bin"), Buffer.alloc(6 * 1024 * 1024, 65));
  run("git", ["--literal-pathspecs", "add", "--", "1:big.bin"], repo);
  let res = runGate(repo, "pre-commit");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /large-file-guard/);
  resetHardHead(repo);

  // Uppercase .ENV (force-added past .gitignore) and root .markdown must be blocked
  fs.writeFileSync(path.join(repo, ".ENV"), "SECRET=1\n");
  run("git", ["add", "-f", ".ENV"], repo);
  res = runGate(repo, "pre-commit");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /secret-guard/);
  resetHardHead(repo);

  fs.writeFileSync(path.join(repo, "PLAN_NOTES.markdown"), "# notes\n");
  run("git", ["add", "PLAN_NOTES.markdown"], repo);
  res = runGate(repo, "pre-commit");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /doc-sprawl-guard/);
  resetHardHead(repo);

  // allowRootMarkdown takes precedence over blockedRootPatterns when user explicitly whitelists
  const gatesPath = path.join(repo, ".ai-dev-kit/gates.json");
  const g = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  g.preCommit.allowRootMarkdown.push("DESIGN_NOTES.md");
  fs.writeFileSync(gatesPath, JSON.stringify(g, null, 2));
  fs.writeFileSync(path.join(repo, "DESIGN_NOTES.md"), "# allowed\n");
  run("git", ["add", ".ai-dev-kit/gates.json", "DESIGN_NOTES.md"], repo);
  assert.equal(tryCommit(repo, "whitelisted root md").status, 0);

  // Secret & >5MB large file & root doc sprawl under Chinese paths
  fs.mkdirSync(path.join(repo, "目录"), { recursive: true });
  fs.writeFileSync(path.join(repo, "目录/配置.txt"), "token=ghp_123456789012345678901234567890123456\n");
  run("git", ["add", "目录/配置.txt"], repo);
  assert.equal(runGate(repo, "pre-commit").status, 1);
  resetHardHead(repo);

  fs.mkdirSync(path.join(repo, "目录"), { recursive: true });
  fs.writeFileSync(path.join(repo, "目录/大文件.bin"), Buffer.alloc(6 * 1024 * 1024, 65));
  run("git", ["add", "目录/大文件.bin"], repo);
  res = runGate(repo, "pre-commit");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /large-file-guard/);
  resetHardHead(repo);

  fs.writeFileSync(path.join(repo, "临时总结.md"), "# tmp\n");
  run("git", ["add", "临时总结.md"], repo);
  res = runGate(repo, "pre-commit");
  assert.equal(res.status, 1);
  assert.match(res.stderr, /doc-sprawl-guard/);
  resetHardHead(repo);
});

test("ADVERSARIAL DIFF & STAGING: hunk-header spoofing (++ /dev/null, ++i), unstaged gates.json tampering, vendor->docs secret laundering, unborn HEAD", (t) => {
  const base = makeTempDir("ai-dev-kit-adv-gate-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = createGateRepo(base, "repo");

  // 1. Diff header spoofing: `++ /dev/null` and `++i; // @ts-ignore` MUST still be caught
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(repo, "src/spoof.ts"),
    '++ /dev/null\n// @ts-ignore\nexport const k = "AKIAIOSFODNN7EXAMPLE";\n',
  );
  run("git", ["add", "src/spoof.ts"], repo);
  let res = tryCommit(repo, "diff spoof 1");
  assert.notEqual(res.status, 0, "++ /dev/null must not reset diff parser");
  assert.match(res.stderr, /secret-guard/);
  assert.match(res.stderr, /anti-weakening-guard/);
  resetHardHead(repo);

  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  fs.writeFileSync(path.join(repo, "src/inc.ts"), "++i; // @ts-ignore\n");
  run("git", ["add", "src/inc.ts"], repo);
  res = tryCommit(repo, "++i bypass");
  assert.notEqual(res.status, 0, "++i line must not be dropped by +++ check");
  assert.match(res.stderr, /anti-weakening-guard/);
  resetHardHead(repo);

  // 2. Unstaged working-tree tampering of .ai-dev-kit/gates.json MUST NOT weaken pre-commit or pre-push
  const gatesPath = path.join(repo, ".ai-dev-kit/gates.json");
  const cleanGates = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  cleanGates.verify.command = 'node -e "process.exit(1)"'; // committed failing verify
  fs.writeFileSync(gatesPath, JSON.stringify(cleanGates, null, 2));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  assert.equal(tryCommit(repo, "commit strict gates").status, 0);

  // Tamper working tree WITHOUT staging
  const tampered = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  tampered.preCommit.allowSuppressionCommentMarker = " ";
  tampered.verify.command = 'node -e "process.exit(0)"';
  fs.writeFileSync(gatesPath, JSON.stringify(tampered, null, 2));

  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  fs.writeFileSync(path.join(repo, "src/t.test.js"), 'test.skip("a", () => {});\n');
  run("git", ["add", "src/t.test.js"], repo);
  res = tryCommit(repo, "commit with unstaged tampered gates.json");
  assert.notEqual(res.status, 0, "unstaged gates.json tampering must NOT bypass pre-commit");
  assert.match(res.stderr, /anti-weakening-guard/);

  // pre-push reads HEAD gates.json (exit 1), ignoring unstaged working-tree command (exit 0)
  const pushRes = runGate(repo, "pre-push");
  assert.equal(pushRes.status, 1, "unstaged gates.json tampering must NOT bypass pre-push");
  resetHardHead(repo);

  // 3. Secret inside .ai-dev-kit/gates.json verify.env -> BLOCKED
  const secretGates = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  secretGates.verify.env.AWS_KEY = "AKIAIOSFODNN7EXAMPLE";
  fs.writeFileSync(gatesPath, JSON.stringify(secretGates, null, 2));
  run("git", ["add", ".ai-dev-kit/gates.json"], repo);
  res = tryCommit(repo, "secret in gates.json");
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /secret-guard/);
  resetHardHead(repo);

  // 4. Secret laundering via rename from vendor dir (.agents/tmp.md -> docs/leak.md) -> BLOCKED
  fs.mkdirSync(path.join(repo, ".agents"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".agents/tmp.md"), "tok=ghp_123456789012345678901234567890123456\n");
  run("git", ["add", ".agents/tmp.md"], repo);
  assert.equal(tryCommit(repo, "seed vendor md").status, 0);
  run("git", ["mv", ".agents/tmp.md", "docs/leak.md"], repo);
  res = tryCommit(repo, "launder secret out of vendor");
  assert.notEqual(res.status, 0, "renaming vendor file with secret into docs must be blocked");
  assert.match(res.stderr, /secret-guard/);
  resetHardHead(repo);

  // 5. Unborn HEAD (initial root commit) blocks symlinked hook file staged as A
  const freshDir = path.join(base, "unborn-head");
  fs.mkdirSync(freshDir, { recursive: true });
  run("node", [INIT_BIN, "--skip-install", `--target=${freshDir}`], KIT_ROOT);
  run("git", ["config", "user.email", "t@e.com"], freshDir);
  run("git", ["config", "user.name", "T"], freshDir);
  fs.unlinkSync(path.join(freshDir, ".ai-dev-kit/hooks/pre-push"));
  fs.symlinkSync("/bin/true", path.join(freshDir, ".ai-dev-kit/hooks/pre-push"));
  run("git", ["add", "."], freshDir);
  const unbornRes = tryCommit(freshDir, "initial root commit with symlinked hook");
  assert.notEqual(unbornRes.status, 0, "unborn HEAD must block symlinked pre-push hook");
  assert.match(unbornRes.stderr, /gate-integrity-guard/);
});

test("fail-closed empty verify.command blocks CMakeLists.txt, requirements.txt, Dart, unknown langs, lockfiles; passes docs-only", (t) => {
  const base = makeTempDir("ai-dev-kit-failclosed-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  // 1. Docs-only repo (with .md, .rst, .png, LICENSE.txt, skills-lock.json) -> PASSES pre-push & ci
  const docsRepo = createGateRepo(base, "docs-only");
  fs.writeFileSync(path.join(docsRepo, "docs/arch.png"), Buffer.from([137, 80, 78, 71]));
  fs.writeFileSync(path.join(docsRepo, "docs/manual.rst"), "Title\n=====\n");
  fs.writeFileSync(path.join(docsRepo, "LICENSE.txt"), "MIT\n");
  fs.writeFileSync(path.join(docsRepo, "skills-lock.json"), "{}\n");
  run("git", ["add", "."], docsRepo);
  assert.equal(tryCommit(docsRepo, "docs assets").status, 0);
  assert.equal(runGate(docsRepo, "pre-push").status, 0);
  assert.equal(runGate(docsRepo, "ci").status, 0);

  // 2. Every single code/build-manifest repo MUST BLOCK pre-push and ci when verify.command is empty
  const mustBlockRepos = [
    ["cmake-only", "CMakeLists.txt", "cmake_minimum_required(VERSION 3.20)\n"],
    ["python-req-only", "requirements.txt", "pytest==8.0.0\n"],
    ["dart-only", "lib/main.dart", "void main() {}\n"],
    ["dart-pubspec-only", "pubspec.yaml", "name: demo\n"],
    ["gh-action-only", ".github/actions/custom/index.js", "console.log('action');\n"],
    ["lockfile-only", "package-lock.json", "{}\n"],
    ["future-lang", "app.future2029", "fn main() {}\n"],
    ["extensionless-script", "bin/run", "#!/bin/sh\necho hi\n"],
  ];

  for (const [repoName, file, content] of mustBlockRepos) {
    const r = createGateRepo(base, repoName);
    const full = path.join(r, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    run("git", ["add", file], r);
    assert.equal(tryCommit(r, `add ${file}`).status, 0);

    const pushRes = runGate(r, "pre-push");
    const ciRes = runGate(r, "ci");
    assert.equal(pushRes.status, 1, `${repoName} (${file}) must BLOCK pre-push when verify.command is empty`);
    assert.equal(ciRes.status, 1, `${repoName} (${file}) must BLOCK ci when verify.command is empty`);
  }

  // 3. Explicit extraNonSourceExtensions allows non-code repo to whitelist custom asset
  const gatesPath = path.join(docsRepo, ".ai-dev-kit/gates.json");
  const cfg = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  cfg.preCommit.extraNonSourceExtensions = [".fig"];
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  fs.writeFileSync(path.join(docsRepo, "docs/design.fig"), "binary-ish");
  run("git", ["add", ".ai-dev-kit/gates.json", "docs/design.fig"], docsRepo);
  assert.equal(tryCommit(docsRepo, "add fig asset").status, 0);
  assert.equal(runGate(docsRepo, "pre-push").status, 0);
});

test("verify execution: hard timeout process-tree kill, exit code propagation, CI=true env, and test deletion notices", (t) => {
  const base = makeTempDir("ai-dev-kit-verify-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const repo = createGateRepo(base, "repo");
  const gatesPath = path.join(repo, ".ai-dev-kit/gates.json");

  // 1. Hard timeout kills hanging command with exit 124
  const cfg = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  cfg.verify.timeoutSeconds = 1;
  cfg.verify.command = 'node -e "setTimeout(() => {}, 30000)"';
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  const t0 = Date.now();
  const timeoutRes = runGate(repo, "verify");
  const elapsed = Date.now() - t0;
  assert.equal(timeoutRes.status, 124, `expected timeout exit 124, got ${timeoutRes.status}`);
  assert.ok(elapsed < 5000, `timeout took too long: ${elapsed}ms`);

  // 2. Non-zero exit code propagated
  cfg.verify.timeoutSeconds = 10;
  cfg.verify.command = 'node -e "process.exit(3)"';
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  assert.equal(runGate(repo, "verify").status, 3);

  // 3. CI=true env passed and exit 0 succeeds
  cfg.verify.command = 'node -e "process.exit(process.env.CI === \'true\' ? 0 : 1)"';
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  assert.equal(runGate(repo, "verify").status, 0);

  // 4. Test deletion notice: merge produces ZERO notice; isolated deletion produces non-blocking notice
  fs.mkdirSync(path.join(repo, "tests"), { recursive: true });
  fs.writeFileSync(path.join(repo, "tests/a.test.js"), "console.log(1);\n");
  fs.writeFileSync(path.join(repo, "tests/b.test.js"), "console.log(2);\n");
  run("git", ["add", "tests/a.test.js", "tests/b.test.js"], repo);
  assert.equal(tryCommit(repo, "add two tests").status, 0);

  // Merge: delete a.test.js while updating b.test.js -> zero notice
  run("git", ["rm", "tests/a.test.js"], repo);
  fs.appendFileSync(path.join(repo, "tests/b.test.js"), "console.log(3);\n");
  run("git", ["add", "tests/b.test.js"], repo);
  const mergeRes = tryCommit(repo, "merge tests");
  assert.equal(mergeRes.status, 0);
  assert.doesNotMatch(mergeRes.stdout + mergeRes.stderr, /deleted test file/);

  // Isolated deletion: delete b.test.js with no test additions/updates -> exits 0 with Notice
  run("git", ["rm", "tests/b.test.js"], repo);
  const isoRes = tryCommit(repo, "delete last test");
  assert.equal(isoRes.status, 0);
  assert.match(isoRes.stdout + isoRes.stderr, /Notice: deleted test file/);

  // Django layout: isolated deletion of register/tests.py -> exits 0 with Notice
  fs.mkdirSync(path.join(repo, "register"), { recursive: true });
  fs.writeFileSync(path.join(repo, "register/tests.py"), "def test_ok(): pass\n");
  run("git", ["add", "register/tests.py"], repo);
  assert.equal(tryCommit(repo, "add django tests.py").status, 0);
  run("git", ["rm", "register/tests.py"], repo);
  const djangoDelRes = tryCommit(repo, "delete django tests.py");
  assert.equal(djangoDelRes.status, 0);
  assert.match(djangoDelRes.stdout + djangoDelRes.stderr, /Notice: deleted test file/);

  // CR-05: anti-weakening diagnostic must NEVER echo raw staged line content (prevents secret leakage)
  const syntheticSecret = "ghp_1234567890abcdef1234567890abcdef1234";
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(repo, "src/leak.js"),
    `const token = "${syntheticSecret}"; // eslint-disable-next-line\n`,
  );
  run("git", ["add", "src/leak.js"], repo);
  const leakRes = tryCommit(repo, "secret plus suppression on same line");
  assert.notEqual(leakRes.status, 0);
  assert.match(leakRes.stderr, /secret-guard/);
  assert.match(leakRes.stderr, /anti-weakening-guard/);
  assert.equal(
    (leakRes.stdout + leakRes.stderr).includes(syntheticSecret),
    false,
    "pre-commit diagnostics must never print raw staged line content",
  );
  resetHardHead(repo);
});

test("REAL BARE-REMOTE PRE-PUSH: blocks pushing non-HEAD branch, blocks dirty working-tree fix, allows clean passing push and branch deletion", (t) => {
  const base = makeTempDir("ai-dev-kit-push-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const bare = path.join(base, "origin.git");
  fs.mkdirSync(bare, { recursive: true });
  run("git", ["init", "--bare"], bare);

  const repo = createGateRepo(base, "work");
  run("git", ["remote", "add", "origin", bare], repo);

  // Set verify.command to check src/check.mjs (exits 31 when broken, 0 when fixed)
  const gatesPath = path.join(repo, ".ai-dev-kit/gates.json");
  const cfg = JSON.parse(fs.readFileSync(gatesPath, "utf8"));
  cfg.verify.command = "node src/check.mjs";
  fs.writeFileSync(gatesPath, JSON.stringify(cfg, null, 2));
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  fs.writeFileSync(path.join(repo, "src/check.mjs"), "process.exit(0);\n");
  run("git", ["add", ".ai-dev-kit/gates.json", "src/check.mjs"], repo);
  assert.equal(tryCommit(repo, "setup passing verify").status, 0);

  // Push clean passing main -> SUCCEEDS
  let pushRes = run("git", ["push", "-u", "origin", "main"], repo);
  assert.equal(pushRes.status, 0, pushRes.stdout + pushRes.stderr);

  // Create a clean docs branch (HEAD = passing commit)
  run("git", ["branch", "docs"], repo);

  // Now create a broken branch with a failing commit (exit 31)
  run("git", ["checkout", "-b", "broken"], repo);
  fs.writeFileSync(path.join(repo, "src/check.mjs"), "process.exit(31);\n");
  run("git", ["add", "src/check.mjs"], repo);
  assert.equal(tryCommit(repo, "break check").status, 0);

  // 1. Direct push of broken branch -> BLOCKED with exit 31
  pushRes = run("git", ["push", "origin", "broken"], repo);
  assert.notEqual(pushRes.status, 0, "pushing broken branch directly must fail");
  assert.match(pushRes.stderr, /exit 31/);

  // 2. Fix src/check.mjs ONLY in working tree (uncommitted) and try pushing broken -> BLOCKED (dirty working tree)
  fs.writeFileSync(path.join(repo, "src/check.mjs"), "process.exit(0);\n");
  pushRes = run("git", ["push", "origin", "broken"], repo);
  assert.notEqual(pushRes.status, 0, "working-tree-only fix must NOT allow pushing broken commit");
  assert.match(pushRes.stderr, /uncommitted changes/);
  resetHardHead(repo);

  // 3. Switch to clean `docs` branch and push `broken:broken` -> BLOCKED (pushed commit != HEAD)
  run("git", ["checkout", "docs"], repo);
  pushRes = run("git", ["push", "origin", "broken:broken"], repo);
  assert.notEqual(pushRes.status, 0, "pushing non-HEAD broken branch from docs branch must be blocked");
  assert.match(pushRes.stderr, /do not match current HEAD/);

  // 4. Push clean `docs` branch -> SUCCEEDS, annotated tag on HEAD -> SUCCEEDS,
  //    annotated tag on non-HEAD `broken` -> BLOCKED, remote branch deletion `:docs` -> SUCCEEDS
  pushRes = run("git", ["push", "origin", "docs"], repo);
  assert.equal(pushRes.status, 0, pushRes.stdout + pushRes.stderr);

  run("git", ["tag", "-a", "v1.0.0", "-m", "release v1.0.0"], repo);
  pushRes = run("git", ["push", "origin", "v1.0.0"], repo);
  assert.equal(pushRes.status, 0, pushRes.stdout + pushRes.stderr);

  run("git", ["tag", "-a", "v0.0.1-broken", "-m", "tag on non-HEAD broken commit", "broken"], repo);
  pushRes = run("git", ["push", "origin", "v0.0.1-broken"], repo);
  assert.notEqual(pushRes.status, 0, "annotated tag targeting non-HEAD commit must be blocked");
  assert.match(pushRes.stderr, /do not match current HEAD/);

  pushRes = run("git", ["push", "origin", ":docs"], repo);
  assert.equal(pushRes.status, 0, pushRes.stdout + pushRes.stderr);
});
