import {$,SETTINGS_KEY,api} from './shared.js';
let stream=null,code='',key='',timer=0,started=false,busy=false;
const canvas=document.createElement('canvas');
const video=$('video');
function say(message){$('status').textContent=message}
function extract(raw){const input=raw.trim();let id=input;try{const u=new URL(input);if(u.origin!==location.origin)throw Error('Use a short link on this local server.');id=u.pathname.match(/^\/s\/([a-f0-9]{16})\/?$/)?.[1]}catch(error){if(input.includes('://'))throw error}if(!/^[a-f0-9]{16}$/.test(id||''))throw Error('Enter a valid short link code.');return id}
async function displayLink(){try{const id=extract($('code').value);const {link}=await api('','/api/public/links/'+id);$('original').href=link.url;$('original').textContent=link.url;$('short').href='/s/'+id;$('short').textContent=location.origin+'/s/'+id;$('watch').href='/s/'+id;$('link-info').hidden=false}catch(e){$('link-info').hidden=true;say(e.message)}}
const initial=new URLSearchParams(location.search).get('code');if(initial){$('code').value=initial;displayLink()}
try{const saved=JSON.parse(sessionStorage.getItem(SETTINGS_KEY)||'null');if(saved?.base===location.origin&&saved?.token)$('admin').value=saved.token}catch{}
$('code').addEventListener('change',displayLink);
async function stop(message='Sharing stopped.'){clearTimeout(timer);const wasStarted=started;started=false;const previous=stream;stream=null;if(previous)previous.getTracks().forEach(t=>t.stop());video.srcObject=null;$('preview-panel').hidden=true;$('share').disabled=false;$('stop').disabled=true;$('code').disabled=false;$('admin').disabled=false;if(wasStarted&&code&&key)try{await api('','/api/host/'+code,{method:'DELETE',token:key})}catch{}say(message)}
async function send(){if(!started||!stream)return;if(busy){timer=setTimeout(send,800);return}busy=true;try{if(video.readyState>=2&&video.videoWidth){const scale=Math.min(1,1440/video.videoWidth,900/video.videoHeight);canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,canvas.width,canvas.height);const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.74));if(!started)return;if(blob&&blob.size<=512000){const response=await fetch('/api/host/'+code+'/frame',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'image/jpeg'},body:blob,signal:AbortSignal.timeout(10000)});if(!response.ok&&response.status!==429)throw Error('Frame upload failed. Restart sharing.')}}}catch(e){await stop(e.message);return}finally{busy=false}if(started)timer=setTimeout(send,800)}
$('host-form').onsubmit=async e=>{e.preventDefault();if(started)return;try{code=extract($('code').value);key=$('admin').value;if(!key)throw Error('Enter the administrator token.');$('share').disabled=true;
 if(!navigator.mediaDevices?.getDisplayMedia)throw Error('Use Google Chrome on localhost.');
 stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'browser',frameRate:5},audio:false});
 if(stream.getVideoTracks()[0]?.getSettings().displaySurface!=='browser')throw Error('Select a Chrome tab only, not a window or entire screen.');
 const {link}=await api('','/api/public/links/'+code);if(!link.active)throw Error('Link is disabled.');
 await api('','/api/host/'+code,{method:'POST',token:key});
 started=true;stream.getVideoTracks()[0].addEventListener('ended',()=>{if(started)stop('Sharing ended in Chrome.')},{once:true});video.srcObject=stream;$('preview-panel').hidden=false;await video.play();$('watch').href='/s/'+code;$('stop').disabled=false;$('code').disabled=true;$('admin').disabled=true;say('Sharing the selected tab. Operate Google directly in that tab. The short-link viewer is view-only.');send();
 }catch(error){await stop(error.message)}};
$('stop').onclick=()=>stop();
window.addEventListener('pagehide',()=>{if(stream)stream.getTracks().forEach(t=>t.stop());if(started&&code&&key)fetch('/api/host/'+code,{method:'DELETE',headers:{Authorization:'Bearer '+key},keepalive:true}).catch(()=>{})});
