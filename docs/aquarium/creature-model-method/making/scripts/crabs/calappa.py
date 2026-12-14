"""Calappa lophos: retain the dorsal scan, build the folded parts separately."""
import json
import sys
from pathlib import Path

import numpy as np
from fiddler_parts import adjacency, components, rings, pack
from fiddler_source import bake
from PIL import Image
from measured_parts import prepare
from reference_plates import Plates


def dorsal(out):
    scan = np.load(out/'light.npz')
    p,t = prepare(scan['p'].astype(float),scan['t'])
    x,y,z = p[t].mean(1).T
    r = abs(x-249)
    # Trailing skirt, lateral spines and eye ridge. Exclude the dorsal
    # crests of both folded palms even where they touch the forehead.
    roof = (y>np.interp(z,[100,150,240,270,310],[-24,-21,-17,0,20]))
    roof &= (z<380-.51*r+.32*y)&((z<246)|(r<217))
    adj = adjacency(t)
    groups = sorted(components(adj,roof),key=lambda g:-len(g[0]))
    keep = next(f for f,_ in groups if roof[f[0]])
    labels = np.zeros(len(t),int)
    labels[keep] = 25
    np.savez(out/'split.npz',p=p,t=t[keep],labels=labels[keep])
    pts,tri = list(p),list(t[keep])
    for rim,_,_ in rings(t,adj,labels,25):
        pole = p[rim].mean(0)
        if len(rim)>100:
            pole = [249,-47,235]
        tri.extend([[b,a,len(pts)] for a,b in zip(rim,np.roll(rim,-1))])
        pts.append(pole)
    ids,faces = np.unique(tri,return_inverse=True)
    np.savez(out/'parts.npz',p=np.array(pts)[ids],t=faces.reshape(-1,3),joints=np.full(len(ids),25))


def shield(mesh,scan,side,key):
    # Sample the outer relief from the full scan, before decimation. Behind
    # the crest the scan merges with the carapace, so stop at the traced rim.
    r = side*(scan[:,0]-249)
    front = (r>0)&(scan[:,2]>300-.0016*r*r)
    r,y,z = r[front],scan[front,1],scan[front,2]
    rows = []
    u = np.arange(32)*np.pi/16
    for x in np.linspace(226,4,71):
        lo = np.interp(x,[4,19,37,75,140,191,219,226],[-81,-96,-103,-102,-97,-86,-74,-54])
        hi = np.interp(x,[4,16,26,37,63,90,145,182,210,226],[-78,-72,-38,42,51,50,33,15,-10,-43])
        if side>0:
            lo += 7*np.clip((x-5)/60,0,1)
            hi += 5*np.clip((x-40)/25,0,1)
        # Unequally spaced teeth, taller towards the midline.
        for tooth in [27,41,56,72,89,107,126,146,166]:
            hi += (24-.07*tooth)*max(0,1-abs(x-tooth)/8)**1.5 if x>=33 else 0
        h = (hi+lo)/2+(hi-lo)/2*np.cos(u)
        strip = abs(r-x)<3.5
        sy,sz = y[strip],z[strip]
        surface = []
        for v in h:
            sample = sz[abs(sy-v)<3]
            surface.append(np.percentile(sample,96) if len(sample) else 384-.00176*x*x)
        # Spoon-shaped inner wall with a thick lower lip, thinning dorsally.
        width = np.interp(x,[4,17,47,115,180,215,226],[2,12,19,25,22,15,4])
        # Near the free tooth the scan jumps across to the mouth. Continue
        # the ventral rim through this occlusion instead of following it.
        guide = 384-.00176*x*x+np.interp(h,[-105,-85,-40,0,60],[-48,-37,-10,0,9])
        mix = np.clip((x-18)/27,0,1)
        outer = guide+mix*np.clip(np.array(surface)-guide,-11,11)
        depth = outer-width*(1-np.sin(u))*(1-.38*np.cos(u))
        depth += 8*np.minimum(0,np.sin(u))**2*np.sin(u)**2
        rows.append(np.stack([np.full(len(u),249+side*x),h,depth],1))
    mesh.loft(key,0,np.array(rows))
    return rows[-1][16]


def ventral_photo(out):
    # Unlit orthographic projection in source-belly.png coordinates (2 px / unit).
    scan = np.load(out/'source.npz')
    p = scan['p']
    rgb = np.asarray(Image.open(out/'source.png'))
    canvas = np.zeros((1080,1080,3),np.uint8)
    depth = np.full(canvas.shape[:2],np.inf)
    xy = p[:,[0,2]]*[2,-2]+[40,1040]
    faces = scan['t']
    keep = (p[:,1]<0)&(p[:,2]>115)&(p[:,2]<310)
    faces = faces[keep[faces].all(1)]
    a,b,c = xy[faces].transpose(1,0,2)
    x,y = (np.minimum(np.minimum(a,b),c)-.5).astype(int).T
    w,h = (np.maximum(np.maximum(a,b),c)-.5).astype(int).T-[x,y]
    u,v = (b-a).T
    r,s = (c-a).T
    det = u*s-v*r
    for j in range(h.max()+1):
        row = np.flatnonzero((h>=j)&(abs(det)>1e-8))
        for i in range(w[row].max()+1):
            k = row[w[row]>=i]
            dx,dy = x[k]+i+.5-a[k,0],y[k]+j+.5-a[k,1]
            t = (dx*s[k]-dy*r[k])/det[k]
            q = (dy*u[k]-dx*v[k])/det[k]
            hit = (t>=0)&(q>=0)&(t+q<=1)
            if not hit.any():
                continue
            k = k[hit]
            weights = np.array([1-t[hit]-q[hit],t[hit],q[hit]]).T
            d,tx,ty = np.einsum('ij,ijk->ik',weights,p[faces[k]][:,:,[1,6,7]]).T
            xx,yy = x[k]+i,y[k]+j
            np.minimum.at(depth,(yy,xx),d)
            near = depth[yy,xx]==d
            canvas[yy[near],xx[near]] = rgb[(ty[near]*rgb.shape[0]).astype(int)%rgb.shape[0],
                                            (tx[near]*rgb.shape[1]).astype(int)%rgb.shape[1]]
    return canvas


def walking_legs(out,atlas,faces,joints):
    # Centre lines and safe half-widths on the ventral photograph, ordered
    # merus, carpus, propodus, dactyl. Hidden areas use the same segment.
    strips = [
        [(348,574,308,598,9),(172,610,212,565,6),(239,545,294,486,10),(310,478,372,474,5)],
        [(335,615,217,646,13),(182,633,245,595,10),(252,591,322,520,9),(335,516,404,501,5)],
        [(325,687,241,689,7),(230,679,247,694,4),(248,697,291,680,5),(300,678,400,651,3)],
        [(330,752,297,744,4),(235,711,245,731,4),(253,737,291,730,5),(301,729,408,713,3)],
        [(650,554,713,576,9),(931,598,851,568,9),(832,560,742,519,8),(730,514,651,534,4)],
        [(648,614,682,629,5),(844,651,835,628,5),(825,630,801,595,9),(785,585,677,605,4)],
        [(658,684,795,695,10),(850,681,828,685,6),(808,680,771,650,6),(759,643,657,630,4)],
        [(649,753,723,751,6),(839,724,825,734,4),(813,733,770,730,6),(755,731,664,721,4)],
    ]
    photo = ventral_photo(out)
    y,x = np.indices((16,16))
    # Plates.segment has eight rings, twelve samples per ring and two caps.
    along = np.r_[np.repeat([0,.025,.12,.3,.6,.83,.95,1],12),0,1]
    across = np.r_[np.tile(np.sin(np.arange(12)*np.pi/6),8),0,0]
    for key,(ax,ay,bx,by,radius) in enumerate(np.reshape(strips,(-1,5)),26):
        vertices = np.flatnonzero(joints==key)
        ids = np.flatnonzero(joints[faces[:,0]]==key)
        if len(vertices)!=98 or len(ids)!=192 or not np.all(joints[faces[ids]]==key):
            raise ValueError('Unexpected walking leg topology')
        dx,dy = bx-ax,by-ay
        offset = across*radius/np.hypot(dx,dy)
        uv = np.stack([ax+along*dx-dy*offset,ay+along*dy+dx*offset],axis=1)
        for parity in (0,1):
            f = ids[ids%2==parity,None]
            mask = x+y<16-parity
            i,j = x[mask],y[mask]
            u,v = np.maximum(0,(np.array([i,j])-1)/11)
            u,v = np.array([u,v])/np.maximum(1,u+v)
            tx,ty = np.einsum('ij,fjk->kfi',np.stack([1-u-v,u,v],1),
                              uv[faces[f[:,0]]-vertices[0]]).round().astype(int)
            row = (f//256)*16+(15-j if parity else j)
            col = ((f//2)%128)*16+(15-i if parity else i)
            color = photo[ty,tx]
            # The folded dactyls are only a few pixels across. Exclude dark
            # inter-leg gaps, sampling the nearest clear point on this strip.
            clear = color.mean(2)>125
            if not clear.all():
                valid = np.unique(np.stack([tx[clear],ty[clear]],1),axis=0)
                if not len(valid):
                    raise ValueError('Missing ventral sample')
                for x0,y0 in np.unique(np.stack([tx[~clear],ty[~clear]],1),axis=0):
                    d2 = ((valid-[x0,y0])**2).sum(1)
                    x1,y1 = valid[d2.argmin()]
                    color[(tx==x0)&(ty==y0)] = photo[y1,x1]
            atlas[row,col] = color


def lining(out,points,faces,joints):
    # Nearest-point projection across the folded parts also prints dorsal
    # spots onto the hidden lining. Retain the fine grain and shade the inside
    # with estimated colours based on the light shell on the ventral lip of the same palm.
    path = out/'final.webp'
    atlas = np.array(Image.open(path))
    a,b,c = points[faces].transpose(1,0,2)
    normal = np.cross(b-a,c-a)
    palm = np.isin(joints[faces[:,0]],[60,64])
    inner = palm & (normal[:,2]<-.22*np.linalg.norm(normal,axis=1))
    y,x = np.indices((16,16))
    for f in np.flatnonzero(inner):
        mask = x+y<16-(f%2)
        u,v = x[mask],y[mask]
        i,j = (f//256)*16+(15-v if f%2 else v), ((f//2)%128)*16+(15-u if f%2 else u)
        rgb = atlas[i,j].astype(float)
        grain = np.clip(rgb.mean(1,keepdims=True)-rgb.mean(),-24,24)
        tone = np.clip((-a[f,1]-10)/85,0,1)
        atlas[i,j] = np.array([139,105,81])+tone*np.array([53,66,61])+grain*.62
    walking_legs(out,atlas,faces,joints)
    Image.fromarray(atlas).save(path,quality=95,method=5)


def assemble(out):
    shell = np.load(out/'repaired.npz')
    mesh = Plates(False)
    mesh.p.extend(shell['p'])
    mesh.skin.extend(shell['joints'])
    mesh.t.extend(shell['t'])
    # Thoracic floor and paired maxillipeds exposed when the shields unfold.
    scan = np.load(out/'source.npz')['p']
    mesh.ellipsoid([249,-45,226],[101,44,125],0,28,12)
    for i in range(6):
        mesh.ellipsoid([249,-82-5*np.sin(i*.62),143+28*i],[42+5*np.sin(i*.7),11,19],0,14,6)
    for side in (-1,1):
        mesh.ellipsoid([249+side*47,66,365],[20,22,19],0)
        mesh.ellipsoid([249+side*43,78,380],[9,10,8],0)
        # Broad third maxillipeds, paired basal plates and narrow palps.
        mesh.ellipsoid([249+side*21,-31,331],[24,41,16],0,16,8)
        mesh.segment(25,0,[249+side*24,-57,338],[249+side*14,5,351],16,13,flat=.56,bow=4)
        mesh.segment(25,0,[249+side*14,4,351],[249+side*27,29,362],13,8,flat=.74)
        mesh.segment(25,0,[249+side*27,28,363],[249+side*6,15,369],6,2.5,flat=.82)
    lines = []
    for side in (-1,1):
        for j in range(4):
            z = [255,212,174,137][j]
            extent = [179,190,164,139][j]
            leg = np.array([[51,-69,z],[extent,-61,z+17],[extent+7,-84,z+25],
                            [extent-34,-99,z+19],[extent-92,-96,z+5]],float)
            leg[:,0] = 249+side*leg[:,0]
            widths = [17,15,12,8,1.4]
            for k in range(4):
                mesh.segment(26+4*len(lines)+k,0,*leg[k:k+2],*widths[k:k+2],flat=.76,bow=6 if k==0 else -4)
            lines.append(leg)
    for side in (-1,1):
        key = 58 if side==-1 else 62
        def pt(r,y,z):
            return np.array([249+side*r,y,z],float)
        root,elbow,wrist = pt(55,-56,292),pt(177,-47,274),pt(194,-27,290)
        mesh.segment(key,0,root,elbow,25,28,flat=.79,bow=-8)
        mesh.segment(key+1,0,elbow,wrist,28,27,n=18,flat=.87)
        fixed = shield(mesh,scan,side,key+2)
        hinge = pt(39,5,365)
        u = np.arange(24)*2*np.pi/24
        # Hooked dactyl, with a stout basal peeling tooth on the right.
        axis = fixed-hinge
        up = np.array([-axis[1],axis[0],0])*side
        up /= np.linalg.norm(up)
        rows = []
        for t in np.linspace(-.10,1,23):
            width = np.interp(t,[-.1,0,.24,.72,.96,1],[4,17,17,10,4,.55])
            q = hinge+axis*t-up*(13*np.sin(t*np.pi))
            cusp = (11 if side<0 else 4)*np.exp(-((t-.36)/.085)**2)
            rows.append(q+up*(width*np.cos(u)+cusp*np.maximum(np.cos(u),0)**4)[:,None]
                        +[0,0,1]*(width*.93*np.sin(u))[:,None])
        mesh.loft(key+3,0,np.array(rows))
        lines.append(np.array([root,elbow,wrist,pt(106,-19,352),fixed,hinge,fixed]))
    points,faces,joints = np.array(mesh.p),np.array(mesh.t),np.array(mesh.skin)
    center = np.array([249,31,237])
    (out/'frame.json').write_text(json.dumps([center.tolist(),235]))
    pack(out,points,faces,joints,lines,center,np.ones(3),.29/235,compound=True)
    bake(out,'final')
    lining(out,points,faces,joints)


if __name__=='__main__':
    (assemble if 'export' in sys.argv else dorsal)(Path(sys.argv[1]))
