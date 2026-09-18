import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCE_ROOTS = ['app', 'components', 'hooks'];

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return ['.ts', '.tsx'].includes(extname(entry.name)) ? [path] : [];
  });
}

describe('merkezi gezinme kullanımı', () => {
  it('ekranların Expo Router yönlendiricisini doğrudan kullanmasına izin vermez', () => {
    const offenders = SOURCE_ROOTS.flatMap(sourceFiles)
      .filter((path) => {
        const source = readFileSync(path, 'utf8');
        return (
          /import\s*\{[^}]*\buseRouter\b[^}]*\}\s*from\s*['"]expo-router['"]/.test(source) ||
          /import\s*\{[^}]*\brouter\b[^}]*\}\s*from\s*['"]expo-router['"]/.test(source)
        );
      })
      .map((path) => relative(process.cwd(), path));

    expect(offenders).toEqual([]);
  });
});
