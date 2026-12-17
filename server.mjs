import http from 'node:http';
import { URL } from 'node:url';

const PORT = Number(process.env.PORT || 8787);
const BASE = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
const UA = 'ReChord-UltraStream/0.1 (Internet Archive metadata/search client)';
const cache = new Map();

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify(body));
}
function clean(s) { return String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim(); }
async function getJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Upstream HTTP ${r.status}`);
  return r.json();
}
function audioFiles(meta) {
  const files = (meta.files || []).filter(f => {
    const n = String(f.name || '').toLowerCase();
    return !f.source?.includes('metadata') && !f.name?.endsWith('_files.xml') &&
      /\.(flac|wav|aiff|alac|m4a|ogg|opus|mp3)$/i.test(n) && !f.name?.includes('__ia_thumb');
  });
  const rank = f => {
    const n = String(f.name).toLowerCase();
    if (n.endsWith('.flac')) return 0;
    if (/\.(wav|aiff|alac)$/.test(n)) return 1;
    if (/\.(m4a|ogg|opus)$/.test(n)) return 2;
    return 3;
  };
  return files.sort((a,b) => rank(a)-rank(b));
}
async function item(id) {
  if (cache.has(id)) return cache.get(id);
  const meta = await getJson(`https://archive.org/metadata/${encodeURIComponent(id)}`);
  const files = audioFiles(meta);
  const record = { meta, files };
  cache.set(id, record);
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return record;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-allow-headers': 'content-type' }); return res.end(); }
    if (u.pathname === '/manifest.json') return json(res, 200, {
      id: 'rechord-ultrastream-internet-archive', name: 'ReChord UltraStream · Internet Archive', version: '0.1.1',
      resources: ['search', 'stream'], allowDownloads: 0, searchMetadata: true,
      settings: [{ key: 'quality', default: 'best', options: [
        { value: 'best', label: 'Best available (lossless preferred)' },
        { value: 'lossy', label: 'Smaller files (lossy)' }
      ] }]
    });
    if (u.pathname === '/search') {
      const q = clean(u.searchParams.get('q'));
      if (!q) return json(res, 200, { tracks: [] });
      const title = clean(u.searchParams.get('title'));
      const artist = clean(u.searchParams.get('artist'));
      const term = [title || q, artist].filter(Boolean).join(' ');
      const query = `(${term.split(/\s+/).map(x => `(${x.replace(/[()+\-!^"~*?:\\]/g, ' ')})`).join(' AND ')}) AND mediatype:audio`;
      const api = new URL('https://archive.org/advancedsearch.php');
      api.searchParams.set('q', query);
      api.searchParams.set('fl[]', 'identifier,title,creator,collection,date');
      api.searchParams.set('rows', '30'); api.searchParams.set('page', '1'); api.searchParams.set('output', 'json');
      const data = await getJson(api);
      const docs = data.response?.docs || [];
      const tracks = [];
      for (const d of docs.slice(0, 20)) {
        try {
          const { meta, files } = await item(d.identifier);
          if (!files.length) continue;
          const f = files[0];
          const titleText = clean(meta.metadata?.title || d.title || d.identifier);
          const creator = meta.metadata?.creator || meta.metadata?.artist || d.creator || 'Unknown artist';
          const artistText = Array.isArray(creator) ? creator.join(', ') : clean(creator);
          const ext = String(f.name).split('.').pop().toLowerCase();
          const size = Number(f.size || 0);
          tracks.push({ id: d.identifier, title: titleText, artist: artistText, album: clean(meta.metadata?.album || ''),
            format: ext, audioQuality: ext === 'flac' || ext === 'wav' || ext === 'aiff' ? 'Lossless (file format)' : 'Lossy or source-dependent',
            artworkURL: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
            duration: Number(meta.metadata?.runtime || 0) || undefined });
        } catch { /* skip records whose metadata is unavailable */ }
      }
      return json(res, 200, { tracks });
    }
    if (u.pathname.startsWith('/stream/')) {
      const id = decodeURIComponent(u.pathname.slice('/stream/'.length));
      if (!/^[A-Za-z0-9._-]{1,160}$/.test(id)) return json(res, 400, { error: 'Invalid archive identifier' });
      const { files } = await item(id);
      const lossy = u.searchParams.get('quality') === 'lossy';
      const file = lossy ? [...files].reverse().find(f => /\.(mp3|ogg|opus|m4a)$/i.test(f.name)) || files[0] : files[0];
      if (!file) return json(res, 404, { error: 'No supported audio file in this public archive item' });
      const url = `https://archive.org/download/${encodeURIComponent(id)}/${file.name.split('/').map(encodeURIComponent).join('/')}`;
      const ext = String(file.name).split('.').pop().toLowerCase();
      const losslessContainer = ['flac', 'wav', 'aiff', 'alac'].includes(ext);
      return json(res, 200, {
        url,
        format: ext,
        container: ext,
        ...(ext === 'flac' ? { codec: 'flac' } : {}),
        quality: losslessContainer ? 'Lossless file format (source not independently verified)' : 'Source-dependent / lossy',
        encrypted: false
      });
    }
    return json(res, 404, { error: 'Not found' });
  } catch (e) { return json(res, 502, { error: 'Upstream request failed', detail: String(e.message || e) }); }
});
server.listen(PORT, () => console.log(`UltraStream listening on ${PORT}`));
