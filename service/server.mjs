import http from 'node:http';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {searchUrl,safeOrigin,SEARCH_HOSTS} from './policy.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const preview=process.argv.includes('--preview')||!process.env.ADMIN_TOKEN;
const token=process.env.ADMIN_TOKEN||'';
if(!preview&&token.length<24)throw Error('ADMIN_TOKEN must contain at least 24 characters.');
const port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1';
const originList=(process.env.PUBLIC_ORIGINS||'http://localhost:'+port).split(',').map(x=>safeOrigin(x.trim()));
const corsOrigins=new Set([...originList,...(process.env.DASHBOARD_ORIGINS||'').split(',').filter(Boolean).map(x=>safeOrigin(x.trim()))]);
const dataPath=path.resolve(process.env.DATA_DIR||path.join(ROOT,'data'));
const linksFile=path.join(dataPath,'links.json');
let links=[];
if(!preview){await mkdir(dataPath,{recursive:true});try{links=JSON.parse(await readFile(linksFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}}
let saveQueue=Promise.resolve();
function save(){if(preview)return Promise.resolve();const content=JSON.stringify(links,null,2);const operation=saveQueue.catch(()=>{}).then(async()=>{await writeFile(linksFile+'.tmp',content,{mode:0o600});await rename(linksFile+'.tmp',linksFile)});saveQueue=operation;return operation}
const sessions=new Map(),starts=[];
const hostShares=new Map();
const HOST_IDLE=12000;
const cap=Math.max(1,Math.min(8,Number(process.env.MAX_SESSIONS)||2));
const MAX_AGE=300000,IDLE_AGE=90000;
let pending=0;
const engine=preview?null:await import('./engine.mjs');
const assets={ '/':'index.html','/index.html':'index.html','/style.css':'style.css','/viewer.css':'viewer.css','/dashboard.js':'dashboard.js','/viewer.js':'viewer.js','/shared.js':'shared.js','/config.js':'config.js','/viewer.html':'viewer.html','/host.html':'host.html','/host.js':'host.js','/host.css':'host.css'};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
function json(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
function fail(res,code,error){json(res,code,{error})}
function auth(req){const raw=req.headers.authorization||'';const a=Buffer.from(raw),b=Buffer.from('Bearer '+token);return !!token&&a.length===b.length&&timingSafeEqual(a,b)}
async function body(req){let size=0,buf=[];for await(const c of req){size+=c.length;if(size>14000)throw Error('Request body too large.');buf.push(c)}return JSON.parse(Buffer.concat(buf).toString()||'{}')}
async function imageBody(req){let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>512000)throw Error('Frame too large.');parts.push(chunk)}const frame=Buffer.concat(parts);if(frame.length<4||frame[0]!==255||frame[1]!==216||frame.at(-2)!==255||frame.at(-1)!==217)throw Error('Invalid JPEG frame.');return frame}
function hostShare(code){const share=hostShares.get(code);if(!share||Date.now()-share.last>HOST_IDLE){hostShares.delete(code);return null}return share}
function getLink(code){return links.find(x=>x.code===code)}
function activeSession(id){const s=sessions.get(id);if(!s||Date.now()-s.created>MAX_AGE||Date.now()-s.last>IDLE_AGE)return null;return s}
async function end(id){const s=sessions.get(id);if(s){sessions.delete(id);await engine.closeBrowser(s.browser)}}
const timer=setInterval(()=>{for(const [id,s] of sessions)if(Date.now()-s.created>MAX_AGE||Date.now()-s.last>IDLE_AGE)void end(id);for(const code of hostShares.keys())hostShare(code)},10000);timer.unref();
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
 const origin=req.headers.origin;
 if(origin&&corsOrigins.has(origin)){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization')}
 try{
 const {pathname:p}=new URL(req.url,'http://localhost');const method=req.method;
 if(method==='OPTIONS')return origin&&corsOrigins.has(origin)?res.writeHead(204).end():fail(res,403,'Origin not allowed.');
 if(p.startsWith('/api/')){
  if(origin&&!corsOrigins.has(origin))return fail(res,403,'Origin not allowed.');
  if(p==='/api/health'&&method==='GET')return json(res,200,{live:!preview,origins:originList});
  if(preview)return fail(res,503,'Browser service is not configured.');
  if(p==='/api/links'||p.startsWith('/api/links/')){
   if(!auth(req))return fail(res,401,'Administrator token is incorrect or missing.');
   if(p==='/api/links'&&method==='GET')return json(res,200,{links});
   if(p==='/api/links'&&method==='POST'){if(links.length>=1000)return fail(res,409,'Link capacity reached.');const d=await body(req),url=searchUrl(d.url);if(!originList.includes(d.origin))return fail(res,400,'Domain not configured.');const direct=d.mode==='direct';
   if(direct&&!SEARCH_HOSTS.has(new URL(url).hostname))return fail(res,400,'Direct links require a Google Search URL.');
   const code=randomBytes(8).toString('hex');const link={code,url,mode:direct?'direct':'viewer',shortUrl:d.origin+(direct?'/g/':'/s/')+code,active:true,opens:0,createdAt:new Date().toISOString()};links.unshift(link);await save();return json(res,201,{link})}
   const code=p.split('/').at(-1),link=getLink(code);if(!link)return fail(res,404,'Link not found.');
   if(method==='PATCH'){const d=await body(req);if(typeof d.active!=='boolean')return fail(res,400,'Invalid update.');link.active=d.active;await save();if(!link.active)hostShares.delete(code);if(!link.active)for(const [id,s] of sessions)if(s.code===code)void end(id);return json(res,200,{link})}
   if(method==='DELETE'){links=links.filter(x=>x.code!==code);hostShares.delete(code);await save();for(const [id,s] of sessions)if(s.code===code)void end(id);return json(res,200,{ok:true})}
  }
  if(p.startsWith('/api/public/links/')&&method==='GET'){const l=getLink(p.split('/').at(-1));return l?json(res,200,{link:{url:l.url,active:l.active,hostActive:!!hostShare(l.code)?.frame}}):fail(res,404,'Link not found.')}
  const hostMatch=p.match(/^\/api\/host\/([a-f0-9]{16})(?:\/(frame))?$/);
  if(hostMatch){
   const [,code,part]=hostMatch,link=getLink(code);
   if(!link?.active)return fail(res,404,'Link unavailable.');
   if(method==='GET'&&part==='frame'){
    const share=hostShare(code);if(!share?.frame)return fail(res,404,'The host is not sharing a tab right now.');
    res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'no-store'});return res.end(share.frame)
   }
   if(!auth(req))return fail(res,401,'Administrator token is incorrect or missing.');
   if(method==='DELETE'&&!part){hostShares.delete(code);return json(res,200,{ok:true})}
   if(method==='POST'&&!part){
    if(!['google.com','www.google.com'].includes(new URL(link.url).hostname))return fail(res,400,'Host preview is only available for an approved Google Search link.');
    for(const existing of hostShares.keys())hostShare(existing);
    if(hostShares.size>=2&&!hostShares.has(code))return fail(res,429,'Host preview capacity reached.');
    hostShares.set(code,{frame:null,last:Date.now()});return json(res,200,{ok:true})
   }
   if(method==='POST'&&part==='frame'){
    if(req.headers['content-type']!=='image/jpeg')return fail(res,400,'Expected JPEG frame.');
    const share=hostShare(code);if(!share)return fail(res,404,'Host preview expired.');
    if(Date.now()-share.last<200&&share.frame)return fail(res,429,'Frame rate exceeded.');
    const frame=await imageBody(req);
    if(hostShares.get(code)!==share)return fail(res,404,'Host preview ended.');
    share.frame=frame;share.last=Date.now();return json(res,200,{ok:true})
   }
   return fail(res,405,'Method not allowed.')
  }
  if(p==='/api/sessions'&&method==='POST'){
   const d=await body(req),l=getLink(d.code);
   if(!l||!l.active)return fail(res,404,'Link unavailable.');
   const now=Date.now();while(starts.length&&now-starts[0]>60000)starts.shift();
   if(starts.length>=5||sessions.size+pending>=cap)return fail(res,429,'Browser capacity reached. Try again in a minute.');
   const width=Math.round(Math.max(360,Math.min(1440,Number(d.width)||1024))),height=Math.round(Math.max(460,Math.min(960,Number(d.height)||720)));starts.push(now);pending++;
   try{const browser=await engine.openBrowser(l.url,width,height);if(!getLink(d.code)?.active){await engine.closeBrowser(browser);return fail(res,404,'Link unavailable.')}const id=randomBytes(24).toString('hex');sessions.set(id,{browser,code:d.code,created:Date.now(),last:Date.now(),busy:false,lastFrame:0,lastInput:0});l.opens++;await save();return json(res,201,{id,width,height,expiresIn:MAX_AGE/1000})}catch(e){console.error('Browser launch/navigation:',e.message);return fail(res,502,e.message.startsWith('Google refused')?e.message:'Chromium could not load the page. Check the VPS browser installation and network access.')}finally{pending--}
  }
  const m=p.match(/^\/api\/sessions\/([a-f0-9]{48})(?:\/(frame|input))?$/);
  if(m){const [,id,op]=m,s=activeSession(id);if(!s)return fail(res,404,'Session expired or unavailable.');s.last=Date.now();
   if(method==='DELETE'&&!op){await end(id);return json(res,200,{ok:true})}
   if(s.busy)return fail(res,409,'Browser is processing another operation. Try again.');
   if(method==='GET'&&op==='frame'){if(Date.now()-s.lastFrame<250)return fail(res,429,'Frame rate exceeded.');s.lastFrame=Date.now();s.busy=true;try{const img=await engine.screenshot(s.browser);res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'no-store'});return res.end(img)}finally{s.busy=false}}
   if(method==='POST'&&op==='input'){if(Date.now()-s.lastInput<80)return fail(res,429,'Input rate exceeded.');s.lastInput=Date.now();s.busy=true;try{await engine.input(s.browser,await body(req));return json(res,200,{ok:true})}finally{s.busy=false}}
  }
  return fail(res,404,'Endpoint not found.');
 }
 if(method!=='GET'&&method!=='HEAD')return fail(res,405,'Method not allowed.');
 const directMatch=p.match(/^\/g\/([a-f0-9]{16})\/?$/);
 if(directMatch){
  const link=getLink(directMatch[1]);
  if(!link?.active||link.mode!=='direct')return fail(res,404,'Link unavailable.');
  const target=new URL(searchUrl(link.url));
  if(!SEARCH_HOSTS.has(target.hostname))return fail(res,400,'Invalid destination.');
  if(method==='GET'){link.opens++;await save()}
  res.writeHead(302,{'Location':target.href,'Cache-Control':'no-store'});
  return res.end();
 }
 const filename=assets[p]||(/^\/s\/[a-zA-Z0-9_-]+\/?$/.test(p)?'viewer.html':null);if(!filename)return fail(res,404,'Not found.');
 const file=await readFile(path.join(ROOT,'public',filename));res.writeHead(200,{'Content-Type':mime[path.extname(filename)],'Cache-Control':'no-cache'});res.end(method==='HEAD'?undefined:file);
 }catch(e){if(!res.headersSent)fail(res,400,e.message||'Request failed.');else res.end()}
});
server.requestTimeout=45000;server.headersTimeout=10000;
server.listen(port,host,()=>console.log('ProxyLink '+(preview?'preview':'live service')+' listening at http://'+host+':'+port));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{server.close();await Promise.all([...sessions.keys()].map(end));if(engine)await engine.shutdown();process.exit(0)});
