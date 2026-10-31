import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

export function BrokerageButton({children,onPress,disabled=false,primary=false,compact=false,navigation=false,accessibilityLabel}:{children:ReactNode;onPress:()=>void;disabled?:boolean;primary?:boolean;compact?:boolean;navigation?:boolean;accessibilityLabel?:string}) {
 return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
  style={({pressed})=>[brokerageStyles.button,compact&&{paddingHorizontal:10,paddingVertical:8},navigation&&brokerageStyles.navigation,primary&&brokerageStyles.primary,disabled&&brokerageStyles.disabled,pressed&&!disabled&&{opacity:.8}]}>
  <Text style={[brokerageStyles.buttonText,compact&&{fontSize:12},navigation&&brokerageStyles.navigationText,primary&&{color:'#172421'},disabled&&{color:'#596661'}]}>{children}</Text>
 </Pressable>;
}
export function BrokerageCard({children}:{children:ReactNode}){return <View style={brokerageStyles.card}>{children}</View>;}
export const brokerageStyles=StyleSheet.create({
 button:{minHeight:46,paddingHorizontal:14,paddingVertical:12,borderRadius:12,backgroundColor:'#203630',borderWidth:1,borderColor:'#38564c',justifyContent:'center'},
 buttonText:{color:'#FFFFFF',fontSize:14,fontWeight:'700',textAlign:'center'},primary:{backgroundColor:'#FFD21C',borderColor:'#C99D00',borderBottomWidth:3},
 navigation:{backgroundColor:'#263a33',borderColor:'#52685c',borderRadius:10,width:48,height:48,minHeight:48,paddingHorizontal:0,paddingVertical:0,alignItems:'center'},
 navigationText:{color:'#FFD21C',fontSize:30,lineHeight:34},
 disabled:{backgroundColor:'#e2e7e4',borderColor:'#bbc6bf',borderBottomWidth:1},
 card:{backgroundColor:'#fff',padding:16,borderRadius:16,gap:12,borderWidth:1,borderColor:'#e1e5e2'},
 summary:{backgroundColor:'#14221f',padding:16,borderRadius:16,gap:8},
 summaryLabel:{fontSize:11,fontWeight:'700',letterSpacing:1,color:'#b9c7bf'},
 summaryValue:{fontSize:26,fontWeight:'800',color:'#FFD21C',fontVariant:['tabular-nums']},
 sectionTitle:{fontSize:18,fontWeight:'800',color:'#172421'},
 detailRow:{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',gap:12,paddingVertical:9,borderBottomWidth:1,borderBottomColor:'#edf0ed'},
 detailLabel:{fontSize:13,lineHeight:19,color:'#64716a',flex:1},
 detailValue:{fontSize:13,lineHeight:19,fontWeight:'700',color:'#172421',flex:1,textAlign:'right'},
 warning:{backgroundColor:'#fff7dc',borderLeftWidth:3,borderLeftColor:'#d3a517',padding:12,borderRadius:8,gap:5},
 muted:{fontSize:12,lineHeight:18,color:'#64716a'},
 heading:{fontSize:23,fontWeight:'800',color:'#172421'},body:{fontSize:14,lineHeight:21,color:'#46524d'},
 label:{fontSize:12,fontWeight:'700',color:'#53605a'},input:{minHeight:48,padding:12,borderWidth:1,borderColor:'#cbd2ce',borderRadius:10,backgroundColor:'#fff',color:'#172421',fontSize:16},
 row:{flexDirection:'row',gap:8,flexWrap:'wrap'},error:{color:'#a12222',fontSize:14,lineHeight:21},
});
