import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
function files(root: string): string[] {
  return readdirSync(root, {withFileTypes:true}).flatMap(item => item.isDirectory() ? files(join(root,item.name)) : item.name.endsWith('.tsx') ? [join(root,item.name)] : []);
}
it('routes native text and input JSX through scaling wrappers, except icon glyphs', () => {
  const exceptions = new Set(['components/ui/LocalizedText.tsx','components/ui/LocalizedTextInput.tsx','components/ui/AppIcon.tsx']);
  const bypass: string[] = [];
  for (const path of [...files('app'),...files('components')]) {
    if (exceptions.has(path)) continue;
    const source=ts.createSourceFile(path,readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    const names=new Set<string>();
    for(const n of source.statements) if(ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && n.moduleSpecifier.text==='react-native') {
      const bindings=n.importClause?.namedBindings;
      if(bindings && ts.isNamedImports(bindings)) for(const x of bindings.elements) if(['Text','TextInput'].includes((x.propertyName??x.name).text)) names.add(x.name.text);
    }
    function visit(n: ts.Node) {
      if((ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n)) && names.has(n.tagName.getText(source))) bypass.push(`${path}:${source.getLineAndCharacterOfPosition(n.getStart()).line+1}`);
      ts.forEachChild(n,visit);
    }
    visit(source);
  }
  expect(bypass).toEqual([]);
});
