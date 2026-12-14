"""Fit the left dactyl in the measured jaw plane, before quantizing the rigid plates."""
import numpy as np


def unit(v):
    return v/np.linalg.norm(v)


def fit_left(name, points, joints, row, center, signs, scale):
    # Measured on PR 126/130 in thousandths of one world unit. The old hinge
    # of Portunus was only 4 units from the wrist-tip axis. Use the knuckle
    # on the upper surface instead. Tubuca contacts the inner tooth, not the spur.
    marks = {
        'fiddler': [[521.875,-11.375,311.25],[411.305,50.543,238.876],[490.813,6.688,353.125]],
        'swimmer': [[54.813,-129.563,127.313],[160.594,-81.019,112.078],[53.25,-123.563,133.188]]
    }
    factor = signs * (scale*1000)
    p = (points-center)*factor
    f,h,m = np.array(marks[name])
    for target,key in [(f,64),(m,65)]:
        group = p[joints==key]
        target[:] = group[np.linalg.norm(group-target,axis=1).argmin()]
    n = unit(f-m)
    h += n*(n@((f+m)*.5-h))
    wrist = (row[2,:3]-center)*factor
    relieve_edges(p, joints, 64, wrist, f, h, m, 70, 25, .96)
    for key in (64,65):
        points[joints==key] = p[joints==key]/factor+center
    row[4:7,:3] = np.array([f,h,m])/factor+center


def relieve_edges(p, joints, hand, wrist, f, h, m, start, falloff, relief):
    z = unit(f-wrist)
    x = unit(np.cross(h-wrist,z))
    y = np.cross(z,x)
    a,b = unit(m-h),unit(f-h)
    r = np.cross(np.eye(3),np.cross(a,b))
    closed = np.eye(3)+r+r@r/(1+a@b)
    # The scan fused the tooth edges. Compress only the facing edges towards
    # the occlusal plane, in closed space. Preserve thickness and UV order.
    for key,sign in [(hand,-1),(hand+1,1)]:
        mat = closed if key==hand+1 else np.eye(3)
        q = (p[joints==key]-h)@mat.T+h
        depth = (q-f)@z
        height = sign*((q-f)@y)
        weight = np.clip((depth+start)/falloff,0,1)
        excess = np.minimum(height,0)*weight
        q -= sign*excess[:,None]*y*relief
        p[joints==key] = (q-h)@mat+h


def erect_eyes(points,joints,lines):
    for i,row in enumerate(lines[10:]):
        pivot = row[0,:3]
        v = row[1,:3]-pivot
        angle = np.arctan2(v[0],v[1]) + (.065 if i else -.065)
        c,s = np.cos(angle),np.sin(angle)
        rotation = np.array([[c,s,0],[-s,c,0],[0,0,1]])
        ids = joints==66+4*i
        points[ids] = (points[ids]-pivot)@rotation+pivot
        row[1,:3] = v@rotation+pivot
