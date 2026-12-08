import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function isValidUncompressedP256VapidKey(value: string | undefined): boolean {
  if (!value) return false;
  const cleaned = value.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!/^[A-Za-z0-9\-_]+={0,2}$/.test(cleaned)) return false;
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const buf = Buffer.from(base64, 'base64');
  return buf.length === 65 && buf[0] === 0x04;
}

function resolveVapidKeyOverride(): Record<string, string> | undefined {
  const procVal = process.env.VITE_VAPID_PUBLIC_KEY;
  if (!procVal || isValidUncompressedP256VapidKey(procVal)) {
    return undefined;
  }
  const envLocalPath = path.resolve(__dirname, '.env.local');
  if (!fs.existsSync(envLocalPath)) return undefined;
  const content = fs.readFileSync(envLocalPath, 'utf8');
  const match = content.match(/^\s*VITE_VAPID_PUBLIC_KEY\s*=\s*(.+)\s*$/m);
  const localVal = match?.[1]?.trim().replace(/^['"]|['"]$/g, '').trim();
  if (localVal && isValidUncompressedP256VapidKey(localVal)) {
    return {
      'import.meta.env.VITE_VAPID_PUBLIC_KEY': JSON.stringify(localVal),
    };
  }
  return undefined;
}

export default defineConfig(() => {
  const vapidDefine = resolveVapidKeyOverride();
  return {
    define: vapidDefine,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      ws: process.env.APP_URL?.startsWith('https://') ? {clientPort: 443} : {},
    },
  };
});
