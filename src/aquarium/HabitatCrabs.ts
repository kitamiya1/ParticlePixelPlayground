import type { PlayBody, PlayId } from './crabLab/Playable';
import type { SaveData } from './AquaSave';

/** 読むのは訪ねた水槽の種だけ。同種の写真を共有し、姿勢と固有動作は個体ごとに作る。 */
export class HabitatCrabs {
  private readonly factories=new Map<PlayId,()=>PlayBody>();
  private readonly loading=new Map<PlayId,Promise<void>>();
  load(id:PlayId) {
    let task=this.loading.get(id);
    if (!task) {
      task=import('./crabLab/Playable').then(m=>m.speciesFactory(id))
        .then(factory=>{this.factories.set(id,factory);})
        .catch(error=>{this.loading.delete(id);throw error;});
      this.loading.set(id,task);
    }
    return task;
  }
  async restore(d:SaveData) {
    const ids=[...d.lineage.crabs.map(c=>c.species),...d.player.growth.sheds.map(s=>s.pose?.species),
      ...(d.lineage.corpses??[]).map(c=>c.remnant?.species),...(d.lineage.dead??[]).filter(c=>d.lineage.eggs?.some(e=>e.parent===c.id)).map(c=>c.species)];
    for(const id of new Set(ids)) if(id) await this.load(id);
  }
  make=(id:PlayId)=>this.factories.get(id)!();
}
