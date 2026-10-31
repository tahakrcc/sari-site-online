import { describe,it,expect } from 'vitest';
import { notificationAllowed } from './notificationPreferences';
describe('notification preferences',()=>{
 it('preserves existing defaults',()=>expect(notificationAllowed(undefined,'message','push')).toBe(true));
 it('separates channels',()=>{
  const prefs={message:{push:false,inApp:true}};
  expect(notificationAllowed(prefs,'message','push')).toBe(false);
  expect(notificationAllowed(prefs,'message','inApp')).toBe(true);
 });
 it('covers unknown types with other',()=>expect(notificationAllowed({other:{push:false,inApp:false}},'future_type','push')).toBe(false));
});
