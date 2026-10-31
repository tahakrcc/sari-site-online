import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { revealBrokerageSpeech } from '@/lib/brokerageSpeech';

/** Mounted for one reply; old messages render immediately without sound. */
export function BrokerageSpeech({text,animate,onComplete}:{text:string;animate:boolean;onComplete:()=>void}) {
 const reducedMotion=useReducedMotion();
 const [reader,setReader]=useState(false),[visible,setVisible]=useState(animate?'':text);
 const completion=useRef(onComplete);completion.current=onComplete;
 const control=useRef<ReturnType<typeof revealBrokerageSpeech>|null>(null);
 useEffect(()=>{
  let alive=true;
  void AccessibilityInfo.isScreenReaderEnabled().then(value=>{if(alive)setReader(value);});
  const subscription=AccessibilityInfo.addEventListener('screenReaderChanged',setReader);
  return()=>{alive=false;subscription.remove();};
 },[]);
 useEffect(()=>{
  if(!animate){setVisible(text);return;}
  if(reducedMotion||reader){setVisible(text);completion.current();return;}
  const reveal=revealBrokerageSpeech(text,setVisible,()=>completion.current());
  control.current=reveal;
  return()=>{reveal.cancel();control.current=null;};
 },[text,animate,reducedMotion,reader]);
 return <Pressable disabled={!animate} accessibilityRole={animate?'button':undefined} accessibilityLabel={text} accessibilityHint={animate?'Cevabın tamamını göster':undefined} onPress={()=>control.current?.finish()}>
  <Text accessible={false} style={styles.text}>{visible||' '}</Text>
 </Pressable>;
}
const styles=StyleSheet.create({text:{fontSize:14,lineHeight:20,color:'#172421'}});
