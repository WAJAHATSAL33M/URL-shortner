import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
const token='integration-test-token-1234567890';
async function freePort(){const server=net.createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const p=server.address().port;await new Promise(r=>server.close(r));return p}
test('live API creates, retrieves, disables, deletes and persists links; admin auth required',async t=>{
 const port=await freePort(),base='http://127.0.0.1:'+port,dir=await mkdtemp(path.join(os.tmpdir(),'proxylink-test-'));
 const start=()=>{const child=spawn(process.execPath,['service/server.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port),ADMIN_TOKEN:token,DATA_DIR:dir,PUBLIC_ORIGINS:base,DASHBOARD_ORIGINS:'https://dashboard.example.com'},stdio:['ignore','pipe','pipe']});return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{child.kill();reject(Error('Server startup timed out'))},10000);child.stdout.on('data',s=>{if(s.toString().includes('listening')){clearTimeout(timer);resolve(child)}});child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited '+code))})})};
 const close=async child=>{if(child.exitCode!==null)return;await new Promise(r=>{child.once('exit',r);child.kill()})};
 let child=await start();t.after(async()=>{await close(child);await rm(dir,{recursive:true,force:true})});
 const req=(p,method='GET',data,authenticated=true)=>fetch(base+p,{method,headers:{...(authenticated?{'Authorization':'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
 assert.equal((await req('/api/links','GET',undefined,false)).status,401);
 const initial=await req('/api/health');assert.equal((await initial.json()).live,true);
 const original='https://www.google.com/search?q=apkgames&oq=ap&source=chrome.ob';
 const created=await req('/api/links','POST',{url:original,origin:base});assert.equal(created.status,201);const {link}=await created.json();assert.equal(link.url,original);assert.equal(link.shortUrl,base+'/s/'+link.code);
 assert.match(await (await req('/s/'+link.code,'GET',undefined,false)).text(),/Remote viewer/);
 assert.equal((await req('/api/links','POST',{url:'https://example.com',origin:base})).status,400);
 assert.equal((await req('/api/links','POST',{url:original,origin:'https://other.example.com'})).status,400);
 const cors=await fetch(base+'/api/health',{headers:{Origin:'https://dashboard.example.com'}});assert.equal(cors.headers.get('access-control-allow-origin'),'https://dashboard.example.com');
 const badCors=await fetch(base+'/api/health',{headers:{Origin:'https://untrusted.example.com'}});assert.equal(badCors.status,403);
 await close(child);child=await start();
 const publicLink=await req('/api/public/links/'+link.code,'GET',undefined,false);assert.equal((await publicLink.json()).link.url,original);
 assert.equal((await req('/api/links/'+link.code,'PATCH',{active:false})).status,200);assert.equal((await req('/api/sessions','POST',{code:link.code},false)).status,404);
 assert.equal((await req('/api/links/'+link.code,'DELETE')).status,200);assert.equal((await req('/api/public/links/'+link.code,'GET',undefined,false)).status,404);
});
