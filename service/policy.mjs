export const TEST_ORIGIN='https://url-shortner-eight-kappa.vercel.app';
export const TEST_URL=TEST_ORIGIN+'/live-test.html';
export const SEARCH_HOSTS=new Set(['google.com','www.google.com']);
export function searchUrl(raw){
 if(typeof raw!=='string'||raw.length>8192)throw Error('Enter a Google Search URL under 8192 characters.');
 let u;try{u=new URL(raw.trim())}catch{throw Error('Invalid URL.')}
 if(u.href===TEST_URL)return raw.trim();
 if(u.protocol!=='https:'||!SEARCH_HOSTS.has(u.hostname)||u.port||u.username||u.password||u.pathname!=='/search'||!u.searchParams.get('q')?.trim())throw Error('Only Google Search URLs and the controlled live test page are allowed.');
 return raw.trim();
}
export function allowedRequest(raw,navigation=false){
 let u;try{u=new URL(raw)}catch{return false}
 if(u.protocol==='data:'||u.protocol==='blob:')return !navigation;
 if(u.protocol!=='https:'||u.port||u.username||u.password)return false;
 if(u.origin===TEST_ORIGIN)return navigation?u.pathname==='/live-test.html':new Set(['/live-test.html','/live-test.css','/live-test.js']).has(u.pathname);
 if(navigation)return SEARCH_HOSTS.has(u.hostname)&&['/search','/'].includes(u.pathname);
 return SEARCH_HOSTS.has(u.hostname)||['www.gstatic.com','ssl.gstatic.com','fonts.gstatic.com','fonts.googleapis.com'].includes(u.hostname)||/^encrypted-tbn[0-9]*\.gstatic\.com$/.test(u.hostname);
}
export function safeOrigin(raw){const u=new URL(raw);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw Error('Invalid public origin');return u.origin}
export const allowedKeys=new Set(['Enter','Backspace','Delete','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab','Escape','Home','End']);
