"""Cuts in the measured projections of the three Objaverse specimens."""
from collections import defaultdict
import json
from pathlib import Path
import sys

import numpy as np
from fiddler_parts import adjacency, components, close_plates, normalize, pack
from landmarks import specimens
from specimen import distances

# S3 female. The asymmetric angle of each raised cheliped is present in the scan.
redhand = ([248,22,255,98,64,73],[
    [[145,-10,272,12],[98,42,310,13],[75,12,307,10],[46,-28,338,9],[70,-77,302,2]],
    [[142,-15,237,15],[54,0,277,14],[34,-37,262,12],[32,-90,239,11],[72,-125,210,2]],
    [[148,-12,203,15],[54,-12,181,15],[58,-52,157,13],[85,-95,104,10],[144,-106,88,2]],
    [[176,0,187,12],[106,-16,157,12],[119,-47,130,10],[152,-72,95,9],[210,-66,95,2]]
],[
    [[349,-11,272,12],[391,40,311,12],[411,9,324,11],[446,-38,343,10],[411,-76,306,2]],
    [[352,-16,235,16],[440,2,279,13],[460,-35,258,13],[459,-86,215,10],[409,-99,200,2]],
    [[342,-15,204,16],[438,-18,193,15],[443,-64,168,11],[424,-115,127,10],[368,-117,114,2]],
    [[316,-5,184,12],[381,-24,158,12],[368,-50,133,10],[344,-81,116,9],[290,-92,115,2]]
],[
    [[174,1,295,14],[150,17,303,15],[135,72,321,17],[124,89,352,15],[162,105,405,3],[149,113,342,10],[165,112,406,3]],
    [[330,0,295,14],[345,14,304,15],[367,65,318,17],[385,65,359,14],[384,64,410,3],[361,88,348,10],[382,68,412,3]]
],[])


def measures(name):
    shell,r,l,arms,_ = redhand if name=='redhand' else specimens[name]
    rows = [np.array(row,float) for row in r+l+arms]
    if name=='mitten':
        # Photograph under the hair, not the outer contour of the tuft.
        rows[8][:,0:3] = [[198,2,327],[151,30,360],[154,28,377],[150,-15,388],
                            [168,-56,379],[178,1,398],[174,-53,380]]
        rows[9][:,0:3] = [[295,3,325],[341,30,359],[325,23,376],[321,-13,383],
                            [302,-46,366],[300,3,390],[298,-43,366]]
    if name=='swimmer':
        # P5 propodus and dactyl are flat paddles. Their endpoints are not ground targets.
        rows[3][3,:3] = [72,83,93]
        rows[7][3,:3] = [401,85,89]
    return np.array(shell[:3]),np.array(shell[3:]),rows


def prepare(p,t):
    # Collapse only non-manifold scan seams, then seal actual open contours.
    p,inv = np.unique(p.round(3),axis=0,return_inverse=True)
    f = inv.reshape(-1)[t]
    for _ in range(12):
        f = f[(np.diff(np.sort(f,axis=1),axis=1)>0).all(1)]
        _,idx,c = np.unique(np.sort(f,axis=1),axis=0,return_index=True,return_counts=True)
        f = f[idx[c%2==1]]
        edges = np.stack([f,np.roll(f,-1,1)],2).reshape(-1,2)
        ed,first,count = np.unique(np.sort(edges,axis=1),axis=0,return_index=True,return_counts=True)
        if count.max()==2:
            break
        for a,b in ed[count>2]:
            assert np.linalg.norm(p[a]-p[b])<12
            f[f==b] = a
    # Drop only the conflicting winding fragments around the mouth of S3.
    _,indices,same = np.unique(edges,axis=0,return_inverse=True,return_counts=True)
    if same.max()>1:
        f = f[(same[indices].reshape(-1,3)==1).all(1)]
        edges = np.stack([f,np.roll(f,-1,1)],2).reshape(-1,2)
        ed,first,count = np.unique(np.sort(edges,axis=1),axis=0,return_index=True,return_counts=True)
    boundary = defaultdict(list)
    for a,b in edges[first[count==1]]:
        boundary[a].append(b)
    points = list(p)
    caps = []
    while boundary:
        path = [next(iter(boundary))]
        while path:
            v = path[-1]
            w = boundary[v].pop()
            if not boundary[v]:
                del boundary[v]
            if w not in path:
                path.append(w)
                continue
            start = path.index(w)
            loop = path[start:]
            pole = len(points)
            points.append(p[loop].mean(0))
            caps.extend([[a,b,pole] for b,a in zip(loop,loop[1:]+loop[:1])])
            path = path[:start+1] if start else []
    if caps:
        f = np.vstack([f,caps])
    adj = adjacency(f)
    body = max(components(adj,np.zeros(len(f))),key=lambda x:len(x[0]))[0]
    return np.array(points),f[body]


def separate(name,p,t,center,radius,lines):
    adj = adjacency(t)
    m = p[t].mean(1)
    x,y,z = m.T
    shell = (np.linalg.norm((m-center)/radius,axis=1)-1)*radius.min()
    if name=='swimmer':
        shell[(abs(x-251)>138)&(y<63)] += 48
    costs = [shell]
    for i,row in enumerate(lines):
        line = row[:,:3]
        vec = normalize(np.diff(line,axis=0))
        d = distances(m,row)
        if i>=8:
            d = np.array([d[0],d[1],np.minimum(d[2],d[3]),d[5]])
        for j in range(1,4 if i<8 else 3):
            side = (m-line[j])@normalize(vec[j-1]+vec[j])
            d[j-1] += np.clip(side,0,18)*2
            d[j] += np.clip(-side,0,18)*2
        root = (m-line[0])@vec[0]
        d[0,root<0] += 80
        if i>=8:
            if name=='redhand':
                # The teeth diverge in depth as well as in the dorsal view.
                # Follow the slanted inner notch to the fused end on each side.
                if i==8:
                    jaw = (z>338)&(y+.60*x>np.interp(z,[340,360,380,397,407],[189,192,199,204,203]))
                else:
                    jaw = (z>344)&(y-.52*x>np.interp(z,[345,365,385,405,417],[-107,-114,-123,-132,-141]))
            elif name=='mitten':
                jaw = ((y<2)&(x>173+.09*y)) if i==8 else ((y<5)&(x<305+.12*y))
            else:
                jaw = ((z>378)&(y>69+.19*(z-380))) if i==8 else ((x<373)&(y>-.16*(372-x)))
            d[3,~jaw] = 1e3
            d[2,jaw] = 1e3
        costs.extend(d-6)
    cost = np.array(costs)
    if name=='swimmer':
        # Preserve the two lateral spines over the merus. The scan joins the
        # dorsal edge of the claw and the shell in several places.
        cost[0,(z>275)&(y<55)&(abs(x-251)>95)] += 52
        cost[0,(y>62)&(abs(x-251)<209)&(z>260)&(z<355)] -= 67
        for i in [8,9]:
            cost[1+i*4:5+i*4,(y>65)&(abs(x-251)<204)&(z>270)&(z<352)] += 45
    lab = cost.argmin(0)
    for _ in range(3):
        votes = (lab[adj][None,:,:]==np.arange(len(cost))[:,None,None]).sum(2)
        lab = (cost-5*votes).argmin(0)
    lab += 25
    for _ in range(10):
        found = set()
        changes = 0
        for faces,around in sorted(components(adj,lab),key=lambda item:-len(item[0])):
            part = lab[faces[0]]
            if part in found:
                lab[faces] = np.bincount(lab[around]).argmax()
                changes += 1
            found.add(part)
        if not changes:
            break
    assert len(found)==41, set(range(25,66))-found
    return lab,adj


def cut(name,out):
    center,radius,lines = measures(name)
    data = np.load(out/'light.npz')
    p,t = prepare(data['p'].astype(float),data['t'])
    lab,adj = separate(name,p,t,center,radius,lines)
    close_plates(out,p,t,lab,adj,lines,measured=True)
    (out/'frame.json').write_text(json.dumps([center.tolist(),int(radius[0])]))

def contacts(row,palm,finger):
    # Pair actual vertices on opposing tips at approximately equal radius.
    fixed,hinge,moving = row[4:7,:3]
    def candidates(pts,goal):
        return pts[np.argsort(np.linalg.norm(pts-goal,axis=1))[:45]]
    a = candidates(palm,fixed)
    b = candidates(finger,moving)
    delta = a[:,None]-b
    gap = np.linalg.norm(delta,axis=2)
    n = normalize(delta)
    offset = (n*((a[:,None]+b)*.5-hinge)).sum(2)
    score = (np.linalg.norm(a-fixed,axis=1)[:,None]+np.linalg.norm(b-moving,axis=1)
             + .35*gap + 4*abs(offset))
    score[(gap<1)|(abs(offset)>6)] = np.inf
    i,j = np.unravel_index(score.argmin(),score.shape)
    assert np.isfinite(score[i,j]), (fixed,moving)
    row[4,:3],row[6,:3] = a[i],b[j]
    hinge += offset[i,j]*n[i,j]


def export(name,out):
    center,radius,lines = measures(name)
    data = np.load(out/'repaired.npz')
    points,faces,joints = data['p'],data['t'],data['joints']
    pivots = iter(np.load(out/'parts.npz')['lines'])
    for i,row in enumerate(lines):
        row[:] = [next(pivots) for _ in row]
        if i<8:
            tip = points[joints==29+i*4]
            row[4,:3] = tip[np.argmax(tip@normalize(row[4,:3]-row[3,:3]))]
        else:
            contacts(row,points[joints==28+i*4],points[joints==29+i*4])
    pack(out,points,faces,joints,lines,center,np.ones(3),.29/radius[0])


if __name__=='__main__':
    folder = Path(sys.argv[1])
    (export if 'export' in sys.argv else cut)(folder.name,folder)
