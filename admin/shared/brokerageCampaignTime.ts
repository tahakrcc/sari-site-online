/** The form explicitly displays UTC+03:00; it never uses the browser timezone. */
export function campaignLocalTime(timestamp:number):string {
 return new Date(timestamp+3*60*60*1000).toISOString().slice(0,16);
}
export function campaignTimestamp(value:string):number|null {
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
 const timestamp=Date.parse(`${value}:00+03:00`);
 return Number.isFinite(timestamp)&&campaignLocalTime(timestamp)===value?timestamp:null;
}
