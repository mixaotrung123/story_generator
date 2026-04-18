import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'

function imageStoragePlugin() {
  return {
    name: 'image-storage',
    configureServer(server) {

      // ── 1. Lưu base64 thành file ──────────────────────────────────────────
      server.middlewares.use('/api/save-image', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
          try {
            const { base64, mimeType, pageIndex, storyId } = JSON.parse(body);
            const imagesDir = path.join(process.cwd(), 'public', 'story-images');
            if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
            const ext = (mimeType || '').includes('png') ? 'png' : 'jpg';
            const filename = `story-${storyId}-page-${pageIndex}.${ext}`;
            fs.writeFileSync(path.join(imagesDir, filename), Buffer.from(base64, 'base64'));
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ url: `/story-images/${filename}` }));
          } catch (err) {
            console.error('[save-image]', err.message);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err.message }));
          }
        });
      });

      // ── 2. Server fetch URL → lưu file (dùng Node native fetch, tự follow redirect) ──
      server.middlewares.use('/api/fetch-and-save', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', async () => {
          try {
            const { imageUrl, pageIndex, storyId } = JSON.parse(body);
            console.log(`[fetch-and-save] page ${pageIndex}: ${imageUrl.substring(0, 80)}...`);

            // Retry tối đa 4 lần khi bị 429 với backoff
            let buffer = null;
            const delays = [0, 5000, 10000, 15000];
            for (let attempt = 0; attempt < delays.length; attempt++) {
              if (delays[attempt] > 0) {
                console.log(`[fetch-and-save] page ${pageIndex}: waiting ${delays[attempt] / 1000}s before retry ${attempt}...`);
                await new Promise(r => setTimeout(r, delays[attempt]));
              }

              // Node 18+ native fetch — tự xử lý redirect, SSL, CORS
              const imgRes = await fetch(imageUrl, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                  'Accept': 'image/webp,image/jpeg,image/*,*/*;q=0.8',
                },
                redirect: 'follow',
                signal: AbortSignal.timeout(60000), // 60s timeout
              });

              if (imgRes.status === 429) {
                console.warn(`[fetch-and-save] page ${pageIndex}: 429 on attempt ${attempt + 1}`);
                continue; // retry
              }
              if (!imgRes.ok) {
                throw new Error(`HTTP ${imgRes.status} from image source`);
              }

              const arrayBuf = await imgRes.arrayBuffer();
              buffer = Buffer.from(arrayBuf);
              console.log(`[fetch-and-save] page ${pageIndex}: OK, ${buffer.length} bytes`);
              break;
            }

            if (!buffer) throw new Error('All retry attempts failed (429)');

            const imagesDir = path.join(process.cwd(), 'public', 'story-images');
            if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });
            const filename = `story-${storyId}-page-${pageIndex}.jpg`;
            fs.writeFileSync(path.join(imagesDir, filename), buffer);

            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ url: `/story-images/${filename}` }));
          } catch (err) {
            console.error('[fetch-and-save] Error:', err.message);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err.message }));
          }
        });
      });

      // ── 3. Xóa ảnh cũ ─────────────────────────────────────────────────────
      server.middlewares.use('/api/clear-images', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        try {
          const imagesDir = path.join(process.cwd(), 'public', 'story-images');
          if (fs.existsSync(imagesDir)) {
            fs.readdirSync(imagesDir).forEach(f => fs.unlinkSync(path.join(imagesDir, f)));
          }
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err.message }));
        }
      });
    }
  };
}

export default defineConfig({
  base: '/story_generator/',
  plugins: [react(), imageStoragePlugin()],
})
