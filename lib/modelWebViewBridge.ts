import { File } from 'expo-file-system';
import { readAsStringAsync, EncodingType } from 'expo-file-system/legacy';
import { acquireModelFile } from './modelFileSource';

// Fewer native/WebView round trips without handing a whole model to JS at once.
export const MODEL_CHUNK_BYTES = 512 * 1024;
const PREFIX = 'MODEL_CACHE:';

// Each chunk is requested only after the previous one has been consumed by the WebView.
// No whole-model base64 string crosses or remains on the React Native JS heap.
export const modelBridgeScript = `<script>(function(){
const originalFetch=window.fetch.bind(window), waiting=new Map();let serial=0;
window.__modelCacheReply=function(id,payload){const resolve=waiting.get(id);if(resolve){waiting.delete(id);resolve(payload);}};
function request(id,url,offset,signal){return new Promise((resolve,reject)=>{
 let timer;
 const cleanup=()=>{clearTimeout(timer);waiting.delete(id);signal?.removeEventListener('abort',abort);};
 const abort=()=>{cleanup();reject(new Error('Model request cancelled'));};
 if(signal?.aborted){abort();return;}
 signal?.addEventListener('abort',abort,{once:true});
 timer=setTimeout(()=>{cleanup();reject(new Error('Model cache timed out'));},45000);
 waiting.set(id,value=>{cleanup();resolve(value);});
 window.ReactNativeWebView.postMessage('${PREFIX}'+JSON.stringify({id,url,offset}));
});}
window.fetch=async function(input,options){
 const url=typeof input==='string'?input:input.url;
 if(!window.__cachedModelUrls?.includes(url))return originalFetch(input,options);
 const id=String(++serial);let offset=0;const chunks=[];
 try{while(true){
  const part=await request(id,url,offset,options?.signal||input?.signal);if(part.error)throw new Error(part.error);
  const raw=atob(part.data), bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  chunks.push(bytes);offset+=bytes.length;
  if(part.done){const mime=url.split('?')[0].endsWith('.webp')?'image/webp':url.split('?')[0].endsWith('.gltf')?'model/gltf+json':'application/octet-stream';return new Response(new Blob(chunks,{type:mime}),{headers:{'Content-Type':mime,'Content-Length':String(offset)}});}
 }}finally{window.ReactNativeWebView.postMessage('${PREFIX}'+JSON.stringify({id,cancel:true}));}
};
})();</script>`;

type Entry = { url: string; uri: string; release: () => void; offset: number; timer?: ReturnType<typeof setTimeout> };
export function createModelBridge(allowed: () => string[], send: (script: string) => void, acquire = acquireModelFile) {
  const leases = new Map<string, { uri: string; release: () => void }>();
  const entries = new Map<string, Entry>();
  const busy = new Set<string>();
  const cancelled = new Set<string>();
  let disposed = false;
  const close = (id: string) => {
    const entry = entries.get(id);
    if (entry) { clearTimeout(entry.timer); entries.delete(id); }
  };
  const reply = (id: string, payload: object) => {
    if (!disposed && !cancelled.has(id)) send(`window.__modelCacheReply?.(${JSON.stringify(id)},${JSON.stringify(payload)});true;`);
  };
  async function receive(raw: string) {
    if (!raw.startsWith(PREFIX)) return false;
    let message: { id: string; url?: string; offset?: number; cancel?: boolean };
    try { message = JSON.parse(raw.slice(PREFIX.length)); } catch { return true; }
    if (!message || typeof message !== 'object') return true;
    const { id, url, offset } = message;
    if (typeof id !== 'string' || id.length > 32 || disposed) return true;
    if (message.cancel) { if (busy.has(id)) cancelled.add(id); close(id); return true; }
    if (busy.has(id)) return true;
    if (!url || !allowed().includes(url) || !Number.isSafeInteger(offset) || offset! < 0) {
      reply(id, { error: 'Invalid model request' }); return true;
    }
    if (!entries.has(id) && (offset !== 0 || entries.size + busy.size >= 16)) {
      reply(id, { error: 'Invalid model stream' }); return true;
    }
    busy.add(id);
    try {
      let entry = entries.get(id);
      if (!entry) {
        const source = leases.get(url) ?? await acquire(url);
        if (disposed || cancelled.has(id) || !allowed().includes(url)) { source.release(); return true; }
        if (leases.has(url) && leases.get(url) !== source) source.release();
        else leases.set(url, source);
        entry = { ...leases.get(url)!, url, offset: 0 }; entries.set(id, entry);
      }
      clearTimeout(entry.timer);
      if (entry.url !== url || entry.offset !== offset) throw new Error('Invalid model offset');
      const size = new File(entry.uri).size;
      const length = Math.min(MODEL_CHUNK_BYTES, size - offset!);
      if (length <= 0) throw new Error('Model cache unavailable');
      const data = await readAsStringAsync(entry.uri, { encoding: EncodingType.Base64, position: offset, length });
      if (disposed || cancelled.has(id)) return true;
      entry.offset += length;
      const done = entry.offset === size;
      reply(id, { data, done });
      if (done) close(id);
      else entry.timer = setTimeout(() => close(id), 45000);
    } catch {
      close(id); reply(id, { error: 'Model could not be loaded' });
    } finally { busy.delete(id); cancelled.delete(id); }
    return true;
  }
  const syncAllowed = () => {
    for (const [url, source] of leases) if (!allowed().includes(url)) {
      for (const [id, entry] of entries) if (entry.uri === source.uri) close(id);
      source.release(); leases.delete(url);
    }
  };
  return { receive, syncAllowed, dispose: () => { disposed = true; for (const id of entries.keys()) close(id); for (const source of leases.values()) source.release(); leases.clear(); } };
}
