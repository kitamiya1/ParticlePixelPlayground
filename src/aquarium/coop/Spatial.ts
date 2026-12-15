import type { CrabController } from '../CrabController';
import type { AquariumWorld } from '../AquariumWorld';
import type { AquariumRenderer } from '../AquariumRenderer';
import { seats } from './Link';
import { nickname, remoteInput, type Seat } from './Voice';

export interface Listener {
  id: Seat;
  species?: string;
  crab: Pick<CrabController, 'x' | 'y' | 'z' | 'radius' | 'submerged'>;
  yaw: number;
  levels: number[];
  effect: number;
  away: boolean;
}

export function acoustics(from: Listener, to: Listener, world: Pick<AquariumWorld,'contactSolid'>) {
  const a = from.crab, b = to.crab;
  const x = a.x-b.x, y = a.y+a.radius-b.y-b.radius, z = a.z-b.z;
  const d = Math.hypot(x,y,z), wet = (a.submerged+b.submerged)/2;
  const surface = Math.abs(a.submerged-b.submerged);
  const pan = (x*Math.cos(to.yaw)-z*Math.sin(to.yaw))/Math.max(.55, d);
  const range = 12 - 4*surface;
  // March along the same signed distance field used by claws, including glass and terrain.
  let wall = false;
  if (d < range) for (let i = 0, t = b.radius*.6; i < 24 && t < d-a.radius*.6; i++) {
    const h = world.contactSolid(b.x+x*t/d,b.y+b.radius+y*t/d,b.z+z*t/d);
    if (h < .012) { wall = true; break; }
    t += Math.max(.06, h*.9);
  }
  const falloff = Math.min(1,Math.max(0,(range-d)/(range*.4))) / Math.sqrt(1+(d/3.1)**2);
  return { pan: pan*.89, gain: falloff*(wall ? .43 : 1)*(1-.52*surface),
    cutoff: (12000-7500*wet)*(1-.60*surface)*(wall ? .5 : 1), echo: .035+.16*wet+.06*surface };
}

function speaker(ctx: AudioContext, track: MediaStreamTrack) {
  const input = remoteInput(ctx,track);
  const meter = ctx.createAnalyser();
  meter.fftSize = 1024;
  const samples = new Float32Array(meter.fftSize);
  const shell = ctx.createBiquadFilter();
  shell.type = 'peaking';
  shell.Q.value = 1.45;
  const bright = ctx.createBiquadFilter();
  bright.type = 'highshelf';
  bright.frequency.value = 3200;
  input.source.connect(meter).connect(shell).connect(bright);
  let until = 0;
  return {
    output: bright,
    update(person: Listener, now: number) {
      const size = Math.min(1.55, Math.max(.55, person.crab.radius/.24));
      const id = person.species ?? person.id;
      const tone = id==='shore' ? .76 : id==='fiddler' ? 1.22 : id==='soldier' ? 1.42 : id==='giant' ? .7 : 1;
      const k = person.effect/100;
      shell.frequency.setTargetAtTime(1540*tone/size,ctx.currentTime,.04);
      shell.gain.setTargetAtTime(5.5*k,ctx.currentTime,.04);
      bright.gain.setTargetAtTime((tone/size-1)*k*3,ctx.currentTime,.04);
      meter.getFloatTimeDomainData(samples);
      let power = 0;
      for (const s of samples) power += s*s;
      if (power/samples.length > .00022) until = now+230;
      return until > now;
    },
    close() { input.close(); meter.disconnect(); shell.disconnect(); bright.disconnect(); },
  };
}

function route(ctx: AudioContext, source: AudioNode, output: AudioNode) {
  const filter = ctx.createBiquadFilter(), gain = ctx.createGain(), echo = ctx.createGain();
  const delay = ctx.createDelay(.1), stereo = ctx.createStereoPanner();
  gain.gain.value = 0;
  filter.type = 'lowpass';
  filter.Q.value = -.8;
  delay.delayTime.value = .041;
  source.connect(filter).connect(gain);
  filter.connect(delay).connect(echo).connect(gain);
  gain.connect(stereo).connect(output);
  return {
    update(path: ReturnType<typeof acoustics>, level: number) {
      const t = ctx.currentTime;
      filter.frequency.setTargetAtTime(path.cutoff,t,.04);
      echo.gain.setTargetAtTime(path.echo,t,.04);
      stereo.pan.setTargetAtTime(path.pan,t,.035);
      gain.gain.setTargetAtTime(path.gain*level,t,.025);
    },
    close() {
      source.disconnect(filter);
      for (const node of [filter,gain,echo,delay,stereo]) node.disconnect();
    },
  };
}

// One private mix per listener. A guest receives no raw tracks for other guests, or their own voice.
export class Spatial {
  private sources = new Map<Seat,ReturnType<typeof speaker>>();
  private outputs = new Map<Seat,AudioNode>();
  private routes = new Map<Seat,Map<Seat,ReturnType<typeof route>>>();
  private talking = new Map<Seat,Listener[]>();
  private next = 0;
  private tags: HTMLElement[] = [];
  constructor(private ctx: AudioContext, private world: AquariumWorld) {
    this.outputs.set('host',ctx.destination);
  }

  source(id: Seat, track: MediaStreamTrack | null) {
    this.routes.get(id)?.forEach(r => r.close());
    this.routes.delete(id);
    this.sources.get(id)?.close();
    this.sources.delete(id);
    if (track) this.sources.set(id,speaker(this.ctx,track));
  }

  join(id: Seat, transceiver: RTCRtpTransceiver) {
    const output = this.ctx.createMediaStreamDestination();
    this.outputs.set(id,output);
    this.source(id,transceiver.receiver.track);
    return transceiver.sender.replaceTrack(output.stream.getAudioTracks()[0]);
  }

  leave(id: Seat) {
    this.source(id,null);
    this.routes.forEach(rows => {
      rows.get(id)?.close();
      rows.delete(id);
    });
    const output = this.outputs.get(id) as MediaStreamAudioDestinationNode | undefined;
    output?.stream.getTracks().forEach(t=>t.stop());
    this.outputs.delete(id);
    this.talking.delete(id);
    this.tags.forEach(el => el.hidden = true);
  }

  update(now: number, people: Listener[]) {
    if (now < this.next) return;
    this.next = now+64;
    this.talking.clear();
    for (const from of people) {
      const src = this.sources.get(from.id);
      if (!src) continue;
      const active = src.update(from,now);
      let rows = this.routes.get(from.id);
      if (!rows) this.routes.set(from.id, rows = new Map());
      for (const to of people) {
        const output = this.outputs.get(to.id);
        if (from === to || !output) continue;
        let edge = rows.get(to.id);
        if (!edge) rows.set(to.id, edge = route(this.ctx,src.output,output));
        const level = from.away || to.away ? 0 : to.levels[seats.indexOf(from.id)]/100;
        const path = acoustics(from,to,this.world);
        edge.update(path,level);
        if (active && level*path.gain > .025) {
          const list = this.talking.get(to.id) ?? [];
          list.push(from);
          this.talking.set(to.id,list);
        }
      }
    }
  }

  marks(id: Seat, view: AquariumRenderer) {
    return (this.talking.get(id) ?? []).flatMap(p => {
      const c = p.crab, at = view.project(c.x,c.y+c.radius*2.55,c.z);
      return at ? [{...at,label:'◖ '+nickname(p.id)+' ◗',held:false,speaking:true}] : [];
    });
  }

  show(view: AquariumRenderer) {
    const labels = this.marks('host',view);
    while (this.tags.length < labels.length) {
      const el = document.createElement('span');
      el.className = 'crab-talk';
      document.body.append(el);
      this.tags.push(el);
    }
    this.tags.forEach((el,i) => {
      const m = labels[i];
      el.hidden = !m;
      if (!m) return;
      el.style.left = m.x+'px';
      el.style.top = m.y+'px';
      el.textContent = m.label;
    });
  }
}
