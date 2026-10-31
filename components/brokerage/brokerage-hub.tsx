import type { ReactNode } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { BrokerageSearchMap, type SearchMapProps } from './brokerage-search-map';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { BrokerageButton as Button } from './brokerage-controls';
import { brokerageTime } from '@/lib/brokerage-status';
import { formatPrice } from '@/data/mock';

type Props = SearchMapProps & {
  balance: number; searching: boolean; loading: boolean; remaining: number | null;
  quotaLabel?: string;
  title: string; subtitle: string; actionLabel: string; disabled: boolean;
  error?: string; onAction: () => void; onSkills: () => void; onHistory: () => void;
  secondaryLabel?: string; onSecondary?: () => void;
  stageLabel?: string; stageMinHeight?: number; children?: ReactNode;
};

/** The illustration yields space first; actions stay outside the flexible stage. */
export function BrokerageHub(p: Props) {
  return <View style={styles.root}>
    <View style={styles.identity}>
      <Image source={require('@/assets/images/brokerage/brokerage-emblem-v1.png')} style={{ width: 44, height: 44 }} resizeMode="contain" />
      <View style={{ flex: 1 }}><Text style={styles.eyebrow}>BAĞLANTI AĞIN</Text><Text style={styles.name}>Simsarlık merkezi</Text></View>
      <View><Text style={[styles.eyebrow,{textAlign:'right'}]}>BAKİYE</Text><Text style={styles.balance}>{formatPrice(p.balance)}</Text></View>
    </View>
    <View style={[styles.stage, p.stageMinHeight !== undefined && { minHeight: p.stageMinHeight }]}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <BrokerageSearchMap key={p.sessionId ?? 'idle'} {...p}/>
      </View>
      <View style={styles.center}>
        {p.loading || p.searching ? <ActivityIndicator color="#ffd21c" accessibilityLabel={p.loading?'Yükleniyor':'Satıcıya gidiliyor'}/> : <Text style={styles.marker}>⌖</Text>}
        {p.searching && <Text style={styles.clock}>{brokerageTime(p.remaining)}</Text>}
        <Text style={styles.stageLabel}>{p.stageLabel ?? (p.loading?'BAĞLANIYOR':p.searching?'SATICIYA GİDİLİYOR':p.actionLabel==='Satıcıyla görüş'?'ARAÇ BULUNDU':p.actionLabel==='Görüşmeye dön'?'GÖRÜŞMEN HAZIR':'YENİ BİR FIRSAT')}</Text>
      </View>
    </View>
    <View style={styles.actions}>
      {p.quotaLabel && <Text style={styles.quota}>{p.quotaLabel}</Text>}
      <Text style={styles.title}>{p.title}</Text>
      <Text style={styles.subtitle}>{p.subtitle}</Text>
      {p.children}
      {!!p.error && <Text accessibilityRole="alert" style={{color:'#ad2633',fontSize:12}}>{p.error}</Text>}
      <Button primary disabled={p.disabled || p.loading} onPress={p.onAction}>{p.actionLabel}</Button>
      {p.onSecondary && <Button onPress={p.onSecondary}>{p.secondaryLabel}</Button>}
    </View>
    <View style={styles.links}>
      <View style={{flex:1}}><Button onPress={p.onSkills}>↗  Yetenekler</Button></View>
      <View style={{flex:1}}><Button onPress={p.onHistory}>◷  Geçmiş</Button></View>
    </View>
  </View>;
}
const styles=StyleSheet.create({
  root:{flex:1,padding:16,gap:14,width:'100%',maxWidth:680,alignSelf:'center'},
  identity:{flexDirection:'row',alignItems:'center',gap:10,flexWrap:'wrap'},
  eyebrow:{fontSize:9,fontWeight:'800',letterSpacing:1,color:'#68706e'},
  name:{fontSize:15,fontWeight:'800',color:'#192421'},balance:{fontSize:14,fontWeight:'800',color:'#192421'},
  stage:{flex:1,minHeight:0,overflow:'hidden',borderRadius:22,backgroundColor:'#131f27',justifyContent:'center',alignItems:'center'},
  center:{padding:16,borderRadius:20,backgroundColor:'#131f27ee',alignItems:'center',gap:8},
  marker:{fontSize:42,color:'#ffd21c'},clock:{fontSize:48,fontWeight:'800',color:'#ffd21c',fontVariant:['tabular-nums']},
  stageLabel:{fontSize:10,fontWeight:'800',letterSpacing:2,color:'#e3e7e6'},
  actions:{gap:10},title:{fontSize:23,fontWeight:'800',color:'#172421'},subtitle:{fontSize:13,color:'#66716c'},
  quota:{fontSize:12,fontWeight:'700',color:'#31564c'},
  links:{flexDirection:'row',gap:10,borderTopWidth:1,borderTopColor:'#dfe3df',paddingTop:12},
});
