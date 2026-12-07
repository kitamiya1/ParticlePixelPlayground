import { clamp, mulberry32 } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import type { V3 } from './AquaGrab';
import { noiseGrid, packedSkin } from './bottomFishModel';

const back: V3 = [56, 49, 42], eye: V3 = [20, 18, 15];
/** misc.x identifies trunk, forelimbs, hindlimbs or eyes; misc.y weights distal limb motion. */
export function buildNewt(coarse = false) {
  const mb = new MeshBuilder();
  function join(a: number[], b: number[]) {
    for (let j=0; j<a.length; j++) {
      const k=(j+1)%a.length;
      mb.triByNormals(a[j],a[k],b[k]); mb.triByNormals(a[j],b[k],b[j]);
    }
  }
  // Long compressed tail, stout trunk, narrowed neck and broad blunt muzzle.
  const sections = [
    [-.33,.001,.002,.004],[-.30,.005,.018,.005],[-.24,.009,.031,.007],[-.17,.015,.036,.008],
    [-.09,.022,.032,.006],[-.042,.040,.032,0],[.025,.053,.040,0],[.095,.057,.042,0],
    [.156,.050,.041,.002],[.195,.044,.036,.004],[.222,.057,.042,.007],
    [.253,.062,.046,.009],[.282,.056,.035,.006],[.302,.046,.024,.002],[.323,.026,.013,0],[.33,.001,.002,0]
  ];
  let last: number[] = [];
  const sides = coarse ? 8 : 16;
  for (let i=0; i<sections.length; i++) {
    if (coarse && [2,6,8,12,14].includes(i)) continue;
    const [z,w,h,y]=sections[i], prev=sections[Math.max(0,i-1)], next=sections[Math.min(i+1,sections.length-1)];
    const ring: number[]=[];
    for (let j=0;j<sides;j++) {
      const a=j*2*Math.PI/sides, x=Math.cos(a), v=Math.sin(a);
      const nx=x/w, ny=v/h, nz=-(nx*x*(next[1]-prev[1])+ny*(v*(next[2]-prev[2])+next[3]-prev[3]))/(next[0]-prev[0]);
      ring.push(mb.vertex(w*x,y+h*v,z,nx,ny,nz,...back,1,0));
    }
    if (last.length) join(last,ring);
    if (i===0 || i===sections.length-1) {
      const end = mb.vertex(0,y,z,0,0,Math.sign(z),...back,1,0);
      for (let j=0;j<sides;j++) mb.tri(end,ring[j],ring[(j+1)%sides],0,0,Math.sign(z));
    }
    last=ring;
  }
  function tube(path: V3[], radii: number[], mask: number, weights: number[], color: V3, facets=5) {
    let prev: number[]=[];
    path.forEach((p,i) => {
      const a=path[Math.max(0,i-1)], b=path[Math.min(path.length-1,i+1)];
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2], flat=Math.hypot(dx,dz)||1, len=Math.hypot(dx,dy,dz)||1;
      const ring: number[]=[];
      for (let j=0;j<facets;j++) {
        const c=Math.cos(j*2*Math.PI/facets),s=Math.sin(j*2*Math.PI/facets);
        const nx=c*dz/flat-s*dx*dy/(flat*len), ny=s*flat/len, nz=-c*dx/flat-s*dz*dy/(flat*len);
        ring.push(mb.vertex(p[0]+radii[i]*nx,p[1]+radii[i]*ny,p[2]+radii[i]*nz,nx,ny,nz,...color,mask,weights[i]));
      }
      if (prev.length) join(prev,ring);
      prev=ring;
    });
  }
  for (const side of [-1,1]) {
    const at=(x:number,y:number,z:number): V3 => [x*side,y,z];
    for (const fore of [true,false]) {
      const z=fore ? .168 : -.016, mask=fore ? .35 : .65;
      const wrist=at(fore?.100:.108,-.054,z+(fore?.012:-.053));
      tube([at(.032,-.004,z), at(.077,-.025,z+(fore?-.033:.026)), wrist],
        [.019,.015,.012],mask,[0,.46,1],back,coarse?4:7);
      const toes=fore?4:5;
      for (let j=0;j<toes;j++) {
        const spread=(j/(toes-1)-.5), a=spread*1.95 + (fore?.38:1.25);
        const len=.029+.016*(1-Math.abs(spread)*1.6);
        tube([wrist,at(Math.abs(wrist[0])+Math.sin(a)*len*.55,-.06,wrist[2]+Math.cos(a)*len*.50),
          at(Math.abs(wrist[0])+Math.sin(a)*len,-.064,wrist[2]+Math.cos(a)*len)],
          [.005,.004,.0008],mask,[1,1,1],back,coarse?3:5);
      }
    }
    // Prominent eyes and raised parotoid glands; pupils face out and forward.
    tube([at(.036,.024,.204),at(.047,.029,.221),at(.047,.027,.24)], [.003,.014,.005],0,[0,0,0],[64,55,43],7);
    tube([at(.040,.023,.249),at(.048,.031,.261),at(.052,.032,.272),at(.049,.030,.28)],
      [.008,.016,.014,.003],0,[0,0,0],[97,81,49],9);
    tube([at(.054,.034,.257),at(.059,.034,.266),at(.055,.034,.274)], [.003,.009,.003],0,[0,0,0],eye,8);
    if (!coarse) {
      tube([at(.059,.038,.267),at(.061,.039,.27),at(.060,.039,.272)], [.001,.002,.0007],0,[0,0,0],[198,186,143]);
      tube([at(.025,-.004,.322),at(.044,-.005,.307),at(.054,-.009,.282)], [.001,.0017,.0008],0,[0,0,0],eye);
    }
  }
  return mb.finish();
}

// Periodic packed skin. Red stores pigment islands; GB are the normal map, alpha roughness.
export function newtSkin() {
  const w=256,h=64, data=new Uint8Array(w*h*4), relief=new Float32Array(w*h);
  const rng=mulberry32(711), patch=noiseGrid(13,6,rng), edge=noiseGrid(29,11,rng), grain=noiseGrid(93,37,rng);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const i=x+y*w,u=x/w,v=y/h,g=grain(u,v),e=edge(u,v);
    data[i*4]=255*clamp((patch(u+.031*e,v+.07*e)+.17*e-.49)*6,0,1);
    relief[i]=.65*g*g+.13*e;
    data[i*4+3]=70+63*g;
  }
  const at=(x:number,y:number)=>relief[(x+w)%w+w*((y+h)%h)];
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const i=(y*w+x)*4;
    data[i+1]=128+116*(at(x-1,y)-at(x+1,y));
    data[i+2]=128+116*(at(x,y-1)-at(x,y+1));
  }
  return packedSkin(data,w,h);
}
