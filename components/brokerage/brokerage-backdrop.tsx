import { useState } from 'react';
import { StyleSheet,View } from 'react-native';
import { Image } from 'expo-image';
import { brokerageFallback,brokerageScenes,brokerageFullScenes,brokerageFullSceneExpressions } from './brokerage-assets';
import { selectBrokerageScene } from '@/lib/brokerageBackdrop';
type Seller=keyof typeof brokerageScenes;
type Expression=keyof typeof brokerageScenes.murat.expressions;
/** Remount this component when the session/seller changes; never retain another NPC. */
export function BrokerageBackdrop({seller,expression}:{seller:Seller|null;expression:Expression}){
 const [failed,setFailed]=useState<ReadonlySet<number>>(()=>new Set());
 const scene=selectBrokerageScene<number>(seller?brokerageFullScenes[seller]:undefined,seller?brokerageFullSceneExpressions[seller]?.[expression]:undefined,brokerageFallback,failed);
 return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{backgroundColor:'#25362e'}]}>
  <Image source={scene} recyclingKey={`${seller??'fallback'}:${scene}`} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top right" onError={()=>setFailed(previous=>previous.has(scene)?previous:new Set([...previous,scene]))}/>
 </View>;
}
