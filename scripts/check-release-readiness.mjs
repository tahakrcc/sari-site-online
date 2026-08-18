import { readFileSync } from 'node:fs';

const mustCheck = process.env.EAS_BUILD_PROFILE === 'production' || process.env.RELEASE_CHECK === '1';
if (!mustCheck) {
  console.log('Release readiness check skipped outside the production profile.');
  process.exit(0);
}

const files = ['components/auth/AuthGate.tsx', 'convex/players.ts', 'lib/legal.ts'];
const forbidden = [
  'ÖRNEK OYUN TEKNOLOJİLERİ',
  'SAMPLE GAME TECHNOLOGIES',
  'support@example.com',
  'kvkk@example.com',
  'privacy@example.com',
  'sample-2026-08-v1',
];
const findings = [];
for (const file of files) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  for (const marker of forbidden) if (source.includes(marker)) findings.push(`${file}: ${marker}`);
}

if (findings.length) {
  console.error('Production build blocked: release legal content still contains sample values.');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}
console.log('Release legal-content check passed.');
