import * as THREE from 'three';
import { hex } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { ROCKER } from './AquaEquip';
import { LIGHT_TUNE, type AquaLighting, type LightRemote } from './AquaLighting';
import { triGeometry, type AquariumRenderer } from './AquariumRenderer';
import { frameBox } from './AquariumStandBuild';
import { EQUIP_TUNE, LIGHT_EMIT_INSET, LIGHT_EMIT_Z } from './AquaEquip';

export class AquaLightingView {
  private readonly switches: { id: string; lever: THREE.Group; locator: THREE.Mesh }[] = [];
  private readonly remotes: { remote: LightRemote; button: THREE.Mesh }[] = [];
  private readonly emitter: THREE.Mesh;
  private glowRevision = -1;
  private readonly guides: THREE.LineSegments;
  private guideKey = '';

  constructor(host: ReturnType<AquariumRenderer['equipHost']>, private readonly lighting: AquaLighting) {
    const rocker = new MeshBuilder(), dot = new MeshBuilder();
    frameBox(rocker, [0, 0, (ROCKER.z0+ROCKER.z1)/2], [1,0,0], [0,1,0], [0,0,1],
      [ROCKER.hx, ROCKER.hy, (ROCKER.z1-ROCKER.z0)/2], () => hex('#dfdbce'), .7);
    frameBox(dot, [0, -.13, ROCKER.z1+.003], [1,0,0], [0,1,0], [0,0,1],
      [.041, .019, .003], () => hex('#4a845d'), .8, f => f === '+z');
    const rockerGeo = triGeometry(rocker.finish()), dotGeo = triGeometry(dot.finish());
    for (const [id, r] of lighting.rockers) {
      const root = new THREE.Group(), lever = new THREE.Group();
      root.position.set(...r.pivot);
      root.rotation.y = r.yaw;
      root.scale.setScalar(r.size);
      const locator = new THREE.Mesh(dotGeo, host.glow);
      lever.add(new THREE.Mesh(rockerGeo, host.solid), locator);
      root.add(lever);
      host.scene.add(root);
      this.switches.push({ id, lever, locator });
    }
    const button = new MeshBuilder();
    frameBox(button, [0,0,-.074], [1,0,0], [0,1,0], [0,0,1],
      [.17,.18,.074], () => hex('#bb6a51'), .75);
    const buttonGeo = triGeometry(button.finish());
    for (const remote of lighting.remotes.values()) {
      const mesh = new THREE.Mesh(buttonGeo, host.solid);
      mesh.rotation.y = Math.atan2(remote.normal[0], remote.normal[2]);
      host.scene.add(mesh);
      this.remotes.push({ remote, button: mesh });
    }
    this.emitter = new THREE.Mesh(new THREE.BufferGeometry(), host.glow);
    this.emitter.visible = false;
    host.scene.add(this.emitter);
    this.guides = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false }));
    this.guides.visible = false;
    this.guides.renderOrder = 20;
    host.scene.add(this.guides);
  }

  showSources(visible: boolean) { this.guides.visible = visible; }

  private updateGuides() {
    const L = this.lighting;
    const key = `${L.revision}:${L.tankPower > .001}`;
    if (!this.guides.visible || key === this.guideKey) return;
    this.guideKey = key;
    const points: number[] = [], colors: number[] = [];
    for (const [, source] of L.sources()) {
      const p = new THREE.Vector3(...source.p), n = new THREE.Vector3(...source.normal);
      const axis = new THREE.Vector3(Math.abs(n.y) > .9 ? 1 : 0, Math.abs(n.y) > .9 ? 0 : 1, 0);
      const u = axis.cross(n).normalize(), v = n.clone().cross(u);
      const color = new THREE.Color(source.power > .001 ? source.color : 0x69727e);
      const line = (a: THREE.Vector3, b: THREE.Vector3) => {
        points.push(a.x,a.y,a.z,b.x,b.y,b.z);
        colors.push(color.r,color.g,color.b,color.r,color.g,color.b);
      };
      const tip = p.clone().addScaledVector(n, source.radius);
      line(p, tip);
      const ring = Array.from({ length: 20 }, (_, i) => {
        const a = i*Math.PI/10;
        return p.clone().addScaledVector(n, source.radius*.5)
          .addScaledVector(u, Math.cos(a)*source.radius*Math.sqrt(.75))
          .addScaledVector(v, Math.sin(a)*source.radius*Math.sqrt(.75));
      });
      for (let i = 0; i < ring.length; i++) {
        line(ring[i], ring[(i+1)%ring.length]);
        if (i%5 === 0) line(p, ring[i]);
      }
      if (source.kind === 'tank') {
        const { lightX:x, lightY:y, lightW } = EQUIP_TUNE;
        const w = lightW - LIGHT_EMIT_INSET*2;
        const ends = [LIGHT_EMIT_Z.z0, LIGHT_EMIT_Z.z1];
        for (const s of [-1, 1]) line(new THREE.Vector3(x+s*w/2,y,ends[0]), new THREE.Vector3(x+s*w/2,y,ends[1]));
        for (const z of ends) line(new THREE.Vector3(x-w/2,y,z), new THREE.Vector3(x+w/2,y,z));
      }
    }
    this.guides.geometry.dispose();
    this.guides.geometry = new THREE.BufferGeometry();
    this.guides.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.guides.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }

  update() {
    const L = this.lighting;
    this.updateGuides();
    for (const { id, lever, locator } of this.switches) {
      lever.rotation.x = L.rockers.get(id)!.ang;
      locator.visible = !L.isOn(id);
    }
    for (const { remote, button } of this.remotes) button.position.set(...remote.p);
    if (this.glowRevision === L.revision) return;
    this.glowRevision = L.revision;
    const color = LIGHT_TUNE.roomColor, strength = LIGHT_TUNE.roomPower;
    const on = L.lamps.filter(l => L.isOn(l.id) && strength > 0);
    this.emitter.visible = on.length > 0;
    if (!on.length) return;
    const mesh = new MeshBuilder(), gain = Math.min(1, strength * 1.7);
    const rgb = [color >> 16 & 255, color >> 8 & 255, color & 255].map(c => Math.round(c * gain));
    for (const l of on) {
      const first = mesh.vertexCount;
      for (const v of l.face) mesh.vertex(...v, ...l.normal, rgb[0], rgb[1], rgb[2], 1, 0);
      mesh.triByNormals(first, first+1, first+2);
      mesh.triByNormals(first, first+2, first+3);
    }
    this.emitter.geometry.dispose();
    this.emitter.geometry = triGeometry(mesh.finish());
  }
}
