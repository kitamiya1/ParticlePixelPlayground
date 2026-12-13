"""CC0標本の部位別断面と写真を焼く。入力版と座標系は crab-lab.md を参照。"""
from pathlib import Path
import hashlib
import io
import json
import struct
import sys
import zipfile

import numpy as np
from PIL import Image


def read(path):
    if str(path).endswith('.zip'):
        z=zipfile.ZipFile(path); buf=z.read(next(n for n in z.namelist() if n.endswith('.glb')))
    else:buf=open(path,'rb').read()
    size = struct.unpack_from('<I',buf,12)[0]
    g = json.loads(buf[20:20+size])
    data = memoryview(buf)[28+size:]
    def view(i):
        b=g['bufferViews'][i];o=b.get('byteOffset',0);return data[o:o+b['byteLength']]
    def acc(i):
        a=g['accessors'][i]; d={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']]
        n={'VEC3':3,'VEC2':2,'VEC4':4,'SCALAR':1,'MAT4':16}[a['type']];b=g['bufferViews'][a['bufferView']]
        return np.ndarray((a['count'],n),d,view(a['bufferView']),a.get('byteOffset',0),strides=(b.get('byteStride',n*np.dtype(d).itemsize),np.dtype(d).itemsize))
    return g,acc,view

def align(x,f):
    if not f: return np.column_stack((320-x[:,0]*8000,320+x[:,1]*8000,320+x[:,2]*8000))
    a,b,c=x.T*110
    return np.column_stack((320-.921*a-.39*c,320+.39*a-.921*c,320-b))

OUT=Path(__file__).resolve().parents[3]/'src/aquarium/crabLab'
HASH=['52d3b7e15754ddec51286f2ac5fd70e0edd0af92c683c1c039f7044ff2351267',
                        'db24948874ceca6ce712bca01a00575831d877583657a6054f5fb17fe6d40b9e',
                        '61a82c6de328782e261e53bc8434d32830c26a41fa65d0c03722e3e77f7896b3']

def cloud(path,f):
    g,a,v=read(path)
    points=[]
    for m in g['meshes']:
        p=m['primitives'][0]
        mat=p['material']
        if not mat: continue  # 物差し
        im=np.asarray(Image.open(io.BytesIO(v(g['images'][mat]['bufferView']))))
        at=p['attributes']
        samples=np.column_stack((align(a(at['POSITION']),f),a(at['TEXCOORD_0'])))
        # 面内の追加標本はUVを補間してからJPEGを引く。分割境界の頂点を溶接しない。
        idx=a(p['indices']).reshape(-1,3)
        samples=np.vstack((samples,samples[idx].mean(1)))
        # シオマネキの第2画像は U=1..2。GLB指定の REPEAT で参照。
        u,w=((samples[:,3:]%1)*len(im)).astype(int).T
        points.append(np.column_stack((samples[:,:3],im[w,u])))
    return np.vstack(points)

# 真上の x, 前方, 高さ, 断面の半径2本。密着した節を隣の面から分けるためのガイド。
# 脚は重なりの少ない側を採って左右共用。各列は股から膝、足首、爪先の順。
WALK=[
    [
    [[415,302,323,10,11],[469,316,340,10,13],[503,336,340,10,11],[535,350,322,9,11],[559,360,302,8,9],[562,360,264,6,7],[554,362,229,2,3]],
    [[413,266,324,10,11],[475,279,346,12,13],[523,293,355,10,11],[560,265,328,11,12],[590,243,303,8,10],[594,224,277,5,6],[586,211,248,2,3]],
    [[391,253,335,12,13],[449,239,353,14,13],[507,239,365,10,11],[516,194,347,11,11],[525,151,322,10,10],[508,129,303,6,6],[484,116,286,2,3]],
    [[383,241,337,10,10],[409,212,358,12,12],[448,194,373,10,10],[441,155,379,10,10],[424,116,369,8,9],[397,106,368,5,6],[369,98,359,2,3]]
    ],[
    [[412,276,281,12,16],[475,274,281,14,21],[524,293,276,11,16],[547,279,239,11,15],[552,256,193,10,11],[549,241,166,7,9],[532,217,135,3,5]],
    [[414,252,314,13,18],[489,236,315,17,31],[547,244,318,14,21],[554,189,318,14,18],[555,134,315,12,14],[555,75,315,7,8],[532,36,313,2,3]],
    [[410,230,351,14,20],[466,206,352,19,31],[516,194,365,14,21],[505,164,364,12,16],[501,129,377,10,12],[494,89,390,7,9],[476,69,404,2,3]],
    [[269,225,360,11,17],[243,205,393,17,23],[206,179,434,11,17],[215,133,427,13,17],[246,93,416,9,12],[265,78,415,5,6],[291,70,416,2,3]]
    ]]
# 腕、掌、不動指、可動指。サワガニ大鋏は掌が寝ている。
CLAWS=[
    [
    [[[419,339,323,14,15],[466,358,340,18,18],[476,393,330,19,21]],
        [[475,389,325,15,16],[464,416,309,17,22],[447,428,292,15,17]],
        [[451,436,294,8,11],[427,446,274,7,9],[407,439,261,3,4]],
        [[450,419,293,9,10],[428,424,274,7,9],[406,431,261,3,4]]],
    [[[219,335,307,16,16],[173,347,315,19,21],[142,388,306,27,24]],
        [[137,392,297,21,25],[158,417,257,28,44],[184,423,239,29,44],[209,432,228,22,30]],
        [[195,459,240,12,15],[234,469,218,11,13],[264,462,205,8,10],[280,445,198,3,4]],
        [[196,401,239,14,15],[225,410,216,10,12],[254,414,205,7,9],[281,418,200,3,4]]]
    ],[
    [[[409,303,322,10,10],[449,328,349,12,12],[477,353,344,10,12]],
        [[472,349,346,9,10],[490,371,338,10,12],[508,389,318,11,14]],
        [[503,389,316,7,8],[512,405,299,6,7],[527,421,281,3,4]],
        [[511,383,324,7,7],[531,391,302,6,6],[542,405,285,2,3]]],
    [[[273,308,331,16,19],[223,340,338,26,40],[196,387,341,30,40],[160,438,343,32,33]],
        [[106,461,304,22,33],[135,475,300,38,54],[187,487,295,39,67],[237,495,290,33,66],[267,502,289,25,58]],
        [[247,502,252,21,25],[314,513,230,17,23],[386,523,224,13,17],[456,542,244,10,14],[522,553,265,4,5]],
        [[251,497,329,19,24],[306,505,324,17,21],[388,526,313,14,18],[458,547,295,10,15],[530,551,267,4,5]]]
    ]]

def unit(a):
    return a/np.linalg.norm(a,axis=-1,keepdims=True)

def tube(cloud,path,up):
    p=np.array(path,float)
    xyz=p[:,:3]
    reach=p[:,3:].max()*1.6
    c=cloud[np.all((cloud[:,:3]>xyz.min(0)-reach)&(cloud[:,:3]<xyz.max(0)+reach),1)]
    delta=np.diff(xyz,axis=0)
    length=np.linalg.norm(delta,axis=1)
    # 最寄りの中心線への射影と方位
    d=c[:,None,:3]-xyz[:-1]
    t=(d*delta).sum(2)/length**2
    dist=np.linalg.norm(d-np.clip(t,0,1)[:,:,None]*delta,axis=2)
    i=dist.argmin(1)
    k=t[np.arange(len(i)),i]
    along=(np.r_[0,length.cumsum()][i]+length[i]*k)/length.sum()
    rel=c[:,:3]-xyz[i]-k[:,None]*delta[i]
    axis=unit(delta[i])
    side=unit(np.cross(up,axis))
    high=np.cross(axis,side)
    a,b=((rel*side).sum(1),(rel*high).sum(1))
    u,v=(p[i,3:]+np.clip(k,0,1)[:,None]*np.diff(p[:,3:],axis=0)[i]).T
    return c,np.arctan2(b/v,a/u)/(2*np.pi),along,np.hypot(a/u,b/v)

def shell(c,f):
    # 背腹軸を基準とする楕円体からの変位。脚の付け根を除外。
    x,z,y=c[:,:3].T
    if f:
        x,z,y=(x-340)/103,(z-292)/74,(y-351+.10*(x-340))/66
    else:
        x,z,y=(x-319)/110,(z-321)/88,(y-341)/54
    return c,np.arctan2(x,z)/(2*np.pi),np.arctan2(y,np.hypot(x,z))/np.pi+.5,np.sqrt(x*x+y*y+z*z)

def blur(a):
    b=(np.roll(a,1,1)+a*2+np.roll(a,-1,1))*.25
    return (b[np.r_[0,:len(b)-1]]+2*b+b[np.r_[1:len(b),-1]])*.25

def tile(sample,w,h,body):
    c,u,v,r=sample
    valid=(v>=0)&(v<=1)&(r>(.69 if body else .47))&(r<(1.36 if body else 1.56))
    u,v,r=u[valid],v[valid],r[valid]
    # 距離が極端な標本（隣の脚など）の影響を下げる。
    weight=np.exp(-((r-1)/(.19 if body else .33))**2)
    values=np.column_stack((c[valid,3:],r,np.ones(len(r))))*weight[:,None]
    ix=(u*w).round().astype(int)%w
    iy=(v*(h-1)).round().astype(int)
    a=np.zeros((h,w,5))
    np.add.at(a,(iy,ix),values)
    if not a.sum(): raise ValueError('empty patch')
    # 周方向のみ周期境界。標本のない画素は粗い段から補間する。
    levels=[]
    while True:
        levels.append(blur(a))
        if min(a.shape[:2])<4: break
        a=levels[-1][::2,::2]
    fill=values.sum(0)/weight.sum()
    for a in reversed(levels):
        if fill.ndim==3: fill=blur(fill.repeat(2,0).repeat(2,1)[:len(a),:a.shape[1]])
        fill=(a+fill*.055)/(a[:,:,4:]+.055)
    return fill[:,:,:4]


def bake(path,f):
    c=cloud(path,f)
    atlas=np.zeros((512,512,3),np.uint8)
    data=bytearray()
    def patch(key,sample,x,y,width,height,n,k):
        w,h=width-8,height-8
        field=tile(sample,w,h,key==0)
        rgb=field[:,:,:3].round().clip(0,255).astype(np.uint8)
        atlas[y:y+height,x:x+width]=np.pad(np.pad(rgb,((0,0),(4,4),(0,0)),mode='wrap'),((4,4),(0,0),(0,0)),mode='edge')
        # 頂点に渡す変位と色。写真を読まなくても組み立て可能。
        for _ in range(3): field=blur(field)
        j=np.round(np.arange(n)*w/n).astype(int)
        i=np.round(np.linspace(0,h-1,k+2 if not key else k)).astype(int)
        if not key: i=i[1:-1]
        grid=field[i[:,None],j].copy()
        grid[:,:,3]*=128
        data.extend(struct.pack('<7H',key,x+4,y+4,w,h,n,k))
        data.extend(grid.round().clip(0,255).astype('u1').tobytes())
    patch(0,shell(c,f),0,0,304,256,64,28)
    # 1–6 = 左右の腕・掌・可動指。不動指と爪先は所属骨 + 25。
    for side,parts in enumerate(CLAWS[f]):
        for i,p in enumerate(parts):
            up=[0,-1,0] if not f and i and side else [0,0,1]
            patch([1,2,27,3][i]+3*side,tube(c,p,up),304+52*i,128*side,52,128,[12,18,12,12][i],[8,8,6,8][i])
    # 7–14 = 左の歩脚。右は同じ形状データを共有する。
    for i,p in enumerate(WALK[f]):
        for j,(start,y,h) in enumerate([(0,256,96),(2,352,96),(4,448,64)]):
            patch([7,8,33][j]+2*i,tube(c,p[start:start+3],[0,0,1]),128*i,y,128,h,9,[8,8,5][j])
    name=['sawagani','fiddler'][f]
    Image.fromarray(atlas).save(OUT/(name+'.webp'),quality=90,method=6)
    (OUT/(name+'.bin')).write_bytes(data)

def motion(path):
    g,a,_=read(path)
    anim=g['animations'][0]
    curves=[]
    for name in ['Bone.172','Bone.077']:
        channel=next(ch for ch in anim['channels'] if ch['target']['path']=='rotation'
                                                            and g['nodes'][ch['target']['node']]['name']==name)
        sampler=anim['samplers'][channel['sampler']]
        q=a(sampler['output'])
        if not np.allclose(a(sampler['input']).ravel()*24,np.arange(1,251)): raise ValueError(name)
        angle=2*np.arccos(np.clip(abs(q@q[0]),0,1))
        curves.append(np.round(255*(1-angle/angle.max())).astype('u1'))
    (OUT/'grip.bin').write_bytes(np.column_stack(curves).tobytes())

if __name__=='__main__':
    paths=list(map(Path,sys.argv[1:]))
    if len(paths)!=3 or [hashlib.sha256(p.read_bytes()).hexdigest() for p in paths]!=HASH:
        sys.exit('Expected recorded sawagani.glb fiddler.glb animated.zip')
    bake(paths[0],0)
    bake(paths[1],1)
    motion(paths[2])
