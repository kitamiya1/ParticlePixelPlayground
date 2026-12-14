"""Pseudocarcinus gigas, young adult male (carapace width 200 mm).

Independent reconstruction from photographs and descriptions; no licensed scan
of the species was found (docs/aquarium/crab-giant.md). Units are 1/200 of the
carapace width. +Z forward, +Y up, -X is the animal's right. The right chela
is the crusher (major claw), the left the cutter.

Every part is a closed rigid plate with one joint, as in reference_plates.py:
25 body, 26+4i+k legs (P2..P5, right then left), 58.. right arm, 62.. left arm.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from fiddler_parts import pack, normalize

TAU = 2*np.pi


def smooth(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


def closed_curve(points, n):
    """Catmull-Rom through a closed polygon, resampled evenly by arc length."""
    p = np.asarray(points, float)
    dense = []
    for i in range(len(p)):
        p0, p1, p2, p3 = p[i-1], p[i], p[(i+1) % len(p)], p[(i+2) % len(p)]
        for t in np.linspace(0, 1, 24, endpoint=False):
            t2, t3 = t*t, t*t*t
            dense.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t2+(-p0+3*p1-3*p2+p3)*t3))
    dense = np.array(dense)
    seg = np.linalg.norm(np.roll(dense, -1, 0)-dense, axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    target = np.linspace(0, s[-1], n, endpoint=False)
    closed = np.vstack([dense, dense[:1]])
    return np.stack([np.interp(target, s, closed[:, k]) for k in range(p.shape[1])], 1)


class Giant:
    def __init__(self):
        self.p, self.t, self.skin, self.material = [], [], [], []

    # ---- primitives -------------------------------------------------------
    def loft(self, key, material, rings):
        length, n, _ = rings.shape
        pts = np.vstack([rings.reshape(-1, 3), rings[0].mean(0), rings[-1].mean(0)])
        faces = []
        for j in range(n):
            k = (j+1) % n
            faces.extend([[length*n, k, j], [length*n+1, j+n*(length-1), k+n*(length-1)]])
            for i in range(length-1):
                a, b = i*n+j, i*n+k
                faces.extend([[a, b, a+n], [b, b+n, a+n]])
        faces = np.array(faces)
        a, b, c = pts[faces].transpose(1, 0, 2)
        if (np.cross(a, b)*c).sum() < 0:
            faces = faces[:, ::-1]
        self.t.extend(faces+len(self.p))
        self.p.extend(pts)
        self.skin.extend([key]*len(pts))
        self.material.extend([material]*len(faces))

    def blob(self, key, material, c, r, n=12, m=7, axes=None):
        v = np.linspace(-1.45, 1.45, m)[:, None]
        u = np.arange(n)*TAU/n
        unit = np.stack(np.broadcast_arrays(np.cos(v)*np.cos(u), np.sin(v), np.cos(v)*np.sin(u)), 2)*r
        if axes is not None:
            unit = unit@np.asarray(axes)
        self.loft(key, material, np.asarray(c, float)+unit)

    def frame(self, a, b, up=(0., 1, 0)):
        axis = normalize(np.asarray(b, float)-a)
        side = normalize(np.cross(axis, up))
        vertical = normalize(np.cross(side, axis))
        return axis, side, vertical

    def podomere(self, key, mat, a, b, r0, r1, flat=.62, bow=0., tip=False, n=14, keel=0.):
        """One leg article: compressed, swollen at mid-length, overlaps its parent."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        axis, side, vertical = self.frame(a, b)
        u = np.arange(n)*TAU/n
        # A low dorsal keel on the merus and propodus, as on the real legs.
        shape = np.cos(u)+keel*np.maximum(0, np.cos(u))**6
        section = shape[:, None]*vertical+flat*np.sin(u)[:, None]*side
        if tip:
            profile = [(-.10, .40), (-.03, .90), (.10, 1), (.30, .93), (.55, .74), (.78, .48), (.92, .24), (.985, .09), (1, .035)]
        else:
            profile = [(-.10, .40), (-.035, .88), (.08, 1), (.30, 1.07), (.60, 1.03), (.86, .95), (.98, .82), (1.045, .36)]
        rings = []
        for t, width in profile:
            radius = max((r0*(1-t)+r1*t)*width, .45 if tip else 0)
            centre = a+t*(b-a)+vertical*bow*np.sin(np.pi*np.clip(t, 0, 1))
            rings.append(centre+section*radius)
        self.loft(key, mat, np.array(rings))

    # ---- body -------------------------------------------------------------
    def outline(self, n=152):
        # Right half traced from dorsal photographs: broad transverse oval,
        # four low anterolateral lobes, small orbits and a bilobed front.
        half = [(0, 63.5), (7, 66.5), (15, 66.5), (22, 63.5), (27, 60), (31, 58.5), (36, 60.5), (41, 59.5),
                (50, 55.5), (58, 51), (63, 47.5), (70, 44.5), (77, 39.5), (81, 35), (86, 30.5), (91, 24.5),
                (94, 20), (97.5, 13.5), (99.5, 6), (100, -2), (98, -11), (93, -21), (85, -32), (76, -42),
                (66, -50.5), (56, -57), (46, -61), (32, -63), (16, -64), (0, -64)]
        full = half+[(-x, z) for x, z in reversed(half[1:-1])]
        ring = closed_curve(full, n)
        # Start the ring at the posterior midline so the seam is hidden.
        start = np.argmin(np.abs(ring[:, 0])+(ring[:, 1] > 0)*1e3)
        return np.roll(ring, -start, 0)

    def shell(self):
        rim = self.outline()
        x, z = rim[:, 0], rim[:, 1]
        # Underside walls (pterygostomial and branchiostegal regions), then the dome.
        walls = [(.60, -31), (.80, -27), (.92, -18), (.975, -6), (.997, 4), (1, 9), (.994, 12.5)]
        rings = []
        for s, h in walls:
            rings.append(np.stack([x*s, np.full_like(x, h, dtype=float), z*s-2*(1-s)], 1))
        for s in np.linspace(.982, .03, 30):
            X, Z = x*s, z*s
            lift = (1-s**2)**.55
            Y = 12.5+45*lift
            Y -= .085*np.maximum(0, Z-12)**1.35*lift      # frontal slope
            Y -= .030*np.maximum(0, -Z-20)**1.5*lift      # posterior slope
            # Faint H-shaped gastro-cardiac groove and branchial regions.
            groove = np.exp(-((np.abs(X)-24+.22*Z)/5.5)**2)*np.exp(-((Z+6)/24)**2)
            Y -= 2.2*groove*lift
            Y -= 1.6*np.exp(-((Z+18)/4)**2)*np.exp(-(X/30)**2)*lift
            rings.append(np.stack([X, Y, Z], 1))
        self.loft(25, 0, np.array(rings))
        # Sternum and the narrow male pleon folded beneath it.
        self.blob(25, 5, [0, -27, -2], [70, 9, 54], 24, 9)
        # Male pleon: narrow, tapering plate of overlapping somites.
        for j in range(6):
            w = 21-2.2*j
            self.blob(25, 5, [0, -34.6+.15*j, -50+11.5*j], [w, 3.0, 9.5], 16, 6)
        # Third maxillipeds and epistome.
        for side in (-1, 1):
            self.blob(25, 6, [side*9, -21, 52], [9, 5, 13], 12, 7)
            self.blob(25, 0, [side*31, 5, 57.5], [9, 7.5, 6], 12, 7)        # orbit rim
            stalk = np.array([side*31, 7, 61])
            self.blob(25, 10, stalk, [6, 5.5, 6.5], 12, 7)
            self.blob(25, 4, stalk+[side*1.2, 1.5, 4.2], [4.6, 4.6, 4.2], 12, 7)
            self.blob(25, 6, [side*12, 2, 64.5], [3, 2.6, 4], 10, 6)        # antennule fossa
            for k in range(2):
                x0 = side*(19+5*k)
                self.podomere(25, 6, [x0, 2, 61], [x0+side*(5+6*k), 7+3*k, 74+5*k], 1.6, .7, flat=.9, tip=True, n=8)

    # ---- appendages -------------------------------------------------------
    def legs(self):
        # Pereiopods 2-5. Stout, compressed, with short dense setae (painted).
        hips = [[70, -16, 35], [76, -16, 13], [75, -15, -10], [66, -15, -31]]
        yaws = np.radians([40, 13, -18, -46])
        lengths = (np.array([[60, 33, 40, 38], [66, 35, 43, 40], [64, 34, 42, 39], [54, 29, 36, 34]])*.86).tolist()
        pitch = np.radians([16, -32, -58, -76])
        radii = np.array([[15.5, 13.5, 11, 8.2, 1.6], [16, 14, 11.5, 8.5, 1.6], [15.5, 13.5, 11, 8.2, 1.6], [13.5, 12, 9.5, 7.2, 1.4]])*1.12
        lines = []
        for side in (-1, 1):
            for j in range(4):
                hip = np.array(hips[j], float)
                hip[0] *= side
                yaw = yaws[j]+side*0*.0
                direction = np.array([side*np.cos(yaw), 0, np.sin(yaw)])
                pts = [hip]
                for k in range(4):
                    step = direction*np.cos(pitch[k])+np.array([0, np.sin(pitch[k]), 0])
                    # A slight rearward sweep of the distal articles, as in life.
                    step += np.array([0, 0, -.06*k])
                    pts.append(pts[-1]+normalize(step)*lengths[j][k])
                pts = np.array(pts)
                self.blob(25, 5, pts[0], [15, 12, 12.5], 12, 7)
                for k in range(4):
                    self.podomere(26+4*len(lines)+k, 2 if k < 3 else 3, pts[k], pts[k+1], radii[j][k], radii[j][k+1],
                                  flat=.60 if k < 3 else .72, bow=2.5 if k < 3 else -3.5, tip=k == 3,
                                  n=16 if k < 3 else 12, keel=.10 if k in (0, 2) else 0)
                lines.append(pts)
        return lines

    def chela(self, key, wrist, forward, length, depth, width, opening, major):
        cross = normalize(np.cross(forward, [0, 1, 0]))
        up = normalize(np.cross(cross, forward))
        hinge = wrist+.57*length*forward+.31*depth*up
        fixed = wrist+length*forward-.27*depth*up
        reach = np.linalg.norm(fixed-hinge)
        closed_dir = normalize(fixed-hinge)
        moving = hinge+normalize(closed_dir*np.cos(opening)+np.cross(cross, closed_dir)*np.sin(opening))*reach
        if np.dot(moving-fixed, up) < 0:
            moving = hinge+normalize(closed_dir*np.cos(opening)-np.cross(cross, closed_dir)*np.sin(opening))*reach
        u = np.arange(28)*TAU/28
        # Palm swollen (crusher) or flattened (cutter), merging into the pollex.
        tt = [-.08, -.02, .06, .18, .32, .46, .54, .60, .65, .72, .80, .88, .95, 1]
        hp = [.50, .84, .97, 1.0, 1.0, .98, .90, .62, .40, .35, .31, .22, .12, .045]
        wp = [.52, .88, 1.0, 1.06, 1.05, 1.0, .92, .66, .50, .44, .38, .27, .15, .06] if major else \
             [.50, .86, .98, 1.0, .98, .93, .84, .60, .46, .40, .34, .24, .14, .05]
        rings = []
        for t, h, w in zip(tt, hp, wp):
            drop = .27*depth*smooth(.50, .66, t)
            centre = wrist+forward*length*t-up*drop
            # Lower margin straight, upper margin arched: offset the section.
            centre += up*.04*depth*np.sin(np.pi*np.clip(t, 0, .6)/.6)
            section = np.cos(u)[:, None]*up*depth*.5*h+np.sin(u)[:, None]*cross*width*.5*w
            rings.append(centre+section)
        self.loft(key, 7, np.array(rings))
        # Dactylus: arched, thick at the base, curved tip meeting the pollex.
        rings = []
        span = moving-hinge
        dup = normalize(np.cross(normalize(span), cross))
        if np.dot(dup, up) < 0:
            dup = -dup
        dprof = [(-.10, .55), (-.03, .92), (.08, 1), (.25, .96), (.45, .82), (.65, .64), (.82, .40), (.94, .17), (1, .06)]
        for t, r in dprof:
            mid = hinge+span*t+dup*(.11*depth*np.sin(np.pi*t))
            section = np.cos(u)[:, None]*dup*depth*(.20 if major else .16)*r+np.sin(u)[:, None]*cross*width*(.36 if major else .30)*r
            rings.append(mid+section)
        self.loft(key+1, 8, np.array(rings))
        # Teeth on the occlusal margins: rounded molars on the crusher,
        # small cutting teeth on the cutter.
        fixed_teeth = [(.66, 1.0), (.75, .85), (.84, .5)] if major else [(.64, .55), (.71, .55), (.78, .5), (.85, .45), (.91, .4)]
        for t, s in fixed_teeth:
            base = wrist+forward*length*t-up*.27*depth*smooth(.50, .66, t)
            top = base+up*depth*.5*np.interp(t, tt, hp)*.9
            r = depth*(.085 if major else .045)*s
            self.blob(key, 9, top, [r*1.25, r, r*1.0], 10, 6, axes=np.stack([forward, up, cross]))
        dactyl_teeth = [(.32, .85), (.48, .65)] if major else [(.2, .5), (.33, .5), (.46, .45), (.6, .4)]
        for t, s in dactyl_teeth:
            mid = hinge+span*t+dup*(.11*depth*np.sin(np.pi*t))
            r = depth*(.075 if major else .040)*s
            low = mid-dup*depth*(.20 if major else .16)*np.interp(t, [d[0] for d in dprof], [d[1] for d in dprof])*.85
            self.blob(key+1, 9, low, [r*1.2, r, r], 10, 6, axes=np.stack([normalize(span), dup, cross]))
        # Both fingertips end on the same centre line, so closing the dactylus
        # tip onto `fixed` sinks the tips into each other. The rig closes the
        # moving tip onto the chain's fixed point: use the point where the
        # dactylus first touches the pollex instead (vertex-in-mesh test,
        # 88% of the full turn on the crusher, 90% on the cutter).
        turn = np.cross(normalize(moving-hinge), normalize(fixed-hinge))
        angle = (.88 if major else .90)*np.arcsin(np.clip(np.linalg.norm(turn), 0, 1))
        k = normalize(turn)
        arm = moving-hinge
        contact = hinge+arm*np.cos(angle)+np.cross(k, arm)*np.sin(angle)+k*np.dot(k, arm)*(1-np.cos(angle))
        return hinge, contact, moving

    def arms(self):
        lines = []
        for side in (-1, 1):
            major = side < 0
            if major:
                root, elbow, wrist = [-58, -14, 46], [-98, -7, 68], [-92, -3, 96]
                forward = normalize(np.array([.74, -.10, .66]))
                length, depth, width, opening = 124, 68, 52, .30
                r_mer, r_car = 19, 21
            else:
                root, elbow, wrist = [58, -14, 46], [92, -8, 66], [87, -5, 91]
                forward = normalize(np.array([-.74, -.11, .66]))
                length, depth, width, opening = 92, 41, 30, .34
                r_mer, r_car = 15, 15.5
            root, elbow, wrist = (np.array(v, float) for v in (root, elbow, wrist))
            base = 58+4*len(lines)
            self.blob(25, 1, root, [17, 15, 15], 12, 7)
            self.podomere(base, 1, root, elbow, r_mer, r_mer*1.08, flat=.86, bow=4, n=18)
            self.podomere(base+1, 1, elbow, wrist, r_car*.95, r_car, flat=.92, n=18, keel=.25)
            hinge, fixed, moving = self.chela(base+2, wrist, forward, length, depth, width, opening, major)
            cross = normalize(np.cross(forward, [0, 1, 0]))
            up = normalize(np.cross(cross, forward))
            lower = wrist+.55*length*forward-.46*depth*up
            lines.append(np.vstack([root, elbow, wrist, lower, fixed, hinge, moving]))
        return lines

    # ---- colour -----------------------------------------------------------
    def paint(self, out, vertices, faces):
        atlas = np.zeros((2048, 2048, 3), np.uint8)
        y, x = np.indices((16, 16))
        y, x = y[x+y < 16], x[x+y < 16]
        a, b = np.maximum(0, (x-1)/11), np.maximum(0, (y-1)/11)
        den = np.maximum(1, a+b)
        bary = np.stack([1-(a+b)/den, a/den, b/den], 1)
        tri = vertices[faces]
        # Smooth vertex normals so colour bands follow the surface, not facets.
        area = np.cross(tri[:, 1]-tri[:, 0], tri[:, 2]-tri[:, 0])
        vnormal = np.zeros_like(vertices, dtype=float)
        for j in range(3):
            np.add.at(vnormal, faces[:, j], area)
        vnormal = normalize(vnormal)
        material = np.array(self.material)
        keys = np.array(self.skin)[faces[:, 0]]
        rng = np.random.default_rng(7)
        # Brighter than museum photographs so the red survives green tank water.
        crimson, deep, orange = np.array([206, 46, 34.]), np.array([146, 24, 26.]), np.array([246, 116, 54.])
        cream, blush = np.array([238, 224, 192.]), np.array([231, 170, 140.])
        black, molar = np.array([22, 17, 19.]), np.array([96, 78, 66.])

        def hashed(P, s):
            # Cheap value noise for granules and setae.
            q = np.floor(P*s)
            h = np.sin(q[..., 0]*127.1+q[..., 1]*311.7+q[..., 2]*74.7)*43758.5453
            return h-np.floor(h)

        def wave(P, s):
            X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
            return np.sin(s*X+.7*np.sin(s*Z*1.3))+np.cos(s*(Z+Y*.8))+.6*np.cos(s*(Y+X*.6-Z))
        for i in range(0, len(faces), 256):
            idx = np.arange(i, min(i+256, len(faces)))
            P = bary@vertices[faces[idx]]
            N = normalize(bary@vnormal[faces[idx]])
            mat = material[idx][:, None]
            key = keys[idx][:, None]
            X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
            uy = N[..., 1]
            mottle = .5+.25*wave(P, .09)+.12*wave(P, .23)
            # Carapace: crimson dome, orange glow on the crown, cream flanks.
            crown = smooth(20, 56, Y)
            top = crimson*(1-.35*crown*mottle)[..., None]+orange*(.35*crown*mottle)[..., None]
            top = top*(1-.22*smooth(.15, .9, wave(P, .05)))[..., None]+deep*(.22*smooth(.15, .9, wave(P, .05)))[..., None]
            gran = (hashed(P, .9) > .86)
            top = np.where(gran[..., None], top*.78, top)
            flank = smooth(.42, -.05, uy)
            rimpale = smooth(4, -14, Y)*(np.hypot(X/100, Z/64) > .55)
            top = top*(1-flank)[..., None]+(blush*(1-rimpale)[..., None]+cream*rimpale[..., None])*flank[..., None]
            color = np.where((mat == 0)[..., None], top, 0)
            # Ventral plates.
            color = np.where((mat == 5)[..., None], cream*(.94+.06*mottle)[..., None], color)
            color = np.where((mat == 6)[..., None], blush*.92, color)
            color = np.where((mat == 10)[..., None], crimson*1.05, color)
            color = np.where((mat == 4)[..., None], black*1.2, color)
            # Legs and arms: red dorsal surface, cream ventral, dark setae
            # fringe along the dorsal margin of the distal articles.
            limb_top = crimson*(.92+.16*mottle)[..., None]
            limb = limb_top*smooth(-.35, .45, uy)[..., None]+cream*(1-smooth(-.35, .45, uy))[..., None]
            setae = ((hashed(P, 2.2) > .55)&(uy > .55)&((key-26) % 4 >= 2)&(key < 58))
            limb = np.where(setae[..., None], np.array([92, 44, 30.]), limb)
            color = np.where(((mat == 2)|(mat == 1))[..., None], limb, color)
            # Leg dactyli darken to a horny black tip.
            if True:
                k = key-26
                row = np.clip(k//4, 0, 9)
                start = np.array([ln[3] for ln in self.lines])[row]
                end = np.array([ln[4] for ln in self.lines])[row]
                along = ((P-start)*normalize(end-start)).sum(-1)/np.linalg.norm(end-start, axis=-1)
                dact = limb*(1-smooth(.35, .8, along))[..., None]+black*smooth(.35, .8, along)[..., None]
                color = np.where((mat == 3)[..., None], dact, color)
            # Chelae: red outer-upper palm, cream lower-inner, black fingers.
            for side, row in ((0, self.lines[8]), (1, self.lines[9])):
                wrist, fixed = row[2], row[4]
                ax = normalize(fixed-wrist)
                along = ((P-wrist)*ax).sum(-1)/np.linalg.norm(fixed-wrist)
                outward = N[..., 0]*(-1 if side == 0 else 1)
                redness = np.clip(smooth(-.45, .55, uy)*.75+smooth(-.2, .8, outward)*.45, 0, 1)
                palm = crimson*(.95+.12*mottle)[..., None]*redness[..., None]+cream*(1-redness)[..., None]
                palm = np.where((hashed(P, 1.1) > .9)[..., None], palm*.86, palm)
                finger = smooth(.50, .66, along)
                hand = palm*(1-finger)[..., None]+black*finger[..., None]
                mine = (key == 60+side*4)
                color = np.where((mine & (mat == 7))[..., None], hand, color)
                dac = (key == 61+side*4)
                hingepos = row[5]
                dalong = np.linalg.norm(P-hingepos, axis=-1)/np.linalg.norm(row[6]-hingepos)
                dhand = palm*(1-smooth(-.05, .25, dalong))[..., None]+black*smooth(-.05, .25, dalong)[..., None]
                color = np.where((dac & (mat == 8))[..., None], dhand, color)
            color = np.where((mat == 9)[..., None], molar, color)
            # Fine grain everywhere except the corneas.
            color = color+(wave(P, 1.7)*3.2+wave(P, 4.1)*2.2)[..., None]
            color = np.where((mat == 4)[..., None], black*1.2+40*(hashed(P, 3) > .97)[..., None], color)
            odd = (idx % 2)[:, None]
            px = ((idx//2) % 128*16)[:, None]+np.where(odd, 15-x, x)
            py = (idx//256*16)[:, None]+np.where(odd, 15-y, y)
            mask = (odd == 0) | (x+y < 15)
            atlas[py[mask], px[mask]] = np.clip(color[mask], 0, 255).astype('u1')
        del rng
        Image.fromarray(atlas).save(out/'final.webp', quality=95)

    def build(self, out):
        self.shell()
        self.lines = self.legs()+self.arms()
        points, faces, joints = np.array(self.p), np.array(self.t), np.array(self.skin)
        print(out.name, 'vertices', len(points), 'faces', len(faces))
        centre = np.array([250, 0, 250])
        (out/'frame.json').write_text(json.dumps([centre.tolist(), 100]))
        pack(out, points+centre, faces, joints, [r+centre for r in self.lines], centre, np.ones(3), .29/100, compound=True)
        self.paint(out, points, faces)


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    folder.mkdir(exist_ok=True, parents=True)
    Giant().build(folder)
