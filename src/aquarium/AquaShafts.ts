import * as THREE from 'three';
import type { V3 } from './AquaField';
import type { AquaLighting } from './AquaLighting';
import type { AquariumWorld } from './AquariumWorld';
import { TANK } from './aquaConst';
import { shaftFragment, shaftVertex } from './aquaShaders';

interface Aperture { p: V3; width: number; length: number; narrow?: boolean; pipe?: boolean; }

/** 水中、節穴、排水管の光を同じ光源から求め、一度に描画する。 */
export class AquaShafts {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly apertures: Aperture[];
  private readonly params: THREE.InstancedBufferAttribute;
  private readonly dirs: THREE.InstancedBufferAttribute;
  private readonly colors: THREE.InstancedBufferAttribute;
  private nextCheck = 0;
  private revision = -1;
  private detail = -1;
  active = 0;

  constructor(world: AquariumWorld, time: THREE.IUniform) {
    const [x,z] = world.stand.drainAxis;
    this.apertures = [
      ...world.landmarks.knots.map(k => ({ p: k.c, width: k.r, length: 3, narrow: true })),
      { p: [x, TANK.waterY+.03, z], width: .32, length: 8, narrow: true, pipe: true },
      ...[[-15,-4,1.4], [-11.5,1.5,1], [-8,-5.5,1.8], [-5,3,1.1], [-2,-2,1.5], [-13,6,1.2],
        [-6.5,7.5,.9], [.5,5.5,1], [-17,0,.9], [-9.5,-8.5,1.2], [-12.5,-6.8,1.3], [-6.8,-7.6,1], [-3,-6.2,1]]
        .map(([sx,sz,width]): Aperture => ({ p: [sx,TANK.waterY-.05,sz], width, length: 6 })),
    ];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1,0,0, 1,0,0, -1,1,0, 1,1,0], 3));
    g.setIndex([0,1,3,0,3,2]);
    const starts = new THREE.InstancedBufferAttribute(new Float32Array(this.apertures.length*3), 3);
    this.params = new THREE.InstancedBufferAttribute(new Float32Array(this.apertures.length*4), 4);
    this.dirs = new THREE.InstancedBufferAttribute(new Float32Array(this.apertures.length*3), 3);
    this.colors = new THREE.InstancedBufferAttribute(new Float32Array(this.apertures.length*3), 3);
    g.setAttribute('iColor',this.colors);
    g.setAttribute('iStart', starts);
    g.setAttribute('iParam', this.params);
    g.setAttribute('iDirection', this.dirs);
    g.instanceCount = this.apertures.length;
    for (const [i,a] of this.apertures.entries()) starts.setXYZ(i,...a.p);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: shaftVertex, fragmentShader: shaftFragment,
      uniforms: { uTime: time, uShaftStrength: { value: 0 } },
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  update(lighting: AquaLighting, strength: number, detail: number) {
    this.mesh.material.uniforms.uShaftStrength.value = strength;
    this.mesh.visible = false;
    if (strength*lighting.tankPower <= .001 || detail === 0) {
      this.active = 0;
      this.nextCheck = 0;
      return;
    }
    const now = performance.now();
    if (lighting.tankRevision !== this.revision || now >= this.nextCheck || detail !== this.detail) {
      this.revision = lighting.tankRevision;
      this.detail = detail;
      this.nextCheck = now + 350;
      this.active = 0;
      for (const [i,a] of this.apertures.entries()) {
        const ray = a.narrow || detail >= 2 ? lighting.shaft(a.p,a.length,a.pipe) : null;
        if (ray) this.active++;
        this.colors.setXYZ(i,...(ray?.color ?? [0,0,0]));
        this.dirs.setXYZ(i,...(ray?.dir ?? [0,-1,0]));
        this.params.setXYZW(i, a.width, ray?.length ?? 0, a.narrow ? -i-1 : i+1, ray?.gain ?? 0);
      }
      this.colors.needsUpdate = this.params.needsUpdate = this.dirs.needsUpdate = true;
    }
    this.mesh.visible = this.active > 0;
  }
}
