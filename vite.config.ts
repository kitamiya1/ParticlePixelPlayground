import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { householdAssets } from './householdAssets.mjs';
import { defineConfig } from 'vite';

// ブラウザ版は浮き島・水槽探検・観察窓とモデルの比較ページ・生き物の模型の比較（model-lab）・カニの比較（crab-lab）
// `vite build --mode app`（npm run build:app）はアプリ版（Tauri）用：ゲームの aquarium.html だけを dist-app/ へ出す
export default defineConfig(({ mode }) => {
  const app = mode === 'app';
  const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));
  return {
    base: './',
    plugins: [householdAssets(), {
      name: 'asset-library',
      transformIndexHtml(html, ctx) {
        if (!ctx.filename.endsWith('asset-library.html')) return;
        // 公開用は HEAD のみ。フォルダ指定や非公開索引を渡さない。
        const data = execFileSync(process.platform === 'win32' ? 'python' : 'python3',
          ['-I', '-B', '-X', 'utf8', page('./docs/aquarium/tools/asset_library.py'), 'web'],
          { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
        return html.replace('/*DATA*/null', () => data.trim());
      },
    }],
    server: {
      port: 5173, open: false, strictPort: true,
      // Vite 8 の既定の拒否対象を維持。原本と検証フォルダも配信しない。
      fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
        '**/.git/**', '**/原本素材_backup_local/**', '**/試し/原本素材*/**'] },
      watch: { ignored: ['**/原本素材_backup_local/**'] },
    },
    // Tauri の CLI が出す環境変数（TAURI_ENV_*）を import.meta.env から読めるようにする
    envPrefix: ['VITE_', 'TAURI_ENV_'],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1200,
      outDir: app ? 'dist-app' : 'dist',
      rollupOptions: {
        input: app ? { aquarium: page('./aquarium.html') } : {
          modelLab: page('./model-lab.html'),
          assetLibrary: page('./asset-library.html'),
          soundLab: page('./sound-lab.html'),
          main: page('./index.html'), aquarium: page('./aquarium.html'), meshUi: page('./mesh-ui.html'),
          atlas: page('./atlas.html'), pcTank: page('./pc-tank.html'), crabLab: page('./crab-lab.html'),
        },
      },
    },
  };
});
