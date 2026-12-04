// Native core/image blocks keep non-Kadence WordPress sites editable.
const escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function coreImageBlocks(media, title = '') {
  return media.map(m => {
    if (!Number.isInteger(m.media_id) || m.media_id <= 0 || new URL(m.url).protocol !== 'https:') throw Error('media_block_invalid');
    const alt = m.alt_html === undefined ? escape(title) : m.alt_html;
    if (typeof alt !== 'string' || /["<>\r\n]/.test(alt)) throw Error('media_alt_invalid');
    const attrs = JSON.stringify({ id: m.media_id, sizeSlug: 'full', linkDestination: 'none' });
    return `<!-- wp:image ${attrs} -->\n<figure class="wp-block-image size-full"><img src="${escape(m.url)}" alt="${alt}" class="wp-image-${m.media_id}"/></figure>\n<!-- /wp:image -->`;
  }).join('\n\n');
}

// Only replace the exact trailing wrapper produced by this MCP, preserving the author's body.
export function replaceOwnedImageTail(content, media, title = '') {
  const marker = '<!-- wp:kadence/rowlayout ';
  const start = content.lastIndexOf(marker);
  if (start < 0) return { changed: false, content };
  const tail = content.slice(start);
  const ids = [...tail.matchAll(/class="[^"]*\bwp-image-(\d+)\b[^\"]*"/g)].map(m => Number(m[1]));
  const expected = media.map(m => m.media_id);
  if (!tail.trimEnd().endsWith('<!-- /wp:kadence/rowlayout -->') || ids.length !== expected.length || ids.some((id, i) => id !== expected[i])) throw Error('owned_image_tail_mismatch');
  const comments = [...tail.matchAll(/<!--[\s\S]*?-->/g)].map(m => m[0]);
  const withoutComments = tail.replace(/<!--[\s\S]*?-->/g, '');
  if (comments.some(c => !/^<!-- \/?wp:kadence\/(rowlayout|column|image)(?: | -->)/.test(c)) || withoutComments.replace(/<[^>]*>/g, '').trim()) throw Error('owned_image_tail_modified');
  const tags = [...withoutComments.matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
  if (tags.length !== media.length) throw Error('owned_image_tail_mismatch');
  const preserved = media.map((m, i) => {
    const src = /\bsrc="([^"]*)"/.exec(tags[i])?.[1];
    if (src !== escape(m.url)) throw Error('owned_image_tail_mismatch');
    return { ...m, alt_html: /\balt="([^"]*)"/.exec(tags[i])?.[1] || '' };
  });
  return { changed: true, content: content.slice(0, start) + coreImageBlocks(preserved, title) };
}
