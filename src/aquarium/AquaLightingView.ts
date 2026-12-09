import * as THREE from 'three';
import { hex } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { ROCKER } from './AquaEquip';
import { LIGHT_TUNE, type AquaLighting, type LightRemote } from './AquaLighting';
import { triGeometry, type AquariumRenderer } from './AquariumRenderer';
import { frameBox } from './AquariumStandBuild';

export class AquaLightingView {
  private readonly switches: { id: string; lever: THREE.Group; locator: THREE.Mesh }[] = [];
  private readonly remotes: { remote: LightRemote; button: THREE.Mesh }[] = [];
  private readonly emitter: THREE.Mesh;
  private glowRevision = -1;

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
  }

  update() {
    const L = this.lighting;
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
