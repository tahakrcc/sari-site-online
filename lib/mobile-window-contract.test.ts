import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

function files(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(root, entry.name)) : entry.name.endsWith('.tsx') ? [join(root, entry.name)] : []);
}
function parse(path: string) {
  return ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function openings(root: ts.Node): (ts.JsxOpeningElement | ts.JsxSelfClosingElement)[] {
  const found: (ts.JsxOpeningElement | ts.JsxSelfClosingElement)[] = [];
  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) found.push(node);
    ts.forEachChild(node, visit);
  }
  visit(root);
  return found;
}
function prop(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement, name: string) {
  return node.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name);
}
const windows = [...files('app'), ...files('components')].flatMap((path) => {
  const source = parse(path);
  return openings(source).filter((node) => node.tagName.getText() === 'Modal').map((node) => ({
    name: `${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
    node, source,
  }));
});

describe('all mobile modal entry points', () => {
  it.each(windows)('$name uses the window provider and declares a back handler', ({ node, source }) => {
    const sharedImport = source.statements.some((statement) => ts.isImportDeclaration(statement)
      && statement.moduleSpecifier.getText().includes('/AppModal')
      && statement.importClause?.namedBindings?.getText().includes('AppModal as Modal'));
    expect(sharedImport).toBe(true);
    expect(prop(node, 'onRequestClose')).toBeDefined();
  });
});

describe('mobile layout wiring regressions', () => {
  it.each(['app/players.tsx', 'app/galleries.tsx', 'app/inventory.tsx', 'app/gallery/district.tsx', 'app/market/index.tsx', 'app/profile/showcase.tsx'])(
    '%s opts its searchable viewport into keyboard resizing', (path) => {
      const screens = openings(parse(path)).filter((n) => n.tagName.getText() === 'ScreenSafeArea');
      expect(screens.length).toBeGreaterThan(0);
      for (const screen of screens) expect(prop(screen, 'keyboardAvoiding')).toBeDefined();
    },
  );
  it.each(['app/(tabs)/create.tsx', 'components/vehicle/PhotoStudioModal.tsx'])(
    '%s protects the side edges of native sheets', (path) => {
      const safe = openings(parse(path)).filter((n) => n.tagName.getText() === 'SafeAreaView');
      expect(safe.length).toBeGreaterThan(0);
      for (const node of safe) {
        expect(prop(node, 'edges')?.getText()).toContain("'left'");
        expect(prop(node, 'edges')?.getText()).toContain("'right'");
      }
    },
  );
  it.each(['app/(tabs)/index.tsx', 'app/(tabs)/listings.tsx'])(
    '%s gets drawer insets inside the modal rather than from the tab screen', (path) => {
      const source = readFileSync(path, 'utf8');
      expect(source).not.toContain('useSafeAreaInsets');
      const drawer = openings(parse(path)).find((n) => n.tagName.getText() === 'ModalDrawerFrame');
      expect(drawer).toBeDefined();
      if (path.includes('listings')) expect(prop(drawer!, 'keyboard')).toBeDefined();
    },
  );
  it.each(['app/search.tsx', 'app/(tabs)/index.tsx'])(
    '%s resizes its search results without duplicating its tab bar safe area', (path) => {
      const nodes = openings(parse(path));
      const keyboard = nodes.find((n) => n.tagName.getText() === 'KeyboardAvoidingView');
      expect(keyboard).toBeDefined();
      expect(prop(keyboard!, 'automaticOffset')).toBeDefined();
      expect(nodes.some((n) => prop(n, 'keyboardShouldPersistTaps')?.getText().includes('handled'))).toBe(true);
    },
  );
  it('trade confirmation reads modal safe area below the window provider', () => {
    const source = readFileSync('components/vehicle/TradeConfirmation.tsx', 'utf8');
    expect(source).not.toContain('useSafeAreaInsets');
    expect(openings(parse('components/vehicle/TradeConfirmation.tsx')).some((n) => n.tagName.getText() === 'SafeAreaView')).toBe(true);
  });
  it('location picker measures all safe edges through its modal frame', () => {
    const source = readFileSync('components/ui/LocationPicker.tsx', 'utf8');
    expect(source).not.toContain('useSafeAreaInsets');
    expect(openings(parse('components/ui/LocationPicker.tsx')).some((n) => n.tagName.getText() === 'KeyboardModalFrame')).toBe(true);
  });
  it('conversation sheets no longer inherit the underlying screen bottom inset', () => {
    const source = readFileSync('app/conversation/[id].tsx', 'utf8');
    expect(source).not.toContain('bottomInset');
    const safe = openings(parse('app/conversation/[id].tsx')).find((n) => n.tagName.getText() === 'SafeAreaView');
    expect(prop(safe!, 'edges')?.getText()).toContain("'bottom'");
  });
});
