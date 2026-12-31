/* Screenshots in task descriptions (Dec 30, 2026).
   POST /api/task-image   (admins) body = the image (PNG, JPEG, GIF or WebP, up to 8 MB) → { url: '/api/task-image/<id>' }
   GET  /api/task-image/<id> (admins) → the image.
   Kept in R2 (the BACKUPS bucket) under task-images/. A description stores only <img src="/api/task-image/<id>">. */
const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const MAX = 8 * 1024 * 1024;
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export const TASK_IMAGE_SRC = /^\/api\/task-image\/[A-Za-z0-9_-]{8,80}$/;

/* The first bytes must really be that kind of image. */
function sniff(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}

export async function taskImageRoute(env, request, url, user) {
  if (!user || user.role !== 'admin') return json({ ok: false, error: 'Admins only.' }, 403);
  if (!env.BACKUPS) return json({ ok: false, error: 'Picture storage is not set up on this site.' }, 501);
  if (request.method === 'POST' && url.pathname === '/api/task-image') {
    const len = Number(request.headers.get('content-length') || 0);
    if (len > MAX) return json({ ok: false, error: 'That picture is larger than 8 MB.' }, 413);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!bytes.length) return json({ ok: false, error: 'No picture was sent.' }, 400);
    if (bytes.length > MAX) return json({ ok: false, error: 'That picture is larger than 8 MB.' }, 413);
    const type = sniff(bytes);
    if (!type || !TYPES[type]) return json({ ok: false, error: 'Paste a PNG, JPEG, GIF or WebP picture.' }, 415);
    const id = 'TI-' + crypto.randomUUID().replace(/-/g, '');
    await env.BACKUPS.put('task-images/' + id, bytes, { httpMetadata: { contentType: type }, customMetadata: { by: String(user.email || user.name || ''), at: new Date().toISOString() } });
    return json({ ok: true, url: '/api/task-image/' + id });
  }
  const m = url.pathname.match(/^\/api\/task-image\/([A-Za-z0-9_-]{8,80})$/);
  if (request.method === 'GET' && m) {
    const obj = await env.BACKUPS.get('task-images/' + m[1]);
    if (!obj) return new Response('Not found', { status: 404 });
    const type = (obj.httpMetadata && obj.httpMetadata.contentType) || 'application/octet-stream';
    return new Response(obj.body, { headers: { 'content-type': TYPES[type] ? type : 'application/octet-stream', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
  }
  return json({ ok: false, error: 'Not found.' }, 404);
}
