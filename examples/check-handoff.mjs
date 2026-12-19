import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const sandbox = mkdtempSync(join(tmpdir(), 'agentshift-demo-'));
try {
  const home = join(sandbox, 'home');
  const repo = join(sandbox, 'repo');
  mkdirSync(home);
  mkdirSync(repo);
  // Do not inherit any Git override that could target the caller's checkout.
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    XDG_CONFIG_HOME: home,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(home, '.gitconfig'),
    GIT_TEMPLATE_DIR: home,
    GIT_TERMINAL_PROMPT: '0',
  };
  function run(command, args, expectedCode) {
    const result = spawnSync(command, args, { cwd: repo, env, encoding: 'utf8', timeout: 10000 });
    if (result.error) throw result.error;
    assert.equal(result.status, expectedCode, result.stderr || `Unexpected exit from ${command}`);
    return result;
  }
  function check(label, code, expected, {strict = false} = {}) {
    const result = run(process.execPath, [cli, 'import', '--check', '--json', ...(strict ? ['--require-current'] : [])], code);
    if (expected) {
      assert.deepEqual(JSON.parse(result.stdout), expected);
      console.log(`${label} (exit ${code}): ${result.stdout.trim()}`);
    } else {
      assert.equal(result.stdout, '');
      assert.ok(result.stderr.trim());
      console.log(`${label} (exit ${code}): no JSON on stdout`);
    }
  }

  run('git', ['init', '--quiet'], 0);
  check('No snapshot yet', 1);
  run(process.execPath, [cli, 'export', '--task', 'Review sample catalog', '--next', 'Check SKU grouping'], 0);
  check('Immediately after export', 0, {
    version: 1, status: 'no_drift_detected', changes: [], unavailable: [],
  });
  check('Strict check with complete snapshot', 0, {
    version: 1, status: 'no_drift_detected', changes: [], unavailable: [],
  }, {strict: true});
  const snapshotDir = join(home, '.agentshift');
  const snapshots = readdirSync(snapshotDir);
  assert.equal(snapshots.length, 1);
  const snapshotFile = join(snapshotDir, snapshots[0]);
  const original = readFileSync(snapshotFile, 'utf8');
  const legacy = JSON.parse(original);
  delete legacy.git.submoduleStamp;
  writeFileSync(snapshotFile, JSON.stringify(legacy));
  check('Strict check with older snapshot', 1, null, {strict: true});
  const human = run(process.execPath, [cli, 'import', '--check', '--require-current'], 1);
  assert.equal(human.stdout, '');
  assert.match(human.stderr, /Snapshot lacks current Git checks: submodule commits[.]/);
  assert.match(human.stderr, /Run agentshift export again in this checkout/);
  assert.doesNotMatch(human.stderr, /Review sample catalog|Check SKU grouping/);
  console.log('Strict text check with older snapshot (exit 1): names the missing check without showing the handoff');
  writeFileSync(snapshotFile, original);
  writeFileSync(join(repo, 'products.txt'), 'A1\n');
  check('New file after export', 3, {
    version: 1, status: 'drift', changes: ['working_tree'], unavailable: [],
  }, {strict: true});
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
