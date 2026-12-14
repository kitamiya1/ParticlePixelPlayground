"""Cuts in the measured projections of the Objaverse specimens."""
from collections import defaultdict
import json
from pathlib import Path
import sys

import numpy as np
from fiddler_parts import adjacency, components, close_plates, normalize, pack
from landmarks import specimens
from fit_chela import fit_left, relieve_edges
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


# Mictyris, measured on the oblique sand-bed scan. Positions are XYZ
# (Y up), final column is the local radius for the cut, not bone length.
specimens['soldier'] = ([253,16,197,58,63,64],[
    [[199,-18,222,10],[171,41,263,9],[160,25,282,7],[156,-10,311,6],[172,-51,321,2]],
    [[200,-19,203,10],[148,32,234,8],[128,12,259,7],[104,-26,278,6],[118,-49,262,2]],
    [[202,-16,183,8],[149,18,191,8],[121,2,219,7],[87,-33,225,5],[98,-51,214,2]],
    [[209,-15,164,9],[165,6,153,7],[136,-2,181,7],[104,-41,171,5],[114,-51,158,2]]
],[
    [[303,-23,211,10],[354,35,242,9],[372,17,269,7],[389,-23,287,6],[381,-55,273,2]],
    [[305,-20,195,10],[356,30,233,8],[376,11,237,7],[395,-27,258,6],[386,-55,245,2]],
    [[304,-21,178,9],[351,25,167,8],[383,16,195,7],[425,-36,195,6],[411,-56,190,2]],
    [[295,-19,161,9],[343,22,149,8],[374,17,153,7],[405,-23,134,6],[389,-56,116,2]]
],[
    [[208,-12,229,11],[184,48,277,11],[205,25,310,14],[205,0,322,15],[207,-52,312,2],[217,-8,332,7],[230,-52,331,2]],
    [[298,-22,230,11],[329,36,293,11],[334,19,333,13],[337,-4,348,14],[335,-55,365,2],[329,-11,358,8],[322,-55,373,2]]
],[])


def measures(name):
    shell,r,l,arms,_ = redhand if name=='redhand' else specimens[name]
    rows = [np.array(row,float) for row in r+l+arms]
    if name=='shore':
        # Two superposed left legs at z=244 are separated in height.
        # At x=420 the lower one spans y=-5..15, the higher y=31..45.
        rows[5] = rows[6].copy()
        rows[5][0,:3] = [320,6,229]
        rows[6][:,:3] = [[316,14,207],[366,39,243],[389,41,246],[423,38,245],[451,30,228]]
        rows[7][:,:3] = [[313,8,176],[373,14,232],[413,9,244],[451,-4,236],[489,-31,213]]
    if name=='sponge':
        # P4/P5 lie above the long legs. The anterior left hook in the
        # dorsal projection is over z=250, well in front of the posterior one.
        rows[2][:,:3] = [[180,82,227],[150,93,243],[128,83,256],[105,94,261],[90,92,248]]
        rows[3][:,:3] = [[170,29,176],[145,56,132],[118,62,143],[110,61,174],[122,60,200]]
        rows[6][:,:3] = [[317,75,211],[345,87,221],[375,84,232],[391,84,207],[385,78,186]]
        rows[7][:,:3] = [[307,13,177],[350,43,151],[365,66,123],[344,71,124],[320,64,139]]
    if name=='box':
        rows[0][:,:3] = [[193,-54,230],[76,-56,222],[94,-73,247],[113,-84,259],[134,-81,268]]
        rows[1][:,:3] = [[193,-52,205],[81,-46,190],[87,-70,213],[123,-91,248],[185,-93,265]]
        rows[2][:,:3] = [[193,-48,178],[125,-40,170],[101,-57,174],[136,-92,184],[189,-76,193]]
        rows[3][:,:3] = [[193,-45,150],[139,-36,142],[108,-51,150],[131,-78,157],[188,-70,157]]
        rows[4][:,:3] = [[309,-55,248],[426,-83,228],[406,-105,240],[367,-118,258],[317,-92,251]]
        rows[5][:,:3] = [[309,-55,214],[404,-47,205],[398,-69,219],[365,-84,225],[318,-86,234]]
        rows[6][:,:3] = [[309,-46,183],[382,-41,178],[397,-49,182],[365,-81,196],[318,-74,202]]
        for i in (8,9):
            rows[i][3:,:3] = [[154,-45,346],[222,-61,354],[196,8,374],[224,-53,356]]
            if i==9:
                rows[i][3:,0] = 500-rows[i][3:,0]
    if name=='redhand':
        # The red meri run vertically outside the branchial walls, next
        # to the eyes. Keep the median maxillipeds on the thorax.
        rows[8][:3,:3] = [[185,-5,301],[155,8,315],[137,66,326]]
        rows[9][:3,:3] = [[316,-6,300],[342,8,311],[367,59,321]]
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
            elif name=='soldier':
                jaw = ((y<-6)&(x>208-.20*y+.1*(z-325))) if i==8 else ((y<-10)&(x<338+.16*y))
            elif name=='box':
                jaw = (abs(x-250)<65)&(z>343)&(y<22)&(y>-.95*(z-350)-45)
            elif name=='sponge':
                jaw = (z>421)&(y>(48 if i==8 else 36)+.17*(z-430))
            elif name=='shore':
                jaw = (z>326)&(y>18-.96*(z-326))
            elif name=='mitten':
                jaw = ((y<2)&(x>173+.09*y)) if i==8 else ((y<5)&(x<305+.12*y))
            else:
                jaw = ((z>378)&(y>69+.19*(z-380))) if i==8 else ((x<373)&(y>-.16*(372-x)))
            d[3,~jaw] = 1e3
            d[2,jaw] = 1e3
        costs.extend(d-6)
    cost = np.array(costs)
    if name=='soldier':
        cost[0,(abs(x-253)>61)|(z>266)] += 70
        cost[1:,(abs(x-253)<42)&(z<251)] += 85
        # Follow the gap behind each raised merus in the front projection.
        cost[5:13,(x<190)&(z>226+.46*y)&(x>164)] += 85
        cost[9:13,(x<190)&(z>202+.36*y)&(x>139)] += 55
        cost[33:37,x>250] += 150
        cost[37:,x<250] += 150
    if name=='swimmer':
        # Preserve the two lateral spines over the merus. The scan joins the
        # dorsal edge of the claw and the shell in several places.
        cost[0,(z>275)&(y<55)&(abs(x-251)>95)] += 52
        cost[0,(y>62)&(abs(x-251)<209)&(z>260)&(z<355)] -= 67
        for i in [8,9]:
            cost[1+i*4:5+i*4,(y>65)&(abs(x-251)<204)&(z>270)&(z<352)] += 45
    if name=='box':
        # The folded legs lie under a flared carapace. Protect the mouth
        # between the two chelae, including the recessed central strip.
        r = abs(x-250)
        mouth = (r<np.clip(21+.15*y,11,30))&(z>300)
        shield = (z>284+.13*y)&(y<70)&(z>338-.35*r+.39*y)&~mouth
        cost[0,shield] += 150
        cost[1:33,shield|(y>-20)] += 220
        cost[33:,mouth|(y>79)|(z<241)] += 220
        cost[0,mouth] -= 190
        cost[0,(r>52)&(r<181)&(y<-25)&(z<280)&(z>115)] += 55
        # In the folded specimen the returning propodi lie below their
        # own meri. Separate those layers before assigning the joint cuts.
        # Trace the visible underside at the two rear knees and the
        # boundary between the forward toes and the underside of the claw.
        knee = (r>97)&(r<160)&(z>134)&(z<191)&(y<0)&(y>-65)
        cost[0,knee] += 125
        cost[1:33,knee] -= 240
        cost[9:13,knee&(z<160)] += 140
        cost[13:17,knee&(z>161)] += 140
        cost[3:5,(x>116)&(z>232)&(y<-91)] += 90
        cost[7:9,(x>115)&(x<195)&(z>243)&(z<278)&(y<-90)] -= 95
        cost[11:13,(x>115)&(x<192)&(z>170)&(z<199)&(y<-72)] -= 115
        cost[12,z>200] += 180
        cost[1:33,(r<50)|(z<127)] += 130
        cost[1:33,(r>171)&(z<195)] += 90
        cost[33:37,x>250] += 180
        cost[37:,x<250] += 180
        for i in (33,37):
            cost[i:i+2,shield&(r<179)] += 140
            cost[i+2:i+4,~shield&(z<287)] += 140
    if name=='sponge':
        r = abs(x-251)
        cost[0,(r>95)&(z<258)] += 65
        cost[0, (y>45)&(z<277)&(r>79)] += 86
        cost[0, (y<74)&(z>193)&(r<90)] -= 95
        # Follow the carapace edge behind the cheliped, including the
        # irregular triangular cheek at z=340..385 on both sides.
        edge = np.interp(z,[252,280,305,335,388],[100,105,131,150,155])
        cheek = (z>255)&(r<edge)
        cost[0,cheek] -= 160
        cost[1:,cheek] += 160
        cost[0,(r>=edge)&(z>302)] += 110
        cost[1:33,(r>=edge)&(z>302)] += 130
        cost[1:, (r<66)&(z>208)] += 90
        cost[33:,(y>48)&(z<280)] += 150
        cost[1:9,(y>50)&(z<272)] += 72
        cost[17:25,(y>50)&(z<272)] += 72
        for i in (9,25):
            cost[i:i+4,y<72] += 140
            cost[i+4:i+8,y>=72] += 140
            cost[i:i+8,(y<0)|(z>268)] += 90
    if name=='shore':
        r = abs(x-231)
        cost[25:29,(x>362)&(y<26)] += 100
        cost[29:33,(x>362)&(y>=26)] += 100
        cost[0,(r>86)&(z>157)&(z<275)&(y<40)] += 44
        cost[0,(r>64)&(z>272)&(y<39)] += 49
        cost[1:, (r<65)&(z<311)] += 100
    if name=='redhand':
        outer = abs(x-250)
        # Front and rear seams of the rising meri. At y=43 the rear
        # surface reaches z=263. The previous z=284 slice bisected both arms.
        edge = np.interp(y,[-14,10,43,72,98],[61,68,79,81,92])
        rear = np.interp(y,[-14,10,43,72,98],[288,273,261,266,274])
        arm = (z>rear)&(y>-12)&(outer>edge)&(outer<np.interp(y,[-12,12,50,90],[94,104,124,146]))
        cost[:33,arm] += 245
        cost[33:,~arm&(z<318)&(y<65)] += 145
        cost[0,(outer<edge)&(z>278)] -= 100
    lab = cost.argmin(0)
    for _ in range(3):
        votes = (lab[adj][None,:,:]==np.arange(len(cost))[:,None,None]).sum(2)
        lab = (cost-5*votes).argmin(0)
    lab += 25
    if name=='soldier':
        # In the projection the cheliped overlaps P2. Restore ownership
        # by tracing each distal segment to its actual connected base.
        prior = lab.copy()
        lab[prior==26] = 58
        lab[prior==30] = 26
        lab[prior==34] = 30
        lab[(prior==38)&(z>166+.32*y)] = 34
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
    if name=='sponge':
        # P5 hooks back toward the rear. Follow the connected surfaces from
        # the base (38 -> 41 -> 40 -> 39), not the order in the projection.
        lab = np.where(lab==39,41,np.where(lab==41,39,lab))
        lines[3][:,:3] = [[170,29,176],[144,57,186],[116,59,173],[129,59,152],[138,60,124]]
    if name=='redhand':
        # The posterior sliver is continuous with P4 only (no P5 edge).
        lab[(lab==25)&(x<152)&(z<191)&(y<9)] = 34
    expected = set(range(25,66))
    assert found==expected, (name,expected-found)
    return lab,adj


def cut(name,out):
    center,radius,lines = measures(name)
    data = np.load(out/'light.npz')
    p,t = prepare(data['p'].astype(float),data['t'])
    lab,adj = separate(name,p,t,center,radius,lines)
    np.savez(out/'split.npz',p=p,t=t,labels=lab)
    close_plates(out,p,t,lab,adj,lines,measured=True,species=name)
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
        elif i==9 and name=='swimmer':
            fit_left(name,points,joints,row,center,np.ones(3),.29/radius[0])
        else:
            contacts(row,points[joints==28+i*4],points[joints==29+i*4])
            if name=='soldier':
                # The distal 14% of the facing edges overlap when closed.
                # Keep the outer shell and hinge intact, taper at 23%.
                span = np.linalg.norm(row[4,:3]-row[2,:3])
                relieve_edges(points,joints,28+i*4,row[2,:3],*row[4:7,:3],.23*span,.08*span,.985)
    if name in ('shore','sponge'):
        from reference_plates import Plates
        plates = Plates(False)
        if name=='shore':
            # Ventral grooves (x=(px-40)/2, z=(1040-py)/2), depth from
            # lateral slices. P1 sits medial and anterior to the first walker.
            roots = [[159,-12,226],[155,-13,198],[158,-9,174],[171,2,154],
                     [303,-15,226],[309,-16,197],[305,-12,173],[292,1,154],
                     [178,-9,252],[284,-11,253]]
            bases = 26+np.arange(10)*4
            # Retract fused ventral stumps to the chest wall below the skirt.
            x,y,z = points.T
            wall = np.interp(z,[143,165,195,225,250,269,295],[52,67,72,70,54,56,80])
            excess = np.maximum(0,abs(x-231)-wall)
            weight = (joints==25)*np.clip((26-y)/26,0,1)*np.clip((294-z)/21,0,1)
            x -= np.sign(x-231)*excess*weight*.91
        else:
            # Each carrying leg folds back. The fused scan contains strips
            # of the adjacent leg and dorsal shield, even after voxel repair.
            # Interpolate between the measured bends, preserving asymmetry.
            for i in (2,3,6,7):
                row = lines[i]
                if i==7:
                    row[-1,:3] = [320,64,139]
                for j in range(4):
                    plates.segment(26+i*4+j,1,*row[j:j+2,:3],[13,12,10,7][j],
                                   [12,10,7,1.6][j],flat=.81,bow=1 if j<3 else -4)
            for i in (0,4,8,9):
                a,b = lines[i][:2,:3]
                plates.segment(26+i*4,1,a,b,22,29 if i>=8 else 21,n=18,flat=.84,bow=4)
            bases = np.unique(plates.skin)
        keep = ~np.isin(joints,bases)
        faces = (keep.cumsum()-1)[faces[keep[faces[:,0]]]]
        points,joints = points[keep],joints[keep]
        for i,key in enumerate(bases if name=='shore' else []):
            row = lines[i]
            row[0,:3] = roots[i]
            a,b = row[:2,:3]
            # One continuous coxa, neck and merus, all owned by this limb.
            axis = normalize(b-a)
            lateral = normalize(np.cross(axis,[0,1,0]))
            up = np.cross(lateral,axis)
            u = np.arange(16)*np.pi/8
            width = [11,12,10,9,11,12,10,9,15,15][i]
            rings = []
            for t,r in [(-.09,.42),(-.04,.84),(.06,1),(.15,.94),(.19,.75),
                        (.23,.86),(.44,1.12),(.73,1.08),(.94,.97),(1,.86),(1.06,.41)]:
                thickness = r*(width*(1-t)+row[1,3]*t)
                rings.append(a+t*(b-a)+up*(2*np.sin(np.pi*t))+
                             thickness*(np.cos(u[:,None])*up+.81*np.sin(u[:,None])*lateral))
            plates.loft(key,1,np.array(rings))
        faces = np.vstack([faces,np.array(plates.t)+len(points)])
        points = np.vstack([points,plates.p])
        joints = np.r_[joints,plates.skin]
        # The comparison room slices the index buffer by rigid group.
        faces = faces[np.argsort(joints[faces[:,0]],kind='stable')]
    pack(out,points,faces,joints,lines,center,np.ones(3),.29/radius[0],compound=name in ('shore','sponge'))


if __name__=='__main__':
    folder = Path(sys.argv[1])
    (export if 'export' in sys.argv else cut)(folder.name,folder)
