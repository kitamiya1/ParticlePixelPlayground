"""Two independent anatomical studies. Dimensions in 1/200 carapace width."""
import json
from pathlib import Path
import sys
import numpy as np
from PIL import Image
from fiddler_parts import pack, normalize


class Plates:
    def __init__(self,rock):
        self.rock = rock
        self.p,self.t,self.skin,self.material = [],[],[],[]

    def loft(self,key,material,rings):
        # Close each ring stack separately. Orient in specimen space.
        length,n,_ = rings.shape
        pts = np.vstack([rings.reshape(-1,3),rings[0].mean(0),rings[-1].mean(0)])
        faces = []
        for j in range(n):
            k = (j+1)%n
            faces.extend([[length*n,k,j],[length*n+1,j+n*(length-1),k+n*(length-1)]])
            for i in range(length-1):
                a,b = i*n+j,i*n+k
                faces.extend([[a,b,a+n],[b,b+n,a+n]])
        faces = np.array(faces)
        a,b,c = pts[faces].transpose(1,0,2)
        if (np.cross(a,b)*c).sum()<0:
            faces = faces[:,::-1]
        self.t.extend(faces+len(self.p))
        self.p.extend(pts)
        self.skin.extend([key]*len(pts))
        self.material.extend([material]*len(faces))

    def ellipsoid(self,c,r,material,n=12,m=7):
        v = np.linspace(-1.48,1.48,m)[:,None]
        u = np.arange(n)*2*np.pi/n
        rings = np.stack(np.broadcast_arrays(np.cos(v)*np.cos(u),np.sin(v),np.cos(v)*np.sin(u)),2)
        self.loft(25,material,c+rings*r)

    def shell(self):
        n = 72
        u = np.arange(n)*2*np.pi/n
        cos,sin = np.cos(u),np.sin(u)
        signed = lambda a,b: np.sign(a)*abs(a)**b
        if self.rock:
            # Flat, transversely striated quadrangular shield. Recesses at the eyes.
            x = 100*signed(cos,.54)*(.94+.06*sin)
            z = 83*signed(sin,.58)
            z -= (sin>0)*np.exp(-((abs(x)-68)/12)**2)*13
            x += np.sign(x)*np.exp(-((z-24)/6)**2)*4
            profile = [(.65,-28),(.90,-20),(.98,0),(1,12),(.992,15)]
        else:
            x = 100*cos*(1+.034*sin)
            z = 72*sin
            z -= (sin>0)*np.exp(-((abs(x)-49)/10)**2)*7
            profile = [(.59,-33),(.85,-24),(.97,-4),(1,4),(.995,9)]
        rings = []
        for scale,height in profile+[(s,0) for s in np.linspace(.97,.036,24)]:
            X,Z = x*scale,z*scale
            if height or scale>.977:
                Y = np.full(n,float(height))
            elif self.rock:
                Y = 15+15*(1-scale**2)+.84*np.sin(Z*.75+.00075*X**2)
                Y -= 3*np.exp(-((abs(X)-30+.27*Z)/6)**2)
            else:
                Y = 7+41*np.sqrt(1-scale**2)
                Y += .45*np.cos(X*.19)*np.sin(Z*.15)
            rings.append(np.stack([X,Y,Z],1))
        self.loft(25,0,np.array(rings))
        self.ellipsoid([0,-20,0],[74,16,57],5,24,10)
        for j in range(6):
            self.ellipsoid([0,-34+.20*abs(j-2),-38+13*j],[34-3*j,3.5,8.5],5,14,6)
        for side in (-1,1):
            eye = np.array([side*68,18,68] if self.rock else [side*49,12,58])
            self.ellipsoid(eye,[12,10,10],1)
            self.ellipsoid(eye+[side*2,5,5],[8,8.5,7],4)
            self.ellipsoid(eye+[1,8,10],[2,2,1.8],6,8,5)
            self.ellipsoid([side*16,-14,65 if self.rock else 59],[17,13,9],5)
            for j in range(2):
                x=side*(5+j*6)
                self.segment(25,5,[x,0,64],[x+side*(3+j*6),10+j*3,87+j*6],1.7,.62,n=7)

    def segment(self,key,mat,a,b,r,s,n=12,flat=.78,bow=0):
        a,b=np.array(a,float),np.array(b,float)
        axis=normalize(b-a)
        up=np.array([0.,1,0])
        tangent=normalize(np.cross(axis,up))
        vertical=normalize(np.cross(tangent,axis))
        u=np.arange(n)*2*np.pi/n
        section = np.cos(u[:,None])*vertical+flat*np.sin(u[:,None])*tangent
        rings=[]
        for t,width in [(-.08,.38),(-.024,.88),(.08,1),(.28,1.09),(.62,1.02),(.88,.94),(1,.79),(1.065,.29)]:
            radius = r*(1-t)+s*t
            rings.append(a+t*(b-a)+vertical*bow*np.sin(np.pi*t)+section*radius*width)
        self.loft(key,mat,np.array(rings))

    def legs(self):
        # P2 to P5 differ in span, femoral depth and the orientation of the tarsus.
        if self.rock:
            measurements = [
              [[73,-13,43],[136,9,83],[169,2,109],[190,-29,128],[188,-65,139]],
              [[82,-12,19],[159,18,52],[195,4,40],[213,-31,26],[207,-64,13]],
              [[82,-11,-11],[157,16,-19],[188,1,-43],[194,-34,-72],[176,-64,-86]],
              [[70,-12,-42],[124,8,-78],[147,-5,-107],[148,-32,-132],[129,-62,-147]]]
        else:
            measurements = [
              [[77,-17,25],[128,-2,35],[157,-16,47],[175,-38,51],[177,-59,46]],
              [[79,-16,6],[139,1,5],[162,-9,-14],[177,-34,-30],[170,-56,-41]],
              [[75,-16,-15],[131,-3,-43],[150,-14,-64],[155,-35,-83],[146,-56,-97]],
              [[62,-15,-35],[103,-6,-66],[118,-17,-87],[115,-33,-107],[99,-53,-110]]]
        lines=[]
        for side in (-1,1):
            for j,row in enumerate(measurements):
                pts=np.array(row,float)
                pts[:,0]*=side*(1+.014*side*np.sin(j+1))
                pts[1:,2]+=side*(j-1)*2
                self.ellipsoid(pts[0],[15,12,12],5)
                radii=np.array([14,13,10,7.3,1.2])*(.88 if j==3 else 1)* (1 if self.rock else .88)
                for k in range(4):
                    self.segment(26+4*len(lines)+k,2 if k<3 else 3,pts[k],pts[k+1],
                                 radii[k],radii[k+1],flat=.66 if self.rock else .81,bow=2 if k<3 else -2)
                lines.append(pts)
        return lines

    def arms(self):
        lines=[]
        for side in (-1,1):
            if self.rock:
                arm=np.array([[61,-10,56],[108,2,99],[98,9,132]],float)
                forward=normalize(np.array([-.65,-.19,.91]))
                length,depth,width=81,19,16
            else:
                arm=np.array([[64,-14,38],[106,-8,61],[95,-4,89]],float)
                forward=normalize(np.array([-.80,-.15,.62]))
                length,depth,width=87,24,20
            size=1+(.034 if self.rock else .057)*(-side)
            arm[1:,0]*=size
            arm[:,0]*=side
            forward[0]*=side
            cross=normalize(np.cross(forward,[0,1,0]))
            up=normalize(np.cross(cross,forward))
            length*=size
            depth*=size
            root,elbow,wrist=arm
            base=58+4*len(lines)
            self.ellipsoid(root,[17,15,15],1)
            self.segment(base,1,root,elbow,14,16,n=14,flat=.91,bow=3)
            self.segment(base+1,1,elbow,wrist,15,16,n=14,flat=.9)
            hinge=wrist+.51*length*forward+.51*depth*up
            fixed=wrist+length*forward-.34*depth*up
            opening=.30 if self.rock else .19
            moving=hinge+normalize(forward*np.cos(opening)+up*np.sin(opening))*np.linalg.norm(fixed-hinge)
            lines.append(np.vstack([arm,wrist+.55*length*forward-.46*depth*up,fixed,hinge,moving]))
            # The palm continues into the immovable finger. The dactyl has its own hinge.
            for digit in range(2):
                rings=[]
                u=np.arange(18)*2*np.pi/18
                if digit:
                    profile=[(-.11,.28),(-.05,.85),(.05,1),(.23,1.02),(.46,.85),(.68,.65),(.87,.38),(.98,.16),(1,.055)]
                else:
                    profile=[(-.11,.28),(-.04,.68),(.08,.98),(.23,1.09),(.39,1.05),(.48,.90),(.55,.59),(.61,.40),(.69,.35),(.80,.28),(.91,.20),(.98,.12),(1,.045)]
                for t,r in profile:
                    if digit:
                        mid=hinge+(moving-hinge)*t+up*(.34*depth*np.sin(np.pi*t))
                        section=depth*.33*np.cos(u[:,None])*up+width*.4*np.sin(u[:,None])*cross
                    else:
                        mid=wrist+(fixed-wrist)*t-up*depth*(.40*np.exp(-((t-.7)/.21)**2))
                        section=depth*np.cos(u[:,None])*up+width*np.sin(u[:,None])*cross
                    rings.append(mid+section*r)
                self.loft(base+2+digit,7+digit,np.array(rings))
        return lines

    def paint(self,out,vertices,faces):
        atlas=np.zeros((2048,2048,3),np.uint8)
        y,x=np.indices((16,16))
        y,x=y[x+y<16],x[x+y<16]
        a,b=np.maximum(0,(x-1)/11),np.maximum(0,(y-1)/11)
        den=np.maximum(1,a+b)
        bary=np.stack([1-(a+b)/den,a/den,b/den],1)
        for i in range(0,len(faces),256):
            idx=np.arange(i,min(i+256,len(faces)))
            xyz=bary@vertices[faces[idx]]
            mat=np.array(self.material)[idx,None]
            key=np.array(self.skin)[faces[idx,0],None]
            X,Y,Z=xyz.transpose(2,0,1)
            U=abs(X)
            wave=lambda s: np.sin(s*U+.7*np.sin(s*Z*1.4))+np.cos(s*(Z+Y*.8))+.62*np.cos(s*(Y+X*.64-Z))
            grain=wave(1.84)*5+wave(4.6)*4+wave(.6)*5
            if self.rock:
                stripe=np.sin(1.07*(Z+.002*X**2+1.6*wave(.095))+.7*wave(.32))
                dark=np.clip(.48+.68*stripe+.15*wave(.14),0,1)
                top=np.array([155,129,72])-dark[...,None]*[91,81,39]
                top+=np.clip(wave(.24)-.95,0,1)[...,None]*[55,54,22]
                leg=np.array([179,137,80])-np.clip(.52+.25*wave(.27)+.26*wave(.11),0,1)[...,None]*[102,94,46]
                claw=np.array([175,83,41])+wave(.23)[...,None]*[19,21,8]
                tooth=[236,207,143]
            else:
                vein=wave(.11)+.53*wave(.22)+.23*wave(.77)+np.cos(U*.06)*.61
                pale=np.clip((vein-1.05)*5,0,1)
                top=np.array([88,59,46])+pale[...,None]*[115,124,101]
                rim=np.sqrt((U/100)**2+(Z/72)**2)>.973
                top+=rim[...,None]*[56,42,22]
                leg=np.array([96,83,79])+wave(.19)[...,None]*[13,9,7]
                claw=np.array([117,96,82])+wave(.25)[...,None]*[7,7,6]
                tooth=[38,25,24]
            color=np.where((mat==0)[...,None],top,leg)
            color=np.where(((mat==5)|((mat==0)&(Y<-9)))[...,None],[177,140,99],color)
            color=np.where(((mat==1)|(mat==7))[...,None],claw,color)
            for side in range(2):
                row=self.lines[8+side]
                along=(xyz-row[2])@normalize(row[4]-row[2])
                is_tip=(key==60+side*4)&(along>.55*np.linalg.norm(row[4]-row[2]))
                color=np.where(is_tip[...,None],tooth,color)
            color=np.where((mat==8)[...,None],tooth,color)
            color=np.where((mat==3)[...,None],np.array(tooth)*.8,color)
            color+=grain[...,None]
            color=np.where((mat==4)[...,None],[28,16,12],color)
            color=np.where((mat==6)[...,None],[212,183,133],color)
            odd=(idx%2)[:,None]
            px=((idx//2)%128*16)[:,None]+np.where(odd,15-x,x)
            py=(idx//256*16)[:,None]+np.where(odd,15-y,y)
            mask=(odd==0)|(x+y<15)
            atlas[py[mask],px[mask]]=np.clip(color[mask],0,255).astype('u1')
        Image.fromarray(atlas).save(out/'final.webp',quality=95)

    def build(self,out):
        self.shell()
        self.lines=self.legs()+self.arms()
        points,faces,joints=np.array(self.p),np.array(self.t),np.array(self.skin)
        print(out.name,len(points),len(faces))
        center=np.array([250,0,250])
        (out/'frame.json').write_text(json.dumps([center.tolist(),100]))
        pack(out,points+center,faces,joints,[r+center for r in self.lines],center,np.ones(3),.29/100,compound=True)
        self.paint(out,points,faces)


if __name__=='__main__':
    folder=Path(sys.argv[1])
    folder.mkdir(exist_ok=True,parents=True)
    Plates(folder.name=='rock').build(folder)
