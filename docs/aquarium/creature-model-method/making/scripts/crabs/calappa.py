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
