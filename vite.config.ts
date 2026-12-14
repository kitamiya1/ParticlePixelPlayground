import { fileURLToPath } from 'node:url';
import { householdAssets } from './householdAssets.mjs';
import { defineConfig } from 'vite';

// ブラウザ版は浮き島・水槽探検・観察窓とモデルの比較ページ・生き物の模型の比較（model-lab）・カニの比較（crab-lab）
// `vite build --mode app`（npm run build:app）はアプリ版（Tauri）用：ゲームの aquarium.html だけを dist-app/ へ出す
export default defineConfig(({ mode }) => {
  const app = mode === 'app';
  const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));
  return {
    base: './',
    plugins: [householdAssets()],
    server: { port: 5173, open: false, strictPort: true },
    // Tauri の CLI が出す環境変数（TAURI_ENV_*）を import.meta.env から読めるようにする
    envPrefix: ['VITE_', 'TAURI_ENV_'],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1200,
      outDir: app ? 'dist-app' : 'dist',
      rollupOptions: {
        input: app ? { aquarium: page('./aquarium.html') } : {
          modelLab: page('./model-lab.html'),
          soundLab: page('./sound-lab.html'),
          main: page('./index.html'), aquarium: page('./aquarium.html'), meshUi: page('./mesh-ui.html'),
          atlas: page('./atlas.html'), pcTank: page('./pc-tank.html'), crabLab: page('./crab-lab.html'),
        },
      },
    },
  };
});
