export interface MachineSave {
  links:[string,string][];
  controls:[string,number][];
  lines:[string,string,number][];
}
export function readMachines(v:unknown):MachineSave|undefined {
  if(!v||typeof v!=='object')return;
  const {links,controls,lines}=v as MachineSave;
  const valid=(s:unknown)=>typeof s==='string'&&/^[a-z]+:[\w-]+(~\d+)?$/.test(s);
  if(![links,controls,lines].every(a=>Array.isArray(a)&&a.length<=600))return;
  return {
    links:links.filter(t=>Array.isArray(t)&&valid(t[0])&&valid(t[1])),
    controls:controls.filter(t=>Array.isArray(t)&&valid(t[0])&&[-1,0,1].includes(t[1])),
    lines:lines.filter(t=>Array.isArray(t)&&valid(t[0])&&valid(t[1])&&Number.isFinite(t[2])&&t[2]>=.36&&t[2]<=4),
  };
}
