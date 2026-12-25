import puppeteer from 'puppeteer-core';
import {allowedRequest,allowedKeys} from './policy.mjs';
let browserPromise;
async function browser(){
 if(!browserPromise)browserPromise=puppeteer.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',timeout:20000,args:['--disable-background-networking','--disable-sync','--disable-extensions','--disable-features=MediaRouter,Translate','--no-first-run','--no-default-browser-check','--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--disable-dev-shm-usage']}).then(b=>{b.once('disconnected',()=>browserPromise=undefined);return b}).catch(e=>{browserPromise=undefined;throw e});
 return browserPromise;
}
export async function openBrowser(url,width,height){
 const b=await browser(),context=await b.createBrowserContext();
 try{
  const page=await context.newPage();const state={context,page,width,height,blocked:false,restricted:false};
  await page.setViewport({width,height,deviceScaleFactor:1});
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request',request=>{const permitted=allowedRequest(request.url(),request.isNavigationRequest());if(request.isNavigationRequest()){const target=new URL(request.url());if(['www.google.com','google.com'].includes(target.hostname)&&target.pathname.startsWith('/sorry/'))state.restricted=true;}if(!permitted&&request.isNavigationRequest())state.blocked=true;void (permitted?request.continue():request.abort('blockedbyclient')).catch(()=>{})});
  page.on('popup',popup=>void popup.close().catch(()=>{}));
  page.on('dialog',dialog=>void dialog.dismiss().catch(()=>{}));
  let response;try{response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000})}catch(error){if(state.restricted)throw Error('Google refused or limited the request with a verification challenge. Use the controlled live test page.');throw error}
  if(state.restricted)throw Error('Google refused or limited the request with a verification challenge. Use the controlled live test page.');
  if(response&&[403,429,503].includes(response.status()))throw Error('Google refused or limited the request. Please try again later; restrictions are not bypassed.');
  return state;
 }catch(error){await context.close().catch(()=>{});throw error}
}
export async function screenshot(s){if(s.restricted)throw Error('Google requested verification; use the controlled live test page.');return Buffer.from(await s.page.screenshot({type:'jpeg',quality:77,captureBeyondViewport:false}))}
export async function input(s,d){
 const p=s.page;s.blocked=false;
 switch(d.type){
  case 'click':if(!Number.isFinite(d.x)||!Number.isFinite(d.y)||d.x<0||d.x>1||d.y<0||d.y>1)throw Error('Invalid click.');await p.mouse.click(Math.min(s.width-1,Math.floor(d.x*s.width)),Math.min(s.height-1,Math.floor(d.y*s.height)));break;
  case 'scroll':if(!Number.isFinite(d.dy))throw Error('Invalid scroll.');await p.mouse.wheel({deltaY:Math.max(-1000,Math.min(1000,d.dy))});break;
  case 'text':if(typeof d.text!=='string'||d.text.length>300)throw Error('Invalid text.');await p.keyboard.type(d.text);break;
  case 'key':if(!allowedKeys.has(d.key))throw Error('Unsupported key.');await p.keyboard.press(d.key);break;
  case 'reload':await p.reload({waitUntil:'domcontentloaded',timeout:20000});break;
  case 'back':await p.goBack({waitUntil:'domcontentloaded',timeout:20000});break;
  default:throw Error('Unsupported browser action.');
 }
 // Allow synchronous click-triggered navigation to be intercepted before reporting.
 if(d.type==='click'||d.type==='key')await new Promise(r=>setTimeout(r,150));
 if(s.restricted)throw Error('Google requested verification; use the controlled live test page.');
 if(s.blocked)throw Error('External navigation is blocked.');
}
export async function closeBrowser(s){await s.context.close().catch(()=>{})}
export async function shutdown(){if(browserPromise)await (await browserPromise).close().catch(()=>{})}
