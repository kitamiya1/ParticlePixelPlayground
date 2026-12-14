import type * as THREE from 'three';
import { DEFAULT_SETTINGS } from '../settings';

// 水槽探検の初期設定。標本室の材質比較でも同じ後処理を通す。
export const aquariumPost = {
  palette: 'aquarium55',
  dither: 0.4,
  outline: 0.75,
  outlineThresh: 0.35,
  outlineDarken: 0.55,
  ditherMatrix: DEFAULT_SETTINGS.ditherMatrix,
  colorLevels: DEFAULT_SETTINGS.colorLevels,
};
export function aquariumPixelScale() {
  return Math.min(window.innerWidth, window.innerHeight) < 600 ? 2 : 3;
}

// PixelPipeline が受け取る色は表示用 RGB。標準材質も画面と中間ターゲットで同じ変換を1回だけ行う。
export function displayColor(material:THREE.MeshStandardMaterial){
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',
      'gl_FragColor = sRGBTransferOETF(gl_FragColor);');
  };
}
