// Vercel Serverless Function: 구글 드라이브에 보관된 낭독 녹음을 앱에서 재생할 수 있게 전달
// GET /api/audio?id=<드라이브 파일 번호>   (링크가 있는 모든 사용자에게 공개된 소리 파일만)
import { Readable } from 'node:stream';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  const id = String((req.query && req.query.id) || '');
  if (!/^[\w-]{20,80}$/.test(id)) return res.status(400).json({ ok: false, message: '파일 번호가 올바르지 않습니다.' });
  try {
    const r = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, { redirect: 'follow' });
    const type = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const isAudio = type.startsWith('audio/') || type === 'video/webm' || type === 'video/mp4';
    if (!r.ok || !r.body || !isAudio) {
      if (r.body) await r.body.cancel().catch(() => {});
      return res.status(404).json({ ok: false, message: '드라이브에서 녹음을 찾지 못했습니다.' });
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    const stream = Readable.fromWeb(r.body);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch {
    if (!res.headersSent) res.status(502).json({ ok: false, message: '드라이브에 연결하지 못했습니다.' });
  }
}
