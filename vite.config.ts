import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function pruneRedundantTexturePngs(): Plugin {
  return {
    name: 'prune-redundant-texture-pngs',
    apply: 'build',
    closeBundle() {
      const texRoot = path.resolve(__dirname, 'dist/assets/textures');
      if (!fs.existsSync(texRoot)) return;

      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) {
            const stem = full.slice(0, -4);
            if (fs.existsSync(`${stem}.ktx2`) && fs.existsSync(`${stem}.webp`)) {
              fs.unlinkSync(full);
            }
          }
        }
      };
      walk(texRoot);
    },
  };
}

export default defineConfig({
  plugins: [pruneRedundantTexturePngs()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', 'three-mesh-bvh'],
          postfx: ['postprocessing', 'n8ao'],
        },
      },
    },
  },
});
