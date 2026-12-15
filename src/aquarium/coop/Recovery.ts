import { listen, postSignal } from './AutoReply';
import { describe, pack, unpack, type SeatId } from './Link';
import { stereo } from './Voice';

// Only for peers who both opted into signaling. Exchange the recovery secret over
// the approved data channel, never via the invitation. The host alone initiates ICE.
export function secret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
}

export class Recovery {
  private epoch = 0;
  private close?: () => void;
  private timer = 0;
  private retry = 0;
  private busy = false;
  private until = 0;
  private lastId = '';
  constructor(private peer: RTCPeerConnection, private key: string, private guest?: SeatId) {}

  stop() {
    this.epoch++;
    clearTimeout(this.timer);
    clearInterval(this.retry);
    this.close?.();
    this.close = undefined;
    this.busy = false;
  }

  check(gap: number) {
    const pc = this.peer;
    if (gap < 4000 || gap > 34000 || document.hidden || this.busy || performance.now()<this.until ||
        pc.signalingState !== 'stable') return;
    this.busy = true;
    this.until = performance.now()+20000;
    const epoch = ++this.epoch;
    const current = () => epoch === this.epoch && pc.signalingState !== 'closed';
    let id = '', offer = '', answer = '', applying = false, remaining = 3;
    const finish = () => {
      if (!current()) return;
      this.stop();
      if (!this.guest && pc.signalingState === 'have-local-offer')
        void pc.setLocalDescription({type:'rollback'}).catch(()=>{});
    };
    this.timer = window.setTimeout(finish,15000);
    const send = (text: string) => {
      if (current() && remaining-- > 0) void postSignal(this.key,text).catch(()=>{});
    };
    const ready = async () => {
      if (this.guest || !current()) return;
      try {
        id = secret();
        pc.restartIce();
        offer = 'ice:'+await pack({id,internet:true,description:await describe(pc)});
        if (!current()) return;
        send(offer);
        this.retry = window.setInterval(()=>send(offer),3500);
      } catch { finish(); }
    };
    const receive = async (text: string) => {
      const prefix = this.guest ? 'ice:' : 'ack:';
      if (!current() || applying || !text.startsWith(prefix)) return;
      applying = true;
      try {
        const signal = await unpack(text.slice(4),this.guest?'offer':'answer');
        if (!current()) return;
        if (this.guest) {
          if (answer && signal.id === id) { send(answer); return; }
          if (signal.id === this.lastId || pc.signalingState !== 'stable') return;
          this.lastId = id = signal.id;
          await pc.setRemoteDescription(signal.description);
          if (!current()) return;
          answer = 'ack:'+await pack({id,internet:true,body:this.guest,description:await describe(pc)});
          send(answer);
        } else if (id === signal.id && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(stereo(signal.description));
          finish();
        }
      } catch { /* An interrupted attempt can still fall back to a fresh invitation. */ }
      finally { applying = false; }
    };
    void listen(this.key,receive,finish,ready).then(close=>{
      if (current()) this.close = close; else close();
    }).catch(finish);
  }
}
