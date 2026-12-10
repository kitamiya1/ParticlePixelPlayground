import * as THREE from 'three';
import { TANK_DETAIL_CELL, TANK_DETAIL_SIZE, type AquaLighting, type PanelGrid } from './AquaLighting';
import type { V3 } from './AquaField';

const PARAMS = 8;

export function tankLightUniforms() {
  return {
    uTankParams: { value: null as THREE.DataTexture | null },
    uTankCount: { value: 0 },
    uTankScatter: { value: null as THREE.Data3DTexture | null },
    uTankDetail: { value: null as THREE.Data3DTexture | null },
    uTankSlots: { value: new THREE.Vector2(1,1) },
    uTankDetailCell: { value: TANK_DETAIL_CELL },
    uTankDetailSize: { value: new THREE.Vector3(...TANK_DETAIL_SIZE) },
  };
}

export function sharedTankLights(u: Record<string,THREE.IUniform>) {
  return { uTankParams: u.uTankParams, uTankCount: u.uTankCount, uTankScatter: u.uTankScatter,
    uTankDetail: u.uTankDetail, uTankSlots: u.uTankSlots, uTankDetailCell: u.uTankDetailCell, uTankDetailSize: u.uTankDetailSize };
}

/** The room and nearby shadow grids keep their original resolution per light.
 * Pack cells along all three axes so the number of fixtures does not set a shader uniform limit. */
export class AquaTankLightTextures {
  private revision = -1;
  private readonly slots = new Map<PanelGrid,number>();
  private previous: PanelGrid[] = [];
  private coarse: (Uint8Array | undefined)[] = [];
  private detail: (Uint8Array | undefined)[] = [];
  private tiles: V3 = [0,0,0];

  constructor(private readonly uniforms: ReturnType<typeof tankLightUniforms>, private readonly limit: number,
    private readonly maxRows: number) {}

  private atlas(old: THREE.Data3DTexture | null, tile: V3) {
    old?.dispose();
    const [x,y,z] = tile.map((v,i) => v*this.tiles[i]) as V3;
    const texture = new THREE.Data3DTexture(new Uint8Array(x*y*z*2),x,y,z);
    texture.format = THREE.RGFormat;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  private copy(texture: THREE.Data3DTexture, grid: V3, slot: number, source?: Uint8Array) {
    const [nx,ny,nz] = grid, [columns,rows] = this.tiles;
    const ox = (slot%columns)*nx, oy = (Math.floor(slot/columns)%rows)*ny, oz = Math.floor(slot/(columns*rows))*nz;
    const {width,height} = texture.image;
    const data = texture.image.data as Uint8Array;
    for (let z=0; z<nz; z++) for (let y=0; y<ny; y++) {
      const dst = (((oz+z)*height+oy+y)*width+ox)*2, src = (z*ny+y)*nx*2;
      if (source) data.set(source.subarray(src,src+nx*2),dst);
      else data.fill(0,dst,dst+nx*2);
    }
    texture.needsUpdate = true;
  }

  update(lighting: AquaLighting) {
    const u = this.uniforms;
    if (lighting.tankRevision !== this.revision) {
      this.revision = lighting.tankRevision;
      const max = lighting.size.map((size,i) => Math.max(1,Math.floor(this.limit/Math.max(size,TANK_DETAIL_SIZE[i]))));
      const grids = Array.from(lighting.panelGrids,b => b.grid).slice(0,max[0]*max[1]*max[2]);
      const n = Math.max(1,grids.length);
      const columns = Math.min(n,max[0]), rows = Math.min(Math.ceil(n/columns),max[1]);
      const layers = Math.ceil(n/(rows*columns));
      if (this.tiles[0] !== columns || this.tiles[1] !== rows || this.tiles[2] !== layers) {
        this.tiles = [columns,rows,layers];
        u.uTankSlots.value.set(columns,rows);
        u.uTankScatter.value = this.atlas(u.uTankScatter.value,lighting.size);
        u.uTankDetail.value = this.atlas(u.uTankDetail.value,TANK_DETAIL_SIZE);
        this.previous = [];
      }
      this.slots.clear();
      for (const [i,g] of grids.entries()) {
        this.slots.set(g,i);
        if (g !== this.previous[i] || g.coarse !== this.coarse[i]) this.copy(u.uTankScatter.value!,lighting.size,i,g.coarse);
        if (g !== this.previous[i] || g.detail !== this.detail[i]) this.copy(u.uTankDetail.value!,TANK_DETAIL_SIZE,i,g.detail);
      }
      this.previous = grids;
      this.coarse = grids.map(g => g.coarse);
      this.detail = grids.map(g => g.detail);
    }

    const active = lighting.panels.filter(b => this.slots.has(b.grid) && (b.grid.detail || b.grid.coarse)).slice(0,this.maxRows);
    u.uTankCount.value = active.length;
    const rows = Math.max(1,active.length);
    if (!u.uTankParams.value || u.uTankParams.value.image.height < rows) {
      u.uTankParams.value?.dispose();
      u.uTankParams.value = new THREE.DataTexture(new Float32Array(PARAMS*rows*4),PARAMS,rows,THREE.RGBAFormat,THREE.FloatType);
      u.uTankParams.value.needsUpdate = true;
    }
    const texture = u.uTankParams.value, data = texture.image.data as Float32Array;
    let changed = false;
    for (const [i,{panel:p,grid:g}] of active.entries()) {
      const f = p.face;
      const values = [
        ...f.centre,p.radius*p.radius, ...f.x,f.width, ...f.up,p.range*p.range, ...f.z,f.depth,
        ...p.up,p.decay, p.rgb[0]*p.power,p.rgb[1]*p.power,p.rgb[2]*p.power,this.slots.get(g)!,
        ...g.detailMin,g.detail ? 1 : 0,
        p.slopeX,p.slopeZ,p.outer,p.inner,
      ];
      const offset = i*PARAMS*4;
      for (const [k,value] of values.entries()) {
        const rounded = Math.fround(value);
        if (data[offset+k] === rounded) continue;
        data[offset+k] = rounded;
        changed = true;
      }
    }
    if (changed) texture.needsUpdate = true;
  }
}
