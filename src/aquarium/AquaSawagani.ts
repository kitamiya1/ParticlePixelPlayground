// 操作個体の表示設定。個体の色遺伝・身体寸法とは独立している。
export const CRAB_SKINS = {
  legacy: 'クラシック', red: 'リアル・赤褐色型', blue: 'リアル・青灰色型',
} as const;
export type CrabSkin = keyof typeof CRAB_SKINS;
export type RealSkinColor = Exclude<CrabSkin, 'legacy'>;
export function isRealSkin(value: unknown): value is RealSkinColor {
  return value === 'red' || value === 'blue';
}

// 保存した姿勢の形式。操作・欠損用25枠、歩脚47、鉗脚12、顎脚2、胴1。
export const SAWAGANI_POSE_COUNT = 87;
type Skin = Awaited<ReturnType<typeof import('./crabLab/RealSkin').realSkin>>;

// 色違い、抜け殻、遺体で原本を共有する。クラシックだけなら読み込まない。
export class SawaganiSkins {
  real?: Skin;
  private pending?: Promise<Skin>;
  async load() {
    if (this.real) return true;
    try {
      this.pending ??= import('./crabLab/RealSkin').then(m => m.realSkin());
      this.real = await this.pending;
      return true;
    } catch (error) {
      this.pending = undefined;
      console.error('リアルサワガニの読み込みに失敗しました', error);
      return false;
    }
  }
}
