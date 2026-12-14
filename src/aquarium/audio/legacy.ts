import type { AquaAudio } from '../AquaAudio';

// 同じ関数と、複数の音を重ねる本編の組み合わせを試聴する。
export const legacy: Record<string, (a: AquaAudio) => void> = {
  shut: a => a.clawShut(.28), shutSmall: a => a.clawShut(-.28, false),
  release: a => a.clawRelease(), clickOn: a => a.click(true), clickOff: a => a.click(false),
  slip: a => a.slip(), creak: a => a.setClawStrain('R', .8, .28),
  tug: a => a.setTug({ load: .85, rub: .4, extV: .06, env: .3 }),
  grunt: a => a.grunt(.7), pop: a => a.pop(.6), slurp: a => a.slurp(.65), tear: a => a.tear(),
  bubble: a => a.bubble(), gulp: a => a.gulp(), spit: a => a.spit(false), spitHeld: a => a.spit(true),
  frog: a => a.frogCall(.34, .6), visitor: a => a.visitorSteps(.35, -.1),
  pump: a => a.setAir(.85, 0), air: a => a.setAir(0, .95),
  cut: a => a.tear(), autotomy: a => a.tear(), threat: a => a.clawTouch('shell', 0, .35),
  bounce: a => a.bubble(undefined, .18), resist: a => { a.grunt(.6); a.bubble(); },
  crush: a => { a.tear(); a.pop(.22); },
  switch: a => { a.click(true); a.clawTouch('shell', 0, .6); },
  dial: a => a.clawTouch('shell', 0, .3), bagThud: a => a.clawTouch('wood', 0, .7),
  bagRip: a => { a.tear(); a.pop(.3); }, spill: a => a.clawTouch('stone', 0, .25),
};
for (const k of ['stone', 'wood', 'glass', 'plant', 'soft', 'shell'] as const)
  legacy['touch-' + k] = a => a.clawTouch(k);
for (const k of ['leaf', 'crunch', 'soft', 'squish'] as const)
  legacy['eat-' + k] = a => a.munch(k);
