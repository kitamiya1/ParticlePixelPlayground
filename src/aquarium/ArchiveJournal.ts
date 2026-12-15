import { decodeSaveFile, encodeSaveFile, validateSave, type SaveContext, type SaveData } from './AquaSave';
import type { CrabBody, CrabRec } from './AquaLineage';
import type { CrabSkin } from './AquaSawagani';
import { freshState, validState } from './ArchiveMap';

export interface Visitor {
  body: CrabBody;
  record: CrabRec;
  skin: CrabSkin;
  created: number;
}
export interface ArchivePort {
  visitor: Visitor;
  persistent: boolean;
  previous: string|null;
  commit: (raw:string,complete:boolean)=>boolean;
  arrived?:(gate?:number)=>void;
  leave?: ()=>boolean;
  warning?:string;
}
export type PortalFrame = HTMLIFrameElement & { archivePort?:ArchivePort };

// 本編とは別の記録。ホストから受け取るのは入場時の個体の写しのみ。
// 既存の検証器を通し、破損、新しい版、別タブとの競合では書き込みを止める。
export class ArchiveJournal {
  state = freshState();
  note = '';
  private blocked=false;
  constructor(readonly port=(window.frameElement as PortalFrame|null)?.archivePort){
    if(!port?.persistent)this.note=port?'一時記録':'体験版・保存なし';
  }
  read(ctx:SaveContext){
    if(this.port?.previous==null)return;
    try {
      const v=JSON.parse(this.port.previous);
      const load=validateSave(decodeSaveFile(v.world),ctx);
      if(v.version===1 && validState(v.state) && load.ok && !load.warnings.length){
        this.state=v.state;
        return load.data;
      }
    } catch { /* 以前の記録は残す */ }
    this.blocked=true;
    this.port.warning=this.note='読み込めない記録を保護中・保存停止';
  }
  save(gather:()=>SaveData){
    if(!this.port||this.blocked)return;
    try {
      const world=encodeSaveFile(gather());
      const raw=JSON.stringify({version:1,state:this.state,world});
      if(this.port.commit(raw,this.state.awake===15))return;
      this.note='別画面の記録を保護中・保存停止';
    } catch { this.note='書き込み失敗・保存停止'; }
    this.port.warning=this.note;
    this.blocked=true;
  }
}
