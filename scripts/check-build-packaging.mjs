import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ignore from 'ignore';

const root = new URL('../', import.meta.url);
export const requiredBuildFiles = [
  'app/_layout.tsx', 'app/admin/access.tsx', 'package.json', 'package-lock.json',
  'scripts/check-release-readiness.mjs', 'scripts/release-backfill-gate.mjs',
  'scripts/apply-security-patches.mjs', 'patches/security-dependencies.json',
  'shared/galleryBuildingAssetsV2.json',
];
const excludedExamples = [
  '.env', '.env.production', '.env.local', 'credentials.json', 'signing.p12',
  'admin/src/App.tsx', 'admin/node_modules/example/index.js', 'node_modules/example/index.js',
  'artifacts/promo/gameplay.mov', 'artifacts/design/source.blend',
  'assets/app-store/screenshot.png', 'assets/models/raw.glb', 'models-dist/car.glb',
  'backup-artifacts/export.zip', 'ios/Pods/example/file', 'android/build/output.apk',
];

export function packagingFindings(rules) {
  const matcher = ignore().add(rules);
  return [
    ...requiredBuildFiles.filter(file => matcher.ignores(file)).map(file => `Required build file excluded: ${file}`),
    ...excludedExamples.filter(file => !matcher.ignores(file)).map(file => `Private/generated file not excluded: ${file}`),
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const findings = packagingFindings(readFileSync(new URL('.easignore', root), 'utf8'));
  for (const file of requiredBuildFiles) if (!existsSync(new URL(file, root))) findings.push(`Missing build file: ${file}`);
  const readJson = file => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
  for (const prefix of ['', 'admin/']) {
    const pkg = readJson(`${prefix}package.json`);
    const lock = readJson(`${prefix}package-lock.json`).packages[''];
    for (const key of ['dependencies', 'devDependencies', 'engines']) {
      const stable = value => JSON.stringify(Object.entries(value ?? {}).sort(([a], [b]) => a.localeCompare(b)));
      if (stable(pkg[key]) !== stable(lock[key])) findings.push(`${prefix}lockfile ${key} differs from package.json`);
    }
  }
  const node = readFileSync(new URL('.nvmrc', root), 'utf8').trim();
  const eas = readJson('eas.json');
  for (const profile of ['preview', 'production']) if (eas.build[profile].node !== node) findings.push(`EAS ${profile} Node differs from .nvmrc`);
  if (findings.length) { console.error(findings.join('\n')); process.exitCode = 1; }
  else console.log('Build packaging, lockfile declarations and Node profiles verified.');
}
