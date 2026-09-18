import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';

const ROOT = process.cwd();

function sourceFiles(): string[] {
  return execFileSync('rg', ['--files', 'app', 'components', 'providers'])
    .toString()
    .split('\n')
    .filter((file) => /\.tsx?$/u.test(file) && !file.includes('/generated/'));
}

describe('user-facing error source guard', () => {
  test('does not use the native Alert directly', () => {
    const offenders = sourceFiles().filter((file) => {
      const source = readFileSync(`${ROOT}/${file}`, 'utf8');
      return /import\s*\{[^}]*\bAlert\b[^}]*\}\s*from\s*['"]react-native['"]/su.test(source);
    });
    expect(offenders).toEqual([]);
  });

  test('does not pass a caught error message directly to a visible error state', () => {
    const unsafe = /(?:set(?:Error|Message)|Alert\.alert)\([^;\n]*(?:error|reason|cause|err|e)\.message/u;
    const offenders = sourceFiles().filter((file) => unsafe.test(readFileSync(`${ROOT}/${file}`, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
