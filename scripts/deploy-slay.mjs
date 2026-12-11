#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readFile, realpath } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const options = {};
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index++) {
  const argument = args[index];
  if (['--dry-run', '--skip-build', '--help'].includes(argument)) options[argument] = true;
  else if (
    ['--repo', '--source', '--message'].includes(argument) &&
    args[index + 1] &&
    !args[index + 1].startsWith('--')
  )
    options[argument] = args[++index];
  else {
    console.error(`Unknown or incomplete option: ${argument}`);
    process.exit(1);
  }
}

if (options['--help']) {
  console.log(`Build, copy, commit, and push Slay to GitHub Pages.

Usage: npm run deploy -- [--message "Deploy Slay prototype"]
  --repo PATH     Pages checkout (default: sibling vectorsaur-live)
  --source PATH   Game checkout (default: magitower)
  --skip-build    Use the verified current release in dist/release
  --dry-run       Validate and show the plan without changing the Pages repo

From the Pages repo: node scripts/deploy-slay.mjs`);
  process.exit(0);
}

const ownRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const inGame = existsSync(join(ownRoot, 'src/game/engine.ts'));
const sourceDir = resolve(
  options['--source'] ??
    process.env.SLAY_SOURCE_DIR ??
    (inGame ? ownRoot : join(ownRoot, '../magitower')),
);
const repoDir = resolve(
  options['--repo'] ??
    process.env.SLAY_PAGES_REPO ??
    (inGame ? join(ownRoot, '../vectorsaur-live') : ownRoot),
);
const paths = ['prototypes/slay', 'scripts/deploy-slay.mjs', 'SLAY_DEPLOY.md'];

function git(args, inherit = false) {
  const result = spawnSync('git', ['-C', repoDir, ...args], {
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      inherit
        ? `git ${args[0]} failed (${result.status}).`
        : result.stderr.trim() || `git ${args[0]} failed.`,
    );
  return result.stdout?.trim() ?? '';
}

async function deploy() {
  if (!existsSync(join(sourceDir, 'scripts/build-release.mjs')))
    throw new Error(`Game source not found: ${sourceDir}`);
  if ((await realpath(git(['rev-parse', '--show-toplevel']))) !== (await realpath(repoDir)))
    throw new Error('The Pages path must be the repository root.');
  if (git(['branch', '--show-current']) !== 'main')
    throw new Error('Deploy from the Pages main branch.');
  const origin = git(['remote', 'get-url', 'origin']);
  if (!/github\.com[:/]ForzenAcademy\/forzenacademy\.github\.io(?:\.git)?$/i.test(origin))
    throw new Error(`Unexpected Pages origin: ${origin}`);
  if (git(['status', '--porcelain']))
    throw new Error(
      'The Pages checkout has uncommitted changes. Commit or stash them before deploying.',
    );
  if (!existsSync(join(repoDir, '.nojekyll')))
    throw new Error('Expected the Pages repository’s .nojekyll file.');

  const { buildRelease, verifyRelease, RELEASE_DIR } = await import(
    pathToFileURL(join(sourceDir, 'scripts/build-release.mjs')).href
  );
  const release = options['--skip-build'] ? await verifyRelease() : await buildRelease();
  const target = join(repoDir, paths[0]);
  console.log(`Release: ${release.manifest.sha256}`);
  console.log(`Copy ${release.files.length} release files to ${target}`);
  console.log(`Commit only: ${paths.join(', ')}`);
  console.log('Push: origin main');
  if (options['--dry-run']) {
    console.log('Dry run complete; Pages checkout unchanged.');
    return;
  }

  git(['fetch', 'origin', 'main'], true);
  if (git(['rev-list', '--count', 'origin/main..HEAD']) !== '0')
    throw new Error(
      'Local main has unpublished commits. Refusing to include unrelated commits in the deployment.',
    );
  git(['merge', '--ff-only', 'origin/main'], true);
  if (git(['status', '--porcelain']))
    throw new Error('The Pages checkout changed during the build.');
  await mkdir(target, { recursive: true });
  // Retain old hashed assets so a cached index can finish loading during rollout.
  await cp(RELEASE_DIR, target, { recursive: true, force: true });
  for (const file of release.files) {
    const copied = await readFile(join(target, relative(RELEASE_DIR, file)));
    if (!copied.equals(await readFile(file))) throw new Error(`Incomplete release copy: ${file}`);
  }
  await mkdir(join(repoDir, 'scripts'), { recursive: true });
  await copyFile(join(sourceDir, 'scripts/deploy.mjs'), join(repoDir, paths[1]));
  await copyFile(join(sourceDir, 'DEPLOY.md'), join(repoDir, paths[2]));
  git(['add', '--', ...paths]);
  const changed = git(['diff', '--cached', '--name-only', '--', ...paths]);
  if (!changed) {
    console.log('Slay is already current; nothing to commit or push.');
    return;
  }
  console.log(changed);
  git(['commit', '-m', options['--message'] ?? 'Deploy Slay prototype', '--', ...paths], true);
  git(['push', 'origin', 'main'], true);
  console.log(`Pushed ${git(['rev-parse', '--short', 'HEAD'])}`);
  console.log('GitHub Pages URL: https://www.forzenacademy.com/prototypes/slay/');
}

try {
  await deploy();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
