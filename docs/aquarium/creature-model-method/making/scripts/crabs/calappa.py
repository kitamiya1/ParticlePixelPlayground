"""Calappa lophos: retain the dorsal scan, build the folded parts separately."""
import json
import sys
from pathlib import Path

import numpy as np
from fiddler_parts import adjacency, components, rings, pack
from fiddler_source import bake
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


def assemble(out):
    shell = np.load(out/'repaired.npz')
    mesh = Plates(False)
    mesh.p.extend(shell['p'])
    mesh.skin.extend(shell['joints'])
    mesh.t.extend(shell['t'])
    # Thoracic floor and paired maxillipeds exposed when the shields unfold.
    mesh.ellipsoid([249,-32,232],[110,48,122],0,32,14)
    for side in (-1,1):
        mesh.ellipsoid([249+side*47,66,365],[20,22,19],0)
        mesh.ellipsoid([249+side*43,78,380],[9,10,8],0)
        mesh.ellipsoid([249+side*17,-1,349],[21,55,18],0,16,9)
        for j in range(3):
            x = 249+side*(6+11*j)
            mesh.segment(25,0,[x,-36,357],[x+side*(4+j),21+6*j,376-j*5],7-j,4-j,flat=.68,bow=3)
    lines = []
    for side in (-1,1):
        for j in range(4):
            z = 269-38*j
            extent = [183,190,175,148][j]
            # In the resting specimen the distal segments turn back under the skirt.
            leg = np.array([[78,-45,z],[extent,-36,z+11],[extent-12,-66,z+16],
                            [extent-43,-88,z+12],[extent-84,-86,z+4]],float)
            leg[:,0] = 249+side*leg[:,0]
            widths = [13,12,10,8,1.4]
            for k in range(4):
                mesh.segment(26+4*len(lines)+k,0,*leg[k:k+2],*widths[k:k+2],flat=.67,bow=2 if k<2 else -3)
            lines.append(leg)
    for side in (-1,1):
        key = 58 if side==-1 else 62
        def pt(r,y,z):
            return np.array([249+side*r,y,z],float)
        root,elbow,wrist = pt(67,-44,286),pt(186,-46,270),pt(194,-18,314)
        mesh.segment(key,0,root,elbow,25,28,flat=.79,bow=-8)
        mesh.segment(key+1,0,elbow,wrist,32,36,n=18,flat=.87)
        # Transverse sections from the carpus to the fixed tooth. Angle
        # the wide face around the domed shell. Separate the serrated crest.
        u = np.arange(32)*2*np.pi/32
        rows = []
        for r in np.linspace(206,7,54):
            lo = np.interp(r,[7,23,52,105,174,206],[-60,-75,-87,-90,-79,-45])
            hi = np.interp(r,[7,23,40,55,82,145,192,206],[-56,-54,-39,49,78,67,36,-31])
            if 53<r<180:
                hi += 13*max(0,np.cos((r-60)*.37))**3
            width = np.interp(r,[7,23,53,138,193,206],[2,12,24,33,24,6])
            mid = 397-.00195*r*r
            rows.append(np.stack([np.full(len(u),249+side*r),(hi+lo)/2+(hi-lo)/2*np.cos(u),
                                  mid+width*np.sin(u)-min(6,width*.4)*np.cos(u)],1))
        mesh.loft(key+2,0,np.array(rows))
        fixed = rows[-1][16]
        hinge = pt(54,14,396)
        # Hooked dactyl, with a stout basal peeling tooth on the right.
        axis = fixed-hinge
        up = np.array([-axis[1],axis[0],0])*side
        up /= np.linalg.norm(up)
        rows = []
        for t in np.linspace(-.10,1,23):
            width = np.interp(t,[-.1,0,.24,.72,.96,1],[4,17,17,10,4,.55])
            q = hinge+axis*t-up*(21*np.sin(t*np.pi))
            cusp = (11 if side<0 else 4)*np.exp(-((t-.36)/.085)**2)
            rows.append(q+up*(width*np.cos(u)+cusp*np.maximum(np.cos(u),0)**4)[:,None]
                        +[0,0,1]*(width*.93*np.sin(u))[:,None])
        mesh.loft(key+3,0,np.array(rows))
        lines.append(np.array([root,elbow,wrist,pt(106,-19,375),fixed,hinge,fixed]))
    points,faces,joints = np.array(mesh.p),np.array(mesh.t),np.array(mesh.skin)
    center = np.array([249,31,237])
    (out/'frame.json').write_text(json.dumps([center.tolist(),235]))
    pack(out,points,faces,joints,lines,center,np.ones(3),.29/235,compound=True)
    bake(out,'final')


if __name__=='__main__':
    (assemble if 'export' in sys.argv else dorsal)(Path(sys.argv[1]))
