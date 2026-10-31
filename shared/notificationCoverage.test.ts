// @vitest-environment node
import { expect,test } from 'vitest';
import ts from 'typescript';
import { readdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { notificationTypes } from './notificationPreferences';
test('every emitted literal notification type has its own setting',()=>{
 const missing:string[]=[];
 function walk(directory:string){
  for(const entry of readdirSync(directory,{withFileTypes:true})){
   const path=join(directory,entry.name);
   if(entry.isDirectory()){if(entry.name!=='_generated')walk(path);continue;}
   if(!path.endsWith('.ts')||path.endsWith('.test.ts'))continue;
   const source=ts.createSourceFile(path,readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true);
   function check(value:ts.Expression){
    if(ts.isStringLiteral(value)&&!Object.hasOwn(notificationTypes,value.text))missing.push(`${path}: ${value.text}`);
    if(ts.isConditionalExpression(value)){check(value.whenTrue);check(value.whenFalse);}
   }
   function visit(node:ts.Node){
    if(ts.isCallExpression(node)&&['notify','insertNotification'].includes(node.expression.getText(source))){
     const argument=node.arguments[1];
     if(argument&&ts.isObjectLiteralExpression(argument))for(const property of argument.properties){
      if(ts.isPropertyAssignment(property)&&property.name.getText(source)==='type')check(property.initializer);
     }
    }
    ts.forEachChild(node,visit);
   }
   visit(source);
  }
 }
 walk('convex');expect(missing).toEqual([]);
});
