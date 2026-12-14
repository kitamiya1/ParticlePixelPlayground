"""Measured cuts on the decimated male Tubuca. Coordinates in specimen.py projection space."""
from collections import defaultdict
from pathlib import Path
import json
import struct
import sys

import numpy as np
from landmarks import specimens
from fit_chela import fit_left, erect_eyes
from specimen import distances

center = np.array([247,47,228])
unit = .29/103
axis = np.array([-1,1,1])
_, small, large, _, _ = specimens['fiddler']
# Right and left refer to the mirrored animal in game space.
lines = [np.array(row, float) for row in large+small+[
    [[314,6,278,22],[390,54,324,36],[420,42,370,37],[310,7,431,31],
     [80,59,482,4],[324,76,418,19],[76,62,476,4]],
    [[146,61,255,10],[134,65,259,9],[111,71,287,9],[88,56,309,8],
     [64,42,340,3],[102,68,304,7],[78,53,349,3]],
    [[265,96,285,5],[258,165,285,6]], [[224,96,285,5],[207,159,285,6]]
]]
# Keep coxa and basis on the sternum. Cut the merus at the constriction.
for row, base in zip(lines, [
    [342,-5,229],[349,-5,194],[343,22,170],[315,48,162],
    [157,-3,231],[152,1,195],[158,21,177],[183,45,160]
]):
    row[0,:3] = base


def adjacency(t):
    edges = np.stack([t, np.roll(t,-1,1)],2).reshape(-1,2)
    _,inv,n = np.unique(np.sort(edges,axis=1),axis=0,return_inverse=True,return_counts=True)
    assert (n==2).all(), np.unique(n,return_counts=True)
    order = inv.ravel().argsort()
    opposite = np.empty_like(order)
    opposite[order] = order[np.arange(len(order))^1]
    assert (edges == edges[opposite,::-1]).all()
    return (opposite//3).reshape(-1,3)


def components(adj, labels):
    seen = set()
    for i in range(len(adj)):
        if i in seen:
            continue
        faces, around = [i], []
        seen.add(i)
        for f in faces:
            for g in adj[f]:
                if labels[f]!=labels[g]:
                    around.append(g)
                elif g not in seen:
                    seen.add(g)
                    faces.append(g)
        yield faces, around


def clean(p,t):
    # Weld at runtime precision; collapse the minute four-way scan seam as well.
    xyz = np.rint((p-center)*axis*unit*16000).astype(int)
    for _ in range(6):
        q,v = np.unique(xyz,axis=0,return_inverse=True)
        f = v.reshape(-1)[t]
        keep = np.flatnonzero((np.diff(np.sort(f,axis=1),axis=1)>0).all(1))
        _,idx,c = np.unique(np.sort(f[keep],axis=1),axis=0,return_index=True,return_counts=True)
        keep = keep[idx[c%2==1]]
        f = f[keep]
        edges = np.sort(np.vstack([f[:,[j,j-1]] for j in range(3)]),axis=1)
        ed,count = np.unique(edges,axis=0,return_counts=True)
        if count.max()==2:
            break
        for a,b in ed[count>2]:
            assert np.linalg.norm(q[a]-q[b]) < 250
            xyz[v.reshape(-1)==b] = q[a]
    adj = adjacency(f)
    main = max(components(adj,np.zeros(len(f))),key=lambda item:len(item[0]))[0]
    return q*axis/(unit*16000)+center, f[main]


def separate(p,t):
    adj = adjacency(t)
    m = p[t].mean(1)
    x,y,z = m.T
    scores = [np.zeros(len(m))]
    labels = [25]
    for i,row in enumerate(lines):
        line = row[:,:3]
        d = distances(m,row)
        if i>=10:
            d[0,y<96] = 1000
        else:
            # Bisect the two measured segment axes at each articulation.
            vec = np.diff(line,axis=0)
            vec /= np.linalg.norm(vec,axis=1)[:,None]
            all_segments = d
            d = d[:4].copy()
            if i>=8:
                d[2] = np.minimum(d[2],all_segments[3])
                d[3] = all_segments[5]
            for j in range(1,4 if i<8 else 3):
                normal = vec[j-1]+vec[j]
                side = (m-line[j])@(normal/np.linalg.norm(normal))
                d[j-1] += np.clip(side,0,25)*2
                d[j] += np.clip(-side,0,25)*2
            if i==8:
                # The seam at the massive dactyl turns caudally toward the hinge.
                jaw = (x<325+.52*(y-78)) & (y>np.clip(61-.12*(x-120),49,61)) & (z>390)
                d[3,~jaw] = 1000
                d[2,jaw] = 1000
            if i==9:
                jaw = (z>305) & (x+.45*y>116-.61*(z-310)) & (x<120)
                d[3,~jaw] = 1000
                d[2,jaw] = 1000
            root = (m-line[0])@vec[0]
            d[0,root<0] += 100
            if i==9:
                d[:,(x>146)|(y<48)|(y>79)] = 1000
            if i<8:
                d[:,root<0] = 1000
        for j,a in enumerate(d):
            scores.append(a-row[:,3].max()*.6-7)
            labels.append(26+i*4+j)
    # Thorax is never assigned to the proximal segment by proximity alone.
    cost = np.array(scores)
    cost[0] = (np.linalg.norm((m-center)/[102,66,69],axis=1)-1)*55
    cost[0,(y>96)&(z>274)] = 50
    lab = cost.argmin(0)
    for _ in range(3):
        votes = (lab[adj][None,:,:]==np.arange(len(labels))[:,None,None]).sum(2)
        lab = (cost-6*votes).argmin(0)
    lab = np.array(labels)[lab]
    for _ in range(6):
        found = set()
        for faces,around in sorted(components(adj,lab),key=lambda item:-len(item[0])):
            part = lab[faces[0]]
            if part in found:
                lab[faces] = np.bincount(lab[around]).argmax()
            found.add(part)
    assert found == set(labels)
    return lab,adj


def rings(t,adj,lab,key):
    boundary = defaultdict(list)
    for f,j in zip(*np.where((lab==key)[:,None] & (lab[adj]!=key))):
        boundary[t[f,j]].append((t[f,(j+1)%3],f,lab[adj[f,j]]))
    while boundary:
        loop = []
        v = next(iter(boundary))
        while True:
            w,f,k = boundary[v].pop()
            if not boundary[v]:
                del boundary[v]
            loop.append((v,f,k))
            v = w
            if v == loop[0][0]:
                break
        # A figure-eight boundary requires two independent caps.
        path = []
        for edge in loop:
            path.append(edge)
            if edge[0] in [e[0] for e in path[:-1]]:
                split = next(i for i,e in enumerate(path) if e[0]==edge[0])
                yield np.array(path[split:-1]).T
                path = path[:split]+[edge]
        yield np.array(path).T

def normalize(v):
    return v / np.maximum(1.e-12,np.linalg.norm(v,axis=-1,keepdims=True))


def build(out):
    data = np.load(out/'light.npz')
    p,t = clean(data['p'].astype(float), data['t'])
    lab,adj = separate(p,t)
    np.savez(out/'split.npz',p=p,t=t,labels=lab)
    close_plates(out,p,t,lab,adj,lines)


def close_plates(out,p,t,lab,adj,lines, *, measured=False, species=None):
    assert len(list(components(adj,lab))) == 41+len(lines[10:])
    points, faces, joints = [], [], []
    for key in np.unique(lab):
        # One closed piece per rigid bone, never duplicate an intact leg.
        ids,f = np.unique(t[lab==key],return_inverse=True)
        base = len(points)
        local = dict(zip(ids,range(base,base+len(ids))))
        points.extend(p[ids])
        faces.extend(f.reshape(-1,3)+base)
        cuts = sorted(rings(t,adj,lab,key),key=lambda item:-len(item[0]))
        if key!=25:
            i,j = divmod(key-26,4)
            row = lines[i]
            start = 5 if i in (8,9) and j==3 else j
            parent = 25 if j==0 else key-1
            seam = next((v for v,_,k in cuts if parent in k),None)
            assert seam is not None, (key,parent, np.unique(np.concatenate([k for _,_,k in cuts])))
            if measured:
                # A single loop can follow the thorax and the elbow. Only
                # vertices of edges shared with this parent define the pivot.
                goal = row[start,:3]
                borders = [v[k==parent] for v,_,k in cuts if parent in k]
                seam = min(borders,key=lambda v: np.linalg.norm(p[v].mean(0)-goal))
                if np.ptp(p[seam],axis=0).max()>55:
                    near = np.linalg.norm(p[seam]-goal,axis=1)<max(20,row[start,3]*1.35)
                    if near.sum()>=4:
                        seam = seam[near]
            row[start,:3] = p[seam].mean(0)
            if i<8 and j==3:
                along = normalize(row[4,:3]-row[3,:3])
                row[4,:3] = p[ids[np.argmax(p[ids]@along)]]
        for v,_,_ in cuts:
            # The winding of the open boundary points into the remaining shell.
            rim = p[v]
            mid = rim.mean(0)
            radial = rim-mid
            normal = normalize(np.cross(np.roll(radial,-1,0),radial).sum(0))
            depth = np.median(np.linalg.norm(radial,axis=1))*.86
            # The fused teeth at the tip need a flush seal, not another joint.
            dome = len(v)>=7 and not (key in (60,61) and mid[0]<200)
            if measured:
                # Keep the distal teeth flat while closing their fused edges.
                dome = len(v)>=7
                if 58<=key<=65:
                    arm = lines[(key-26)//4]
                    if np.linalg.norm(mid-arm[6,:3]) < .45*np.linalg.norm(arm[6,:3]-arm[5,:3]):
                        dome = False
            if species in ('box','shore','sponge','soldier') or (species=='redhand' and key in (25,58,59,62,63)):
                # Do not extrude a long, fused boundary into a spike.
                depth = min(depth, 6 if key==25 else row[start,3]*.65)
                if np.ptp(rim,axis=0).max()>65:
                    dome = False
            if len(v)==3:
                faces.append([local[a] for a in v[::-1]])
                continue
            pole = len(points)
            points.append(mid+normal*depth*(1 if dome else .08))
            if dome:
                smooth = .5*radial+.25*(np.roll(radial,1,0)+np.roll(radial,-1,0))
                points.extend(mid+.76*smooth+normal*(.65*depth-.5*(smooth@normal)[:,None]))
            for a,u in enumerate(v):
                b = (a+1)%len(v)
                h,k = local[u],local[v[b]]
                if dome:
                    r,s = pole+1+a,pole+1+b
                    faces.extend([[k,h,r],[k,r,s]])
                    h,k = r,s
                faces.append([k,h,pole])
        joints.extend([key]*(len(points)-base))
    np.savez(out/'parts.npz',p=points,t=faces,joints=joints,lines=np.vstack(lines))


def export(out):
    data = np.load(out/'repaired.npz')
    points,faces,joints = data['p'],data['t'],data['joints']
    # Remove the thin scan burrs on the small chela. Keep the two actual
    # contact regions broad and the large chela's teeth untouched.
    small = np.flatnonzero((joints==64)|(joints==65))
    edges = faces[(joints[faces[:,0]]==64)|(joints[faces[:,0]]==65)]
    u,v = edges.ravel(), np.roll(edges,-1,1).ravel()
    for _ in range(3):
        inverse = 1/np.maximum(.2,np.linalg.norm(points[u]-points[v],axis=1))
        mean = np.zeros_like(points)
        np.add.at(mean,u,points[v]*inverse[:,None])
        delta = mean[small]/np.bincount(u,inverse)[small,None]-points[small]
        step = np.minimum(.65,1/np.maximum(.01,np.linalg.norm(delta,axis=1)))
        step *= .85
        points[small] += step[:,None]*delta
    # The outer hook below the small fixed finger is a sliver in the scan.
    spur = (joints==64)&(points[:,2]>335)&(points[:,1]<34)
    points[spur] += (34-points[spur,1:2])*[-.76,.8,0]
    pivots = iter(np.load(out/'parts.npz')['lines'])
    for row in lines:
        row[:] = [next(pivots) for _ in row]
    for i,row in enumerate(lines[:10]):
        if i<8:
            leg = points[joints==29+i*4]
            row[4,:3] = leg[np.argmax(leg@normalize(row[4,:3]-row[3,:3]))]
        elif i==8:
            # Fit contacts on the inner tooth surfaces. Move the hinge only to
            # the bisector plane so the two radii agree without scaling a finger.
            goals = [[79.6,58.2,482.5],[77.1,62.8,472.8]]
            for j,goal in enumerate(goals):
                finger = points[joints==28+i*4+j]
                row[4+2*j,:3] = finger[np.linalg.norm(finger-goal,axis=1).argmin()]
            fixed,pivot,moving = row[4:7,:3]
            n = normalize(fixed-moving)
            correction = n@((fixed+moving)/2-pivot)
            assert abs(correction)<1
            pivot += correction*n
    fit_left('fiddler',points,joints,lines[9],center,axis,unit)
    erect_eyes(points,joints,lines)
    pack(out,points,faces,joints,lines,center,axis,unit)


def pack(out,points,faces,joints,lines,center,axis,unit, *, compound=False):
    atlas = np.arange(len(faces))
    assert len(faces)<=32768
    # Reflect once, including the winding, to put the large claw on animal right.
    pos = np.rint((np.array(points)-center)*axis*unit*16000).astype('<i2')
    np.savez(out/'final.npz',p=pos*axis/(unit*16000)+center,t=faces,joints=joints)
    if axis[0]<0:
        faces = np.asarray(faces)[:,[0,2,1]]
    adj = adjacency(faces)
    joints = np.array(joints,'u1')
    assert not np.ptp(joints[faces],axis=1).any()
    groups = list(components(adj,joints[faces[:,0]]))
    assert len(np.unique(joints))==41+len(lines[10:])
    assert compound or len(groups)==len(np.unique(joints))
    for group,_ in groups:
        section = faces[group]
        assert len(np.unique(section))-len(section)//2==2
        a,b,c = pos[section].astype(float).transpose(1,0,2)
        assert (np.cross(a,b)*c).sum()>0
    normal = np.zeros(pos.shape)
    tri = pos[faces].astype(float)
    cross = np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    assert np.all(np.linalg.norm(cross,axis=1)>0)
    for j in range(3):
        np.add.at(normal,faces[:,j],cross)
    normals = np.rint(normalize(normal)*127).astype('i1')
    vertices = np.column_stack([pos.view('u1'), normals.view('u1'),joints,joints,np.zeros_like(joints)])
    assert len(vertices)<65536
    chains = [((row[:,:3]-center)*axis*unit).round(7).tolist() for row in lines]
    header = json.dumps([len(faces),chains],separators=(',',':')).encode()
    header += b' '*(-len(header)%4)
    dest = out/'fiddler-rig.bin'
    packed = np.column_stack([faces,np.array(atlas)]).astype('<u2')
    dest.write_bytes(struct.pack('<II',len(header),len(vertices))+header+vertices.tobytes()+packed.tobytes())
    print('faces',len(faces),'vertices',len(vertices),'zero area',np.sum(np.linalg.norm(cross,axis=1)==0))
    print('arm pivots',np.round(lines[8],1),np.round(lines[9],1))



if __name__ == '__main__':
    (export if 'export' in sys.argv else build)(Path(sys.argv[1]))
