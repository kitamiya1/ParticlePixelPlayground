// Four independent contexts. Local ICE only. No real microphones, saves, or public signaling.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({server:{host:'127.0.0.1',port:5221,hmr:false}});
await server.listen();
let browser;
try {
  browser = await chromium.launch({channel:process.env.COOP_BROWSER || 'msedge', headless:true,
    args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  const errors = [], pages = [];
  let signals = 0;
  const page = async mobile => {
    const p = await browser.newPage(mobile ? {viewport:{width:844,height:390},hasTouch:true,isMobile:true} :
      {viewport:{width:920,height:600}});
    p.on('pageerror',e=>{ console.log('pageerror',e.message); errors.push(e.message); });
    pages.push(p);
    await p.exposeFunction('localPost',async (topic,body)=>{
      assert(body.length < 4096 && !body.includes('crab4.') && !body.includes('candidate:'));
      signals++;
      await Promise.all(pages.map(q=>q.evaluate(([topic,body])=>{
        if(window.socket?.topic===topic) window.socket.emit('message',body);
      },[topic,body])));
    });
    await p.addInitScript(()=>{
      window.events = [];
      const NativeSocket = window.WebSocket, nativeFetch = window.fetch;
      window.WebSocket = class {
        constructor(url,...args){
          if (!url.startsWith('wss://ntfy.sh/')) return new NativeSocket(url,...args);
          this.topic = new URL(url).pathname.split('/')[1];
          window.events.push('listen');
          window.socket = this;
          setTimeout(()=>this.emit('open'),10);
        }
        emit(event,message) { this.onmessage?.({data:JSON.stringify({event,message})}); }
        close(){ this.onclose?.(); }
      };
      window.fetch = async (url,opts) => {
        if (!String(url).startsWith('https://ntfy.sh/')) return nativeFetch(url,opts);
        window.events.push('post '+opts.body.length);
        await window.localPost(new URL(url).pathname.slice(1),opts.body);
        return new Response('ok');
      };
      const send = RTCDataChannel.prototype.send;
      RTCDataChannel.prototype.send = function(data){
        if (!window.loss) send.call(this,data);
      };
      window.requests = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        window.requests++;
        const ctx = new AudioContext(), dest = ctx.createMediaStreamDestination();
        const noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i=0;i<data.length;i++) data[i]=.31*(Math.random()-.5);
        const src = ctx.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        src.connect(dest);
        src.start();
        window.track = dest.stream.getAudioTracks()[0];
        if (window.defer) await new Promise(r=>window.allow=r);
        return dest.stream;
      };
      const Base = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends Base {
        async setLocalDescription(d) {
          await super.setLocalDescription(d);
          window.events.push('local '+this.localDescription?.type+' '+this.iceGatheringState+' '+this.localDescription?.sdp.includes('a=candidate:'));
        }
        async setRemoteDescription(d) {
          await super.setRemoteDescription(d);
          window.events.push('remote '+d.type);
        }
        constructor(opts) { super({...opts,iceServers:[]}); window.peer = this; }
      };
      window.level = async () => {
        const r = window.peer.getReceivers().find(r=>r.track.kind==='audio');
        for (const s of (await r.getStats()).values())
          if (s.type === 'inbound-rtp' && s.kind==='audio') return s.audioLevel ?? -1;
        return -1;
      };
    });
    return p;
  };
  const host = await page(false), guests = await Promise.all([page(true),page(true),page(true)]);
  const base = server.resolvedUrls.local[0]+'aquarium.html';
  await host.goto(base+'?coop=host');
  await host.waitForFunction(()=>window.__aqua?.room,null,{timeout:90000});
  const join = async (p,body,count,auto=false) => {
    if (count > 1) await host.locator('.menu-btn.coop').click();
    await host.locator('#invite input').setChecked(auto);
    if (auto) await host.locator('#auto-reply input').check();
    await host.locator('#issue').click();
    await host.locator('#exchange').waitFor();
    if (auto) await host.locator('#manual').waitFor();
    const url = await host.locator('#exchange textarea').first().inputValue();
    if (auto) assert(url.includes('#meet4.') && url.length<150);
    await p.goto(url);
    if (count > 1) await p.waitForFunction(()=>document.querySelector('option[value=adult]')?.disabled);
    await p.locator('#offer select').selectOption(body);
    await p.locator('#answer').tap();
    await p.locator('#answer-box').waitFor();
    if (auto) await host.waitForFunction(()=>document.querySelectorAll('#exchange textarea')[1].value.startsWith('crab4.'));
    else await host.locator('#exchange textarea').last().fill(await p.locator('#answer-box textarea').inputValue());
    await host.locator('#accept').click();
    await p.waitForFunction(()=>document.querySelector('video').videoWidth>0 && document.querySelector('video').currentTime>.1);
    await host.waitForFunction(n=>window.__aqua.room.members.length===n,count);
    console.log('接続',body,count+1);
  };
  const [a,b,c] = guests;
  await join(a,'adult',1,true);
  assert.equal(signals,3);
  console.log('短い招待・暗号化自動返信 OK（通知サーバーは模擬）');
  await join(b,'young',2);
  await join(c,'fiddler',3);
  for(const p of [host,...guests]) assert.equal(await p.evaluate(()=>window.requests),0);
  await host.locator('.menu-btn.coop').click();
  assert.equal(await host.locator('#issue').isVisible(),false);
  await host.locator('.crab-room header button').click();
  assert(await host.evaluate(()=>{
    const { room, grab } = window.__aqua;
    return grab.partners.length===6 && room.members.every(p=>p.hands.every(h=>h.partners.length===6)
      && room.members.every(q=>q===p || Math.hypot(p.crab.x-q.crab.x,p.crab.z-q.crab.z)>.09));
  }));
  await c.keyboard.down('y');
  await host.waitForFunction(()=>window.__aqua.room.members[2].ability.signal>.1);
  await c.keyboard.up('y');
  await b.keyboard.press('v');
  await host.waitForFunction(()=>window.__aqua.room.members[1].camera.mode==='observe');
  await b.keyboard.press('v');
  await b.keyboard.press('v');
  await host.waitForFunction(()=>window.__aqua.room.members[1].camera.mode==='adventure');
  await a.locator('#speak').tap();
  await a.locator('.mic').tap();
  await a.waitForFunction(()=>window.requests===1);
  await host.waitForFunction(()=>document.querySelector('.crab-talk:not([hidden])'),null,{timeout:12000});
  await b.waitForFunction(async()=>await window.level()>.002,null,{timeout:12000});
  await c.waitForFunction(async()=>await window.level()>.002,null,{timeout:12000});
  assert(await a.evaluate(async()=>await window.level()<=.001));
  await b.locator('#speak').tap();
  const mute = b.locator('.voices button').filter({hasText:'サワガニ ・'});
  await mute.tap();
  await b.waitForFunction(async()=>await window.level()<.0005);
  await c.waitForFunction(async()=>await window.level()>.002);
  await mute.tap();
  await b.waitForFunction(async()=>await window.level()>.002);
  await a.locator('.mic').tap();
  assert.equal(await a.evaluate(()=>window.track.readyState),'ended');
  await b.waitForFunction(async()=>await window.level()<.0005);
  await host.locator('.menu-btn.coop').click();
  await host.locator('.mic').click();
  await b.waitForFunction(async()=>await window.level()>.002);
  await host.locator('.mic').click();
  await host.locator('.crab-room header button').click();
  assert.equal(await host.evaluate(()=>window.track.readyState),'ended');
  await b.waitForFunction(async()=>await window.level()<.0005);
  await b.evaluate(()=>window.defer=true);
  await b.locator('.mic').tap();
  await b.waitForFunction(()=>!!window.allow);
  await b.locator('.mic').tap();
  await b.evaluate(()=>window.allow());
  await b.waitForFunction(()=>window.track.readyState==='ended');
  console.log('発話・他2人への音声・個別ミュート・解除・許可待ち取消 OK');
  await b.locator('#call header button').tap();
  const frames = await Promise.all(guests.map(p=>p.evaluate(()=>document.querySelector('video').getVideoPlaybackQuality().totalVideoFrames)));
  assert(frames.every(n=>n>2));
  console.log('復号フレーム数',frames);
  const ufrag = await a.evaluate(()=>window.peer.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1]);
  await Promise.all([host,a].map(p=>p.evaluate(()=>window.loss=true)));
  await a.waitForFunction(old=>window.peer.localDescription.sdp.match(/a=ice-ufrag:(.+)/)[1]!==old,ufrag,{timeout:19000}).catch(async e=>{
    console.log('再交渉',signals,await Promise.all([host,a].map(p=>p.evaluate(()=>window.events))));
    throw e;
  });
  await Promise.all([host,a].map(p=>p.evaluate(()=>window.loss=false)));
  await a.waitForFunction(()=>window.peer.connectionState==='connected' && document.querySelector('output').textContent.includes('砂'));
  assert(signals>=5);
  console.log('暗号化した ICE 再交渉 OK');
  await b.evaluate(()=>window.loss=true);
  await b.waitForFunction(()=>document.querySelector('output').textContent.includes('再接続中'),null,{timeout:9000});
  await b.evaluate(()=>window.loss=false);
  await b.waitForFunction(()=>document.querySelector('output').textContent.includes('砂'),null,{timeout:6000});
  console.log('一時的な送信途絶から復帰 OK');
  await b.locator('#exit').tap();
  await host.waitForFunction(()=>window.__aqua.room.members.length===2 && window.__aqua.grab.partners.length===4);
  await join(b,'young',3);
  await host.locator('.menu-btn.coop').click();
  await host.locator('#participants .visitor').nth(1).getByRole('button',{name:'退出'}).click();
  await c.locator('#offer').waitFor();
  assert.equal(await host.evaluate(()=>window.__aqua.room.members.map(p=>p.body).join()),'adult,young');
  const checks = await a.evaluate(async()=>{
    const {acoustics} = await import('/src/aquarium/coop/Spatial.ts');
    const pos=(x,submerged=0,yaw=0)=>({crab:{x,y:0,z:0,radius:.24,submerged},yaw});
    const clear={contactSolid:()=>2}, wall={contactSolid:()=>0};
    const path=acoustics(pos(1),pos(0),clear);
    const wet=acoustics(pos(1,1),pos(0,1),clear);
    const cross=acoustics(pos(1),pos(0,1),clear);
    return [path.pan>0,acoustics(pos(1),pos(0,0,Math.PI),clear).pan<0,wet.echo>path.echo,
      cross.gain<wet.gain,wet.cutoff<path.cutoff,acoustics(pos(1),pos(0),wall).gain<path.gain,
      acoustics(pos(8),pos(0),clear).gain<path.gain,acoustics(pos(14),pos(0),clear).gain===0];
  });
  assert(checks.every(Boolean));
  assert.deepEqual(errors,[]);
  console.log('退出・復帰・音響計算 OK');
} finally {
  await browser?.close();
  await server.close();
}
