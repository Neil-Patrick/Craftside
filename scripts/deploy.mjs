// Deploys the site to Vercel from this machine (Vercel's servers cannot build it: the Minecraft textures and
// sounds are not in the repo, they come from your own installation via `npm run textures`).
//
//   npm run deploy                  build, package and deploy to production
//   npm run deploy -- --preview     deploy to a preview URL instead of production
//   npm run deploy -- --dry-run     build and package only; nothing is uploaded
//
// Steps: `npm run build` (which checks the textures first), then dist/ is copied into Vercel's prebuilt
// layout (.vercel/output/static + config.json) and uploaded with `vercel deploy --prebuilt`. This skips
// `vercel build`, which needs symlink rights on Windows (Developer Mode). The project must be linked once
// with `npx vercel link` (creates .vercel/project.json; .vercel/ is gitignored).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const dryRun = args.includes('--dry-run');

function fail(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

/** Runs a command in the project folder, showing its output; stops the deploy if it fails. */
function run(command, commandArgs) {
  console.log(`\n> ${command} ${commandArgs.join(' ')}`);
  // shell: npm and npx are .cmd files on Windows.
  const result = spawnSync(command, commandArgs, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) fail(`"${command} ${commandArgs.join(' ')}" failed (exit code ${result.status ?? 'none'}). Nothing was deployed.`);
}

if (!dryRun && !existsSync(join(root, '.vercel/project.json'))) {
  fail('This folder is not linked to a Vercel project yet. Run "npx vercel link" once, then try again.');
}

run('npm', ['run', 'build']);

const output = join(root, '.vercel/output');
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
cpSync(join(root, 'dist'), join(output, 'static'), { recursive: true });
writeFileSync(join(output, 'config.json'), JSON.stringify({ version: 3 }) + '\n');
console.log(`\nPackaged dist/ into ${join('.vercel', 'output')} (static site).`);

if (dryRun) {
  console.log('Dry run: nothing was uploaded.');
} else {
  run('npx', ['vercel', 'deploy', '--prebuilt', ...(preview ? [] : ['--prod'])]);
}
