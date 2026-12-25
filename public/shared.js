export const LIVE_TEST='https://url-shortner-eight-kappa.vercel.app/live-test.html';
export const LOCAL_KEY='proxylink-preview-v1';
export const SETTINGS_KEY='proxylink-connection-v1';
export const EXAMPLE='https://www.google.com/search?q=apkgames&oq=ap&gs_lcrp=EgZjaHJvbWUqBggDEEUYOzIGCAAQRRg8MgYIARBFGDwyBggCEEUYPDIGCAMQRRg7MgYIBBBFGDkyBggFEEUYOzIGCAYQRRg7MgYIBxBFGDwyCggIEAAYsQMYgAQyEAgJEC4YxwEYsQMY0QMYgAQyBwgKEAAYgAQyCggLEAAYsQMYgAQyCggMEAAYsQMYgAQyEAgNEAAYgwEYsQMYgAQYigUyBwgOEAAYgATSAQgyMjA4ajBqNKgCAbACAQ&client=ms-android-transsion&sourceid=chrome-mobile&source=chrome.ob&ie=UTF-8';
export const $=id=>document.getElementById(id);
export function validateSearch(raw){
 if(typeof raw!=='string'||raw.length>8192)throw Error('Enter a Google Search URL under 8192 characters.');
 let u;try{u=new URL(raw.trim())}catch{throw Error('Enter a valid HTTPS Google Search URL.')}
 if(u.href===LIVE_TEST)return raw.trim();
 if(u.protocol!=='https:'||!['www.google.com','google.com'].includes(u.hostname)||u.port||u.username||u.password||u.pathname!=='/search'||!u.searchParams.get('q')?.trim())throw Error('Only Google Search URLs and the controlled live test page are supported.');
 return raw.trim();
}
export function getLocal(){try{return JSON.parse(localStorage.getItem(LOCAL_KEY)||'[]')}catch{return []}}
export function saveLocal(rows){localStorage.setItem(LOCAL_KEY,JSON.stringify(rows))}
export function randomCode(){return Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('')}
export function trustedOrigin(raw){const u=new URL(raw);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw Error('Use an HTTPS service origin (HTTP only on localhost).');return u.origin}
export async function api(base,path,{token,method='GET',data,signal}={}){
 const response=await fetch(base+path,{method,headers:{...(token?{'Authorization':'Bearer '+token}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',signal:signal||AbortSignal.timeout(15000)});
 if(!response.ok){let msg='Service returned '+response.status;try{msg=(await response.json()).error||msg}catch{}throw Error(msg)}
 return response.json();
}
export async function copyText(text){if(navigator.clipboard&&window.isSecureContext)return navigator.clipboard.writeText(text);const field=document.createElement('textarea');field.value=text;document.body.append(field);field.select();const ok=document.execCommand('copy');field.remove();if(!ok)throw Error('Copy failed. Select the link manually.')}
