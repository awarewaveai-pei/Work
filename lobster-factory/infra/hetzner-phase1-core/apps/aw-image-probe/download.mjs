const MAX_BYTES = 20 * 1024 * 1024;
export function allowedDownload(url, allowHttp = process.env.PROBE_ALLOW_HTTP === '1') {
  const u = new URL(url);
  const local = allowHttp && u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname);
  if (u.username || u.password || (!local && u.port && u.port !== '443')) throw new Error('image_url_refused');
  const openai = /^oaisdmntpr[a-z0-9]+\.blob\.core\.windows\.net$/.test(u.hostname)
    || u.hostname === 'files.oaiusercontent.com' || u.hostname.endsWith('.oaiusercontent.com');
  if (!(u.protocol === 'https:' && openai) && !local) throw new Error('image_host_refused');
  return u;
}
export async function fetchImage(url) {
  let next = url;
  const signal = AbortSignal.timeout(30_000);
  for (let hop = 0; hop < 4; hop++) {
    const u = allowedDownload(next);
    const res = await fetch(u, { redirect: 'manual', signal });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel();
      const location = res.headers.get('location');
      if (!location) throw new Error('image_redirect_invalid');
      next = new URL(location, u).href;
      continue;
    }
    if (!res.ok) { await res.body?.cancel(); throw new Error(`image_download_http_${res.status}`); }
    if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) { await res.body?.cancel(); throw new Error('image_too_large'); }
    const chunks = [];
    let total = 0;
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > MAX_BYTES) throw new Error('image_too_large');
      chunks.push(chunk);
    }
    return { bytes: Buffer.concat(chunks), contentType: res.headers.get('content-type') || '' };
  }
  throw new Error('image_redirect_limit');
}
