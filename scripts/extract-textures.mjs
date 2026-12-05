// Copies only the textures and sounds listed in scripts/textures.json from the local Minecraft
// install into public/assets/mc/ (gitignored). Never commit the output.
// Textures come from the version jar; sounds from the launcher's asset store (assets/indexes + objects).
//
//   npm run textures                 extract
//   node scripts/extract-textures.mjs --check   verify the output is complete (used by prebuild)
//
// Jar location: set CRAFTSIDE_MC_JAR to override the default launcher path.
// Assets folder: found next to the jar (<.minecraft>/assets); set CRAFTSIDE_MC_ASSETS to override.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openZip } from './lib/zip.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(root, 'scripts/textures.json'), 'utf8'));
const outDir = join(root, config.outputDir);
const manifestPath = join(outDir, 'manifest.json');

function fail(lines) {
  console.error(['', ...lines.map((l) => `  ${l}`), ''].join('\n'));
  process.exit(1);
}

function defaultJarPath(version) {
  const rel = join('versions', version, `${version}.jar`);
  if (process.platform === 'win32') {
    return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), '.minecraft', rel);
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'minecraft', rel);
  }
  return join(homedir(), '.minecraft', rel);
}

/** "particle/sga_a" -> "block/sga_a": the flat output path (no .png) for an entry in `flatten`. */
function flatName(file) {
  return `${config.flattenDir ?? ''}${basename(file)}`;
}

function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  return new RegExp(`^${escaped}\\.png$`);
}

/** Reads the sounds listed in the config from the launcher's asset store. Returns [path, bytes] pairs. */
function readSounds(jarPath) {
  const v = config.minecraftVersion;
  const env = config.assetsEnvVar;
  const envPath = process.env[env];
  // <.minecraft>/versions/<v>/<v>.jar -> <.minecraft>/assets
  const assetsDir = envPath ? resolve(envPath) : join(dirname(jarPath), '..', '..', 'assets');
  const versionJson = join(dirname(jarPath), `${v}.json`);
  const howToFix = [
    `Play Java Edition ${v} once in the Minecraft Launcher so it downloads its sounds,`,
    `or point ${env} at the launcher's assets folder (the one with indexes/ and objects/).`,
  ];

  if (!existsSync(versionJson)) fail([`Version file not found: ${versionJson}`, '', ...howToFix]);
  const indexId = JSON.parse(readFileSync(versionJson, 'utf8')).assetIndex?.id;
  const indexPath = join(assetsDir, 'indexes', `${indexId}.json`);
  if (!indexId || !existsSync(indexPath)) {
    fail([`Sound index not found: ${indexPath}`, ...(envPath ? [`${env} is set to ${assetsDir}.`] : []), '', ...howToFix]);
  }

  const objects = JSON.parse(readFileSync(indexPath, 'utf8')).objects ?? {};
  const found = [];
  const missing = [];
  for (const sound of config.sounds ?? []) {
    const hash = objects[`minecraft/sounds/${sound}.ogg`]?.hash;
    const file = hash && join(assetsDir, 'objects', hash.slice(0, 2), hash);
    if (file && existsSync(file)) found.push([sound, readFileSync(file)]);
    else missing.push(sound);
  }
  if (missing.length) {
    fail([`These sounds are not in ${assetsDir}:`, ...missing.map((m) => `  - ${m}`), '', ...howToFix]);
  }
  return found;
}

function extract() {
  const envPath = process.env[config.jarEnvVar];
  const jarPath = envPath ? resolve(envPath) : defaultJarPath(config.minecraftVersion);

  if (!existsSync(jarPath)) {
    const v = config.minecraftVersion;
    const env = config.jarEnvVar;
    fail(
      envPath
        ? [`Minecraft jar not found: ${jarPath}`, '', `${env} is set, but that file does not exist.`]
        : [
            `Minecraft jar not found: ${jarPath}`,
            '',
            `Open the Minecraft Launcher and play Java Edition ${v} once so it is downloaded,`,
            `or point ${env} at a ${v} jar, for example:`,
            `  PowerShell:  $env:${env}="D:\\path\\to\\${v}.jar"; npm run textures`,
            `  bash:        ${env}=/path/to/${v}.jar npm run textures`,
          ],
    );
  }

  let zip;
  try {
    zip = openZip(jarPath);
  } catch (err) {
    fail([`Could not read ${jarPath}`, err.message]);
  }

  const prefix = config.sourceDir;
  const wanted = config.files.map((f) => `${f}.png`);
  const missing = wanted.filter((f) => !zip.names.includes(prefix + f));

  for (const pattern of config.patterns) {
    const re = globToRegExp(pattern);
    const matches = zip.names
      .filter((n) => n.startsWith(prefix) && re.test(n.slice(prefix.length)))
      .map((n) => n.slice(prefix.length))
      .sort();
    if (matches.length === 0) missing.push(`${pattern} (no matches)`);
    wanted.push(...matches);
  }

  // Copied under their file name only, into flattenDir (the 3D model expects one flat folder).
  const flatten = (config.flatten ?? []).map((f) => [`${f}.png`, `${flatName(f)}.png`]);
  missing.push(...flatten.filter(([src]) => !zip.names.includes(prefix + src)).map(([src]) => src));
  const outputs = new Set(wanted);
  for (const [src, dest] of flatten) {
    if (outputs.has(dest)) fail([`textures.json: ${src} would overwrite ${dest}. Rename or remove one of them.`]);
    outputs.add(dest);
  }

  if (missing.length) {
    fail([
      `These textures are not in ${jarPath}:`,
      ...missing.map((m) => `  - ${m}`),
      '',
      `Check scripts/textures.json, or that the jar is version ${config.minecraftVersion}.`,
    ]);
  }

  const sounds = readSounds(jarPath);

  // Start clean so textures removed from the config also disappear from the output.
  rmSync(outDir, { recursive: true, force: true });
  const copies = [...wanted.map((f) => [f, f]), ...flatten];
  for (const [src, file] of copies) {
    const dest = join(outDir, file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, zip.read(prefix + src));
  }
  const manifest = {
    note: 'Generated by npm run textures. Minecraft assets: do not commit.',
    minecraftVersion: config.minecraftVersion,
    files: copies.map(([, f]) => f.replace(/\.png$/, '')),
    sounds: sounds.map(([path]) => path),
  };
  for (const [path, bytes] of sounds) {
    const dest = join(outDir, 'sounds', `${path}.ogg`);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(`Copied ${copies.length} textures from ${jarPath}`);
  console.log(`and ${sounds.length} sounds from the launcher's assets folder`);
  console.log(`to ${config.outputDir} (gitignored).`);
}

function check() {
  const rerun = 'Run "npm run textures" first (see README: Setup).';
  if (!existsSync(manifestPath)) {
    fail([`No textures found in ${config.outputDir}.`, rerun]);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const problems = [];
  if (manifest.minecraftVersion !== config.minecraftVersion) {
    problems.push(`extracted from ${manifest.minecraftVersion}, config wants ${config.minecraftVersion}`);
  }
  for (const f of config.files) {
    if (!manifest.files.includes(f)) problems.push(`${f} is listed in textures.json but was not extracted`);
  }
  for (const f of config.flatten ?? []) {
    if (!manifest.files.includes(flatName(f))) problems.push(`${f} is listed in textures.json but was not extracted`);
  }
  for (const pattern of config.patterns) {
    const re = globToRegExp(pattern);
    if (!manifest.files.some((f) => re.test(`${f}.png`))) problems.push(`nothing extracted for ${pattern}`);
  }
  for (const f of manifest.files) {
    if (!existsSync(join(outDir, `${f}.png`))) problems.push(`${f}.png is missing`);
  }
  const sounds = manifest.sounds ?? [];
  for (const f of config.sounds ?? []) {
    if (!sounds.includes(f)) problems.push(`sound ${f} is listed in textures.json but was not extracted`);
  }
  for (const f of sounds) {
    if (!existsSync(join(outDir, 'sounds', `${f}.ogg`))) problems.push(`sounds/${f}.ogg is missing`);
  }
  if (problems.length) {
    fail(['Extracted textures are out of date:', ...problems.map((p) => `  - ${p}`), '', rerun]);
  }
  console.log(
    `Textures OK (${manifest.files.length} textures, ${sounds.length} sounds, Minecraft ${manifest.minecraftVersion}).`,
  );
}

if (process.argv.includes('--check')) check();
else extract();
