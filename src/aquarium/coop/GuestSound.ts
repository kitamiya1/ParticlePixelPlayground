import { AquaAudio } from '../AquaAudio';
import { bodyVoice, STEP_AUDIO } from '../audio/size';

// Select the same local effects as the main scene. No host desktop audio or save is transferred.
const actions: Record<string,string> = {
  threat:'threat',
  enterWater:'enterWater', exitWater:'exitWater', jump:'jump', stroke:'stroke', land:'land-floor',
  swimStart:'swimStart', dig:'dig', fill:'fill', bite:'eat-crunch', finish:'gulp',
};
const surfaces = new Set(['sand','soil','wood','plastic','stone','glass','metal','floor']);
type State = { step:number; speed:number; ground:boolean; wet:number; radius:number; material:string;
  sound:{id:number;kind:string}; left?:string; right?:string };

export class GuestSound {
  readonly audio = new AquaAudio();
  private last = 0;
  private step = 0;
  private held = [false,false];

  stop() {
    this.last = this.step = 0;
    this.held = [false,false];
    this.audio.bank?.loop('tank',0);
    this.audio.bank?.loop('underwater',0);
  }

  update(m: State) {
    const a = this.audio;
    if (!a.ready || !a.bank || a.prefs.muted || !Number.isFinite(m.radius) || !Number.isFinite(m.wet)) return;
    const wet = Math.max(0,Math.min(1,m.wet));
    a.bank.underwater(wet);
    if (a.useClips) {
      a.bank.loop('tank',.27*Math.sqrt(1-wet));
      a.bank.loop('underwater',.27*Math.sqrt(wet));
    }
    const { pitch,level } = bodyVoice(Math.max(.05,Math.min(1,m.radius)));
    const step = Math.floor(m.step*STEP_AUDIO.frequency/Math.PI);
    if (step !== this.step && m.ground && m.speed > .05) {
      const mat = surfaces.has(m.material) ? (m.material === 'soil' ? 'sand' : m.material) : 'floor';
      a.cue((m.speed > 2 ? 'run-' : 'walk-')+mat, .16*level,step%2 ? .14 : -.14,pitch);
    }
    this.step = step;
    if (m.sound && m.sound.id > this.last && Object.hasOwn(actions,m.sound.kind)) {
      this.last = m.sound.id;
      a.cue(actions[m.sound.kind],.32*level,0,pitch);
    }
    [!!m.left,!!m.right].forEach((held,i)=>{
      if (held !== this.held[i]) {
        const pan = i ? .32 : -.32;
        if (held) a.clawTouch('shell',pan,.45); else a.clawRelease(pan,true,i?'R':'L');
        this.held[i] = held;
      }
    });
  }
}
