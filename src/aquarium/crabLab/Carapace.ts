import { Vector3 } from 'three';
import { noise2 } from '../../core/math';
import { Surface, tint, type Ring } from './Surface';

// 正中前端から後端までの半輪郭。眼窩の切れ込みと外眼窩歯を含む。
// 単位は 1/1000 wu、甲幅は両種とも 580。
const stream = [[0,230],[48,226],[78,224],[91,213],[105,195],[125,189],[146,195],
  [169,207],[188,205],[213,187],[247,153],[277,102],[290,47],[288,-10],[272,-69],
  [243,-128],[195,-174],[142,-202],[94,-220],[0,-225]];
const tidal = [[0,186],[16,183],[29,162],[66,164],[129,165],[190,158],[246,148],
  [290,161],[280,120],[268,79],[258,26],[235,-35],[210,-86],[174,-133],[149,-162],[95,-171],[0,-174]];

function outline(points:number[][]) {
  const half=points.flatMap(([x,z],i)=>{
    if(!i) return [];
    const [a,b]=points[i-1];
    return Array.from({length:3},(_,j)=>[(a+(x-a)*j/3)/1000,(b+(z-b)*j/3)/1000]);
  });
  return [...half,[0,points[points.length-1][1]/1000],...half.slice(1).reverse().map(([x,z])=>[-x,z])];
}

function shell(m:Surface, fiddler:boolean) {
  const rim=outline(fiddler?tidal:stream);
  const rings:Vector3[][]=[],colors:number[][]=[];
  // 胸側の段、側壁、縁取りと背面。甲溝は輪郭に沿う同心円にしない。
  const sections=[[.26,-.097],[.62,-.087],[.8,-.062],[.93,-.032],[.986,.006],[1,.028],[.997,.035]];
  for(let i=0;i<20;i++) {
    const r=.984-i*.049;
    sections.push([r,.036+(fiddler?.052:.09)*Math.pow(1-r*r,fiddler?.45:.64)]);
  }
  for(const [i,[r,h]] of sections.entries()) {
    const row:Vector3[]=[],col:number[]=[];
    for(const [px,pz] of rim) {
      const x=px*r,z=pz*r,a=Math.abs(x);
      const mottling=noise2(x*41,z*44,183), fleck=noise2(x*111,z*101,7);
      const groove=Math.exp(-Math.pow((a-.068-.32*z)/.013,2)-Math.pow((z+.02)/.098,2))
        +Math.exp(-Math.pow((z+.045-.58*x*x)/.012,2)-Math.pow(x/.081,4));
      let y=h, c:number;
      if(i<3) c=[0xae7657,0xe0b28a,0x744133][i];
      else if(fiddler) {
        const patch=mottling+.32*fleck+.26*Math.cos(72*z+Math.sin(54*x))+2.3*z;
        c=i===6?0xf1dcc0:i<5?0x31212c:tint(0x21182a,0xe2d4bf,(patch-.28)*3.6);
        if(i>=7) y+=.006*mottling-.009*groove+.006*Math.cos(x*32)*Math.sin(z*19);
      } else {
        const band=Math.max(0,(r-.75)*3.8);
        c=tint(0x361e22,0xa83d1e,band*.7+.19*mottling+.1*fleck+.08);
        if(i===6) c=0xbb5129;
        if(i>=7){
          y+=.002*mottling-.012*groove+.007*Math.cos(x*34)*Math.sin(z*21);
          c=tint(c,0x160e15,.45*groove);
        }
      }
      row.push(new Vector3(x,y,z));col.push(c);
    }
    rings.push(row);colors.push(col);
  }
  m.skin(rings,colors,new Vector3(0,-.1,0),new Vector3(0,fiddler?.088:.126,0));
}

export function carapace(m:Surface, fiddler:boolean) {
  if(m.scan) m.scan.shell(m,fiddler);
  else shell(m,fiddler);

  const stream=!!m.scan&&!fiddler;
  for(const s of [-1,1]) {
    // 眼柄、角膜、眼窩下縁。シオマネキの眼は中央寄りから立ち上がる。
    const base=fiddler?.04:.123, z=fiddler?.169:stream?.211:.197;
    const eye=fiddler?.109:stream?.132:.15, h=fiddler?.223:stream?.076:.112;
    const lip:Ring[]=fiddler?
      [[s*.016,.027,.176,.012,.014,0xffcf96],[s*.102,.029,.176,.011,.01,0xf8e4c5],
       [s*.209,.022,.161,.01,.011,0xe4b582],[s*.287,.034,.16,.005,.005,0xfde2aa]]:
      [[s*.073,.038,.218,.011,.009,0x6e251b],[s*.119,.025,.198,.013,.012,0xa3351a],
       [s*.156,.03,.205,.011,.009,0xba5422],[s*.186,.043,.203,.007,.007,0x702219]];
    m.sweep(lip,9);
    m.sweep([[s*base,.018,z,.021,.02,0x472420],[s*base,.046,z+.004,.016,.016,fiddler?0xc3a17b:0x782d1b],
      [s*(eye-.006),h-.019,z+.023,.013,.013,fiddler?0x9b8966:0x431e1a],
      [s*eye,h,z+.024,.016,.016,0x312223]],12,[0,0,1]);
    m.oval(s*eye,h,z+.024,.021,fiddler?.03:.022,.021,0x0a090e,16);
    if(stream) {
      m.oval(s*.128,.044,.222,.033,.022,.018,0x67281a);
      m.oval(s*eye-.006,h+.011,z+.04,.005,.005,.004,0xffdeb2,8);
      m.sweep([[s*.048,.014,.204,.01,.008,0x683118],[s*.081,.019,.246,.006,.006,0xcd7543],
        [s*.112,.01,.278,.002,.002,0xffbf7e]],7);
    }
    // 颊部とひげ。口器そのものは第3顎脚ボーン。
    m.oval(s*.089,-.022,z-.017,.058,.046,.029,fiddler?0x9a5442:0x974423,12);
    m.sweep([[s*.018,.012,z,.006,.006,0x5d2615],[s*.04,.024,z+.051,.004,.004,0xd49054],
      [s*.072,.031,z+.078,.001,.001,0xffdfa3]],6);
    for(let k=0;k<3;k++) m.oval(s*(.122-.012*k),-.069,-.092+k*.065,.068,.025,.036,0xca9162);
    m.bone=s===1?23:24;
    m.sweep([[0,0,-.024,.014,.024,0x6d3325],[-s*.017,.002,0,.025,.033,0xc98752],
      [-s*.029,0,.017,.014,.031,0xf2ce98],[-s*.038,-.003,.023,.004,.022,0x6f3929]]);
    if(stream) {
      m.sweep([[-s*.008,-.024,.007,.009,.009,0x92461c],[-s*.018,.003,.029,.009,.007,0xdf8a48],
        [-s*.032,.017,.032,.005,.004,0xffcf91]],8,[0,0,1]);
      for(let i=0;i<4;i++)m.oval(-s*.031,-.016+i*.01,.028,.006,.004,.006,0xf9d09d,6);
    }
    m.bone=0;
  }
  if(stream) {
    m.oval(0,-.091,-.028,.146,.045,.169,0xb97848,18);
    // 雄の細くなる腹節と三角形の尾節。甲の腹面から少しずつ浮かす。
    for(let i=0;i<7;i++) {
      const w=.099-.01*i,z=-.143+i*.041,y=-.124+1.07*z*z;
      m.sweep([[0,y,z-.024,w*.8,.015,0x955535],[0,y-.005,z-.012,w,.022,0xe7ae75],
        [0,y-.004,z+.012,w*.95,.021,0xffda9e],[0,y,z+.021,i===6?.006:w*.8,.008,0xbc7640]],14);
    }
  } else for(let i=0;i<6;i++) m.oval(0,-.095+i*.002,-.139+i*.047,.096-i*.011,.014,.029,0xf0c899);
}
