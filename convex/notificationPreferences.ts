import { query, internalQuery } from './_generated/server';
import { mutation } from './functions';
import { v } from 'convex/values';
import { requirePlayer } from './lib/players';
import { notificationTypes, notificationAllowed, notificationGroups, mandatoryInAppTypes } from '../shared/notificationPreferences';
const values=v.record(v.string(),v.object({push:v.boolean(),inApp:v.boolean()}));
export const mine=query({args:{},returns:values,handler:async ctx=>{
 const player=await requirePlayer(ctx);
 return (await ctx.db.query('notificationPreferences').withIndex('by_playerId',q=>q.eq('playerId',player._id)).unique())?.values??{};
}});
export const set=mutation({args:{type:v.string(),channel:v.union(v.literal('push'),v.literal('inApp')),enabled:v.boolean()},returns:v.null(),handler:async(ctx,args)=>{
 const player=await requirePlayer(ctx);
 if(args.type!=='all'&&!Object.prototype.hasOwnProperty.call(notificationTypes,args.type))throw new Error('Geçersiz bildirim türü.');
 if(args.channel==='inApp'&&!args.enabled&&args.type!=='all'&&mandatoryInAppTypes.has(args.type))throw new Error('Bu işlem bildirimi uygulama içinde zorunludur.');
 const row=await ctx.db.query('notificationPreferences').withIndex('by_playerId',q=>q.eq('playerId',player._id)).unique();
 const next={...row?.values};
 for(const key of args.type==='all'?Object.keys(notificationTypes):[args.type]){
  if(args.channel==='inApp'&&mandatoryInAppTypes.has(key))continue;
  next[key]={...(next[key]??{push:notificationAllowed(row?.values,key,'push'),inApp:notificationAllowed(row?.values,key,'inApp')}),[args.channel]:args.enabled};
 }
 if(row)await ctx.db.patch(row._id,{values:next});else await ctx.db.insert('notificationPreferences',{playerId:player._id,values:next});
 return null;
}});
export const setGroup=mutation({args:{group:v.string(),enabled:v.boolean()},returns:v.null(),handler:async(ctx,args)=>{
 const player=await requirePlayer(ctx);
 if(!Object.prototype.hasOwnProperty.call(notificationGroups,args.group))throw new Error('Geçersiz bildirim grubu.');
 const group=notificationGroups[args.group as keyof typeof notificationGroups];
 const row=await ctx.db.query('notificationPreferences').withIndex('by_playerId',q=>q.eq('playerId',player._id)).unique();
 const next={...row?.values};
 for(const key of group.types)next[key]={push:args.enabled,inApp:mandatoryInAppTypes.has(key)?true:args.enabled};
 if(row)await ctx.db.patch(row._id,{values:next});else await ctx.db.insert('notificationPreferences',{playerId:player._id,values:next});
 return null;
}});
export const filterPush=internalQuery({args:{recipients:v.array(v.object({playerId:v.id('players'),token:v.string()})),type:v.string()},returns:v.array(v.object({playerId:v.id('players'),token:v.string()})),handler:async(ctx,args)=>{
 const allowed=[];
 for(const recipient of args.recipients.slice(0,100)){
  const row=await ctx.db.query('notificationPreferences').withIndex('by_playerId',q=>q.eq('playerId',recipient.playerId)).unique();
  if(notificationAllowed(row?.values,args.type,'push'))allowed.push(recipient);
 }
 return allowed;
}});
