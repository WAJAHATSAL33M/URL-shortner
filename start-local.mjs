import {existsSync,readdirSync} from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {join,resolve} from 'node:path';
import {createServer} from 'node:net';
import {setTimeout as wait} from 'node:timers/promises';

process.chdir(import.meta.dirname);
const origin='http://127.0.0.1:8080';
const env=process.env;
const chrome=[env.CHROME_PATH,...[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA]
 .filter(Boolean).map(dir=>join(dir,'Google','Chrome','Application','chrome.exe'))].find(p=>p&&existsSync(p));
function fail(message){console.error(message);process.exit(1)}
if(!chrome)fail('Chrome not found. Install Google Chrome first.');
if(!existsSync('node_modules/puppeteer-core'))fail('Run npm.cmd ci first.');
const dir=['nginx',...readdirSync('.').filter(n=>/^nginx-[0-9.]+$/.test(n))]
 .find(d=>existsSync(join(d,'nginx.exe')));
if(!dir)fail('Put the extracted nginx version folder beside start-local.mjs and try again.');
const exe=resolve(dir,'nginx.exe');
const args=['-c',resolve('deploy/windows.conf').replaceAll('\\','/')];
const options={cwd:resolve(dir),stdio:'inherit',windowsHide:true};
for(const port of [3000,8080]){
 const probe=createServer();
 await new Promise(done=>{
  probe.once('error',()=>fail('Port '+port+' is busy. Stop the previous server first.'));
  probe.listen(port,'127.0.0.1',()=>probe.close(done));
 });
}
if(spawnSync(exe,[...args,'-t'],options).status!==0)fail('Nginx configuration check failed.');
const token=randomBytes(32).toString('hex');
const app=spawn(process.execPath,['service/server.mjs'],{stdio:'inherit',env:{...env,
 HOST:'127.0.0.1',PORT:'3000',PUBLIC_ORIGINS:origin,DASHBOARD_ORIGINS:'',MAX_SESSIONS:'2',
 ADMIN_TOKEN:token,CHROME_PATH:chrome}});
const proxy=spawn(exe,args,options);
let closing=false;
function stop(code=0){
 if(closing)return;
 closing=true;
 if(proxy.exitCode===null)spawnSync(exe,[...args,'-s','quit'],{...options,timeout:3000});
 if(app.exitCode===null)app.kill();
 process.exitCode=code;
}
for(const child of [app,proxy]){
 child.on('error',err=>{console.error(err.message);stop(1)});
 child.on('exit',()=>{if(!closing)stop(1)});
}
process.on('SIGINT',()=>stop());
process.on('SIGTERM',()=>stop());
let ready=false;
for(let i=0;i<40&&!closing;i++){
 await wait(350);
 try{
  const response=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1200)});
  if(response.headers.get('x-proxylink-proxy')==='nginx'&&(await response.json()).live){ready=true;break}
 }catch{}
}
if(!ready){console.error('Local proxy did not start. Check messages above.');stop(1)}
else{
 console.log('ProxyLink ready at '+origin+' — keep this window open. Press Ctrl+C to stop.');
 const copy=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command','Set-Clipboard -Value ([Console]::In.ReadToEnd())'],{input:token});
 if(copy.status===0)console.log('New admin token copied. Paste it only into local Connection settings, then clear the clipboard.');
 else console.log('Clipboard unavailable. Private token (do not share): '+token);
 spawn(chrome,[origin],{detached:true,stdio:'ignore'}).unref();
}
