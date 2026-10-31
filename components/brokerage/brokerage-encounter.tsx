import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { BrokerageButton as Button, brokerageStyles as s } from './brokerage-controls';
import { BrokerageBackdrop } from './brokerage-backdrop';
import { BrokerageSpeech } from './brokerage-speech';
import { brokerageThinkingMs } from '@/lib/brokerageSpeech';
import { BrokerageInspection } from './brokerage-inspection';
import { BrokeragePurchase } from './brokerage-purchase';
import { useBrokerageConversation } from '@/hooks/api/useBrokerageConversation';
import { useSafeRouter } from '@/lib/navigation';
import { parseBrokerageOffer } from '@/lib/brokerageConversationClient';
import { sfx } from '@/lib/sound';
import { useSettings } from '@/store/settings';
import { formatPrice } from '@/data/mock';
import { userFacingErrorMessage } from '@/lib/errorPresentation';
import type { BrokerageCurrent } from '@/shared/brokeragePlayerApi';

const Vehicle3DModal = lazy(() => import('@/components/3d/Vehicle3DModal').then(m => ({ default: m.Vehicle3DModal })));
type Session = NonNullable<BrokerageCurrent['activeSession']>;
type Props = {session:Session;playerId:string;active:boolean;offline:boolean;remaining:number|null;onHome:()=>void;onSkip:()=>void};

export function BrokerageEncounter({session,playerId,active,offline,remaining,onHome,onSkip}:Props) {
 const router=useSafeRouter(), chat=useBrokerageConversation(playerId,session.sessionId,active);
 const {height,fontScale}=useWindowDimensions();
 const appFontScale=useSettings(state=>state.fontScale);
 const [panel,setPanel]=useState<'chat'|'inspection'|'history'|'purchase'>('chat');
 const [offerMode,setOfferMode]=useState(false),[amount,setAmount]=useState(''),[show3D,setShow3D]=useState(false);
 const [thinking,setThinking]=useState(false),[held,setHeld]=useState<Session|null>(null),[error,setError]=useState('');
 const [choicePage,setChoicePage]=useState(0),[speechPage,setSpeechPage]=useState(0);
 const [typingRevision,setTypingRevision]=useState<number|null>(null);
 const presentationEpoch=useRef(0),typingLock=useRef(false);
 const mounted=useRef(true),lock=useRef(false),latest=useRef({session,active,offline});latest.current={session,active,offline};
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{setChoicePage(0);setSpeechPage(0);},[session.revision]);
 useEffect(()=>{if(!active){presentationEpoch.current++;typingLock.current=false;setTypingRevision(null);}},[active]);
 useEffect(()=>{const subscription=AppState.addEventListener('change',state=>{if(state!=='active'){presentationEpoch.current++;typingLock.current=false;setTypingRevision(null);}});return()=>subscription.remove();},[]);
 const terminal=!['found','negotiating','agreed'].includes(session.status);
 const shown=held??session;
 const compact=height<760||fontScale*appFontScale>1.15;
 const typing=typingRevision===session.revision;
 useEffect(()=>{if(typingRevision!==null&&typingRevision!==session.revision){typingLock.current=false;setTypingRevision(null);}},[typingRevision,session.revision]);
 const disabled=offline||thinking||typing||chat.busy||!!chat.pendingRequest;
 const reply=async(action:()=>Promise<unknown>,offer=false)=>{
  if(lock.current||typingLock.current||offline||!active)return;
  lock.current=true;setThinking(true);setHeld(session);setError('');
  const began=Date.now(),revision=session.revision,epoch=presentationEpoch.current;
  let succeeded=false;
  try {
   await action();
   succeeded=true;
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,brokerageThinkingMs(revision,offer)-(Date.now()-began))));
   // Mutation acknowledgement can precede the reactive session update.
   const until=Date.now()+3000;
   while(mounted.current&&latest.current.active&&presentationEpoch.current===epoch&&latest.current.session.revision===revision&&Date.now()<until){await new Promise(resolve=>setTimeout(resolve,50));}
   if(mounted.current&&latest.current.active&&!latest.current.offline&&presentationEpoch.current===epoch&&latest.current.session.revision>revision){typingLock.current=true;setTypingRevision(latest.current.session.revision);setPanel('chat');}
  } catch(cause) { if(mounted.current)setError(userFacingErrorMessage(cause,'Yanıt alınamadı. Bağlantını kontrol edip tekrar dene.')); }
  finally {lock.current=false;if(mounted.current){setThinking(false);setHeld(null);if(succeeded){setOfferMode(false);Keyboard.dismiss();}}}
 };
 const speech=thinking?'Bir düşüneyim…':shown.speech??(terminal?'Görüşme sona erdi.':'Hoş geldin. Aracı konuşalım.');
 const speechPages=speech.match(/.{1,130}(?:\s|$)|\S{1,130}/g)??[speech];
 const choices=shown.conversation?.choices??[];
 const visibleChoices=compact?choices.slice(choicePage,choicePage+1):choices;
 const finishSpeech=()=>{if(!typingLock.current)return;typingLock.current=false;setTypingRevision(null);if(mounted.current&&latest.current.active&&!latest.current.offline&&AppState.currentState==='active'&&useSettings.getState().sound)sfx.success();};
 const switchPanel=(next:typeof panel)=>{typingLock.current=false;setTypingRevision(null);Keyboard.dismiss();setOfferMode(false);setPanel(next);};
 const seconds=Math.max(0,remaining??0);
 return <View style={ui.root}>
  <BrokerageBackdrop seller={session.seller?.visualKey??null} expression={thinking?'neutral':shown.conversation?.expression??'neutral'}/>
  <ScreenSafeArea style={ui.safe}>
   <View style={ui.header}><Button navigation accessibilityLabel="Geri dön" onPress={onHome}>‹</Button><View style={{flex:1}}><Text style={ui.headerTitle}>SİMSARLIK</Text><Text style={ui.headerSub}>{session.seller?.name??'Görüşme'}</Text></View><Text style={ui.clock}>{terminal?'Bitti':remaining===null?'—':`${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`}</Text></View>
   <View style={{flex:1}}>
    {panel==='chat'?<KeyboardAwareScrollView enabled={offerMode} bottomOffset={100} extraKeyboardSpace={20} style={{flex:1}} contentContainerStyle={{flexGrow:1}} scrollEnabled bounces={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator>
     {!offerMode&&<View style={[ui.stage,compact&&{minHeight:90}]}>
      <View style={[ui.bubble,compact&&{maxWidth:'72%'}]}>
       <Text style={s.label}>{thinking?'DÜŞÜNÜYOR':session.seller?.name??'Satıcı'}</Text>
       {!thinking&&shown.conversation?.expression&&shown.conversation.expression!=='neutral'&&<Text style={s.muted}>{{pleased:'Memnun',skeptical:'Tereddütlü',angry:'Gergin','deal-ready':'Anlaşmaya hazır'}[shown.conversation.expression]}</Text>}
       {thinking?<View style={ui.tools}><ActivityIndicator size="small" color="#637168"/><Text style={ui.speech}>{speech}</Text></View>:<BrokerageSpeech key={`${session.sessionId}:${shown.revision}:${speechPage}`} text={speechPages[Math.min(speechPage,speechPages.length-1)]} animate={typing&&active} onComplete={finishSpeech}/>}
       {!thinking&&speechPages.length>1&&<Button compact disabled={typing} onPress={()=>setSpeechPage((speechPage+1)%speechPages.length)}>Devam · {speechPage+1}/{speechPages.length}</Button>}
      </View>
     </View>}
     <View style={[ui.dock,offerMode&&{marginTop:12}]}>
      <View style={ui.vehicle}><View style={{flex:1}}><Text style={ui.car}>{session.claim?`${session.claim.brand} ${session.claim.model}`:'Araç araması'}</Text>{!offerMode&&<Text style={ui.meta}>{session.claim?`${session.claim.year} · ${session.claim.mileage.toLocaleString('tr-TR')} km (beyan)`:'Araç bulunmadan sona erdi.'}</Text>}</View><Text selectable style={ui.price}>{session.claim?formatPrice(session.acceptedPrice??shown.conversation?.counterPrice??session.claim.askingPrice):'—'}</Text></View>
      {!offerMode&&<View style={ui.tools}><View style={ui.flex}><Button compact disabled={!session.model3d} onPress={()=>setShow3D(true)}>3D araç</Button></View><View style={ui.flex}><Button compact disabled={!session.claim} onPress={()=>switchPanel('inspection')}>Ekspertiz</Button></View><View style={ui.flex}><Button compact onPress={()=>switchPanel('history')}>Geçmiş</Button></View></View>}
      {offline&&<Text style={s.error}>Çevrimdışı · işlemler kapalı</Text>}
      {session.status==='found'&&<><Button primary disabled={disabled} onPress={()=>void reply(()=>chat.begin(session.revision))}>Pazarlığa başla</Button><Button compact disabled={disabled} onPress={onSkip}>Bu aracı geç</Button></>}
      {session.status==='negotiating'&&(offerMode?<>
       <Text style={s.label}>TEKLİFİN · OYUN PARASI</Text>
       <TextInput autoFocus accessibilityLabel="Teklif tutarı" placeholder="Tutar gir · ₺" keyboardType="number-pad" value={amount} onChangeText={setAmount} editable={!disabled} style={s.input}/>
       <View style={ui.tools}><View style={ui.flex}><Button compact disabled={thinking} onPress={()=>{Keyboard.dismiss();setOfferMode(false);}}>Vazgeç</Button></View><View style={ui.flex}><Button primary disabled={disabled||parseBrokerageOffer(amount)===null} onPress={()=>void reply(()=>chat.offer(session.revision,parseBrokerageOffer(amount)!),true)}>{thinking?'Düşünüyor…':'Teklifi gönder'}</Button></View></View>
      </>:<>
       <View style={ui.tools}><Text style={[s.label,{flex:1}]}>YANITINI SEÇ</Text><Text style={s.label}>{session.turn}/{session.maxTurns}</Text></View>
       {visibleChoices.map(choice=><Button compact key={choice.id} disabled={disabled||!choice.enabled} onPress={()=>void reply(()=>chat.choose(session.revision,choice.id))}>{choice.text}{!choice.enabled?' · Kilitli':''}</Button>)}
       {compact&&choices.length>1&&<View style={ui.tools}><View style={ui.flex}><Button compact disabled={choicePage===0||thinking} onPress={()=>setChoicePage(choicePage-1)}>‹ Önceki</Button></View><Text style={s.label}>{choicePage+1}/{choices.length}</Text><View style={ui.flex}><Button compact disabled={choicePage>=choices.length-1||thinking} onPress={()=>setChoicePage(choicePage+1)}>Sonraki ›</Button></View></View>}
       {session.offerEnabled&&<Button primary disabled={disabled} onPress={()=>setOfferMode(true)}>Tutar yazarak teklif ver</Button>}
      </>)}
      {session.status==='agreed'&&<Button primary disabled={disabled} onPress={()=>switchPanel('purchase')}>Anlaşmayı incele</Button>}
      {terminal&&<Button primary onPress={onHome}>Yeni fırsatlara dön</Button>}
      {chat.pendingRequest&&<Button disabled={chat.busy||offline||thinking||typing} onPress={()=>void reply(()=>chat.retryPending())}>Aynı isteği tekrar dene</Button>}
      {(error||chat.error)&&<Text accessibilityRole="alert" style={s.error}>{error||'İşlem doğrulanamadı.'}</Text>}
     </View>
    </KeyboardAwareScrollView>:<View style={ui.details}>
     <Button compact onPress={()=>switchPanel('chat')}>‹ Görüşmeye dön</Button>
     <ScrollView contentContainerStyle={{gap:12,paddingBottom:16}}>
      {panel==='inspection'&&<BrokerageInspection sessionId={session.sessionId} sessionStatus={session.status} offline={offline||terminal} busy={chat.busy||thinking||!!chat.pendingRequest} onAppeal={revision=>reply(()=>chat.appeal(revision))}/>}
      {panel==='purchase'&&<BrokeragePurchase sessionId={session.sessionId} offline={offline} onPurchased={id=>router.push(`/vehicle/${id}` as never)}/>}
      {panel==='history'&&<View style={s.card}><Text style={s.sectionTitle}>Konuşma geçmişi</Text>{chat.history===undefined?<ActivityIndicator/>:chat.history.length===0?<Text style={s.body}>Henüz konuşma yok.</Text>:chat.history.map(row=><View key={row.revision} style={{gap:5,paddingVertical:8}}>{row.playerText&&<Text style={s.muted}>Sen: {row.playerText}</Text>}<Text style={s.body}>{session.seller?.name}: {row.sellerText}</Text></View>)}</View>}
     </ScrollView>
    </View>}
   </View>
  </ScreenSafeArea>
  {show3D&&session.claim&&<Suspense fallback={<ActivityIndicator/>}><Vehicle3DModal visible onClose={()=>setShow3D(false)} brand={session.claim.brand} model={session.claim.model} model3dSlug={session.model3d??undefined}/></Suspense>}
 </View>;
}
const ui=StyleSheet.create({
 root:{flex:1,backgroundColor:'#14221f'},safe:{flex:1,backgroundColor:'transparent'},
 header:{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:12,paddingVertical:8,backgroundColor:'#111a17',borderBottomWidth:2,borderBottomColor:'#FFD21C'},
 headerTitle:{fontSize:11,fontWeight:'800',letterSpacing:2,color:'#FFD21C'},headerSub:{fontSize:16,fontWeight:'700',color:'#fff'},clock:{fontSize:16,fontWeight:'800',fontVariant:['tabular-nums'],color:'#fff'},
 stage:{flex:1,minHeight:140,padding:14,justifyContent:'flex-start'},bubble:{maxWidth:'57%',padding:12,gap:6,backgroundColor:'#fffffff5',borderRadius:16,borderBottomLeftRadius:3},speech:{fontSize:14,lineHeight:20,color:'#172421'},
 dock:{backgroundColor:'#f6f7f2f5',borderTopLeftRadius:22,borderTopRightRadius:22,padding:14,gap:8},
 vehicle:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,paddingBottom:10,borderBottomWidth:1,borderBottomColor:'#dbe2db'},car:{fontSize:18,fontWeight:'800',color:'#14221f'},meta:{fontSize:11,color:'#637168',marginTop:4},price:{fontSize:19,fontWeight:'800',color:'#14221f'},
 tools:{flexDirection:'row',alignItems:'center',gap:6},flex:{flex:1},details:{flex:1,backgroundColor:'#f3f4f1',padding:14,gap:12},
});
