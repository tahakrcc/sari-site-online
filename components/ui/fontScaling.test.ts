import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ platform: 'android', preferred: 1, system: 1, nested: false }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), useContext: () => s.nested }));
vi.mock('@/store/settings', () => ({ useSettings: (fn: any) => fn({ fontScale: s.preferred }) }));
function flatten(value: any): any { return Array.isArray(value) ? Object.assign({}, ...value.map(flatten)) : value ?? {}; }
vi.mock('react-native', () => ({ Text: 'Text', TextInput: 'Input', StyleSheet: { flatten: (v: any) => flatten(v) }, Platform: { get OS() { return s.platform; } }, useWindowDimensions: () => ({ width: 320, height: 640, fontScale: s.system }) }));
import { LocalizedText } from './LocalizedText';
import { LocalizedTextInput } from './LocalizedTextInput';
vi.stubGlobal('React', React);
const input = (props: any) => (LocalizedTextInput as any).render(props, null);
beforeEach(() => { s.preferred = 1; s.system = 1; s.nested = false; });
it.each(['android','ios'].flatMap(platform => [1,1.15,1.3].map(scale => ({platform,scale}))))('scales default text, styled text and inputs on $platform at $scale', ({platform,scale}) => {
  s.platform = platform; s.preferred = scale;
  const root = LocalizedText({ children: 'Metin' });
  expect(flatten(root.props.style).fontSize).toBe(Math.round(14 * scale));
  const styled = LocalizedText({ style: {fontSize:16,lineHeight:24},children:'Metin' });
  expect(flatten(styled.props.style)).toMatchObject({fontSize:Math.round(16*scale),lineHeight:Math.round(24*scale)});
  const field = input({ style:{fontSize:16,lineHeight:24,height:40,paddingVertical:12,borderWidth:1},value:'Uzun metin' });
  const style = flatten(field.props.style);
  expect(style.fontSize).toBe(Math.round(16*scale));
  expect(style.height).toBeUndefined();
  expect(style.minHeight).toBeGreaterThanOrEqual(Math.round(24*scale)+26);
  expect(field.props.allowFontScaling).toBe(false);
});
it.each(['android','ios'])('does not multiply app and system scales on %s', platform => {
  s.platform=platform; s.preferred=1.3; s.system=1.3;
  expect(flatten(LocalizedText({style:{fontSize:20}}).props.style).fontSize).toBe(26);
  expect(flatten(input({style:{fontSize:20}}).props.style).fontSize).toBe(26);
});
it('preserves inherited font size in nested text without scaling twice', () => {
  s.nested=true; s.preferred=1.3;
  expect(flatten(LocalizedText({children:'₺'}).props.style).fontSize).toBeUndefined();
  expect(flatten(LocalizedText({style:{fontSize:10}}).props.style).fontSize).toBe(13);
});
it('keeps multiline inputs tall enough and preserves ref and editing props', () => {
  s.preferred=1.3; const change=vi.fn(); const ref={current:null};
  const field=(LocalizedTextInput as any).render({multiline:true,onChangeText:change,style:{fontSize:24,height:80,maxHeight:30,padding:10}},ref);
  const style=flatten(field.props.style);
  expect(style.minHeight).toBe(80); expect(style.maxHeight).toBe(80);
  expect(field.props.multiline).toBe(true); expect(field.props.onChangeText).toBe(change); expect(field.props.ref).toBe(ref);
});
it('updates with system changes while app scaling still works when native scaling is disabled', () => {
  s.system=1.3;
  expect(flatten(input({style:{fontSize:20}}).props.style).fontSize).toBe(26);
  s.preferred=1.15;
  expect(flatten(input({allowFontScaling:false,style:{fontSize:20}}).props.style).fontSize).toBe(23);
});
