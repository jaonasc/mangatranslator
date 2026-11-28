const fs = require('fs');

// No process-wide story buffer: reconstruct only from this chapter's preceding outputs.
function buildChapterContext(chapter, currentFile, language, enabled = true) {
  if (!enabled || !chapter || !Array.isArray(chapter.files)) return [];
  const index = chapter.files.indexOf(currentFile);
  if (index <= 0) return [];
  const pairs = [];
  for (const file of chapter.files.slice(Math.max(0, index - 2), index)) {
    const page = chapter.pages?.[file];
    if (!page?.output || !['concluída', 'revisada'].includes(page.status)) continue;
    try {
      const metadataPath = page.output + '.review.json';
      if (fs.statSync(metadataPath).size > 8 * 1024 * 1024) continue;
      const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
      const regions = metadata.regions, order = metadata.reading_order;
      if (metadata.source_language !== language || !Array.isArray(regions) || !Array.isArray(order) ||
          order.length !== regions.length || new Set(order).size !== order.length ||
          order.some(i => !Number.isInteger(i) || i < 0 || i >= regions.length)) continue;
      for (const i of order) {
        const r = regions[i];
        if (!r || r.overflow || r.reasons?.length || typeof r.original_text !== 'string' || typeof r.text !== 'string') continue;
        const original = r.original_text.trim(), translation = r.text.trim();
        if (!original || !translation) continue;
        const pair = {original, translation};
        if (Buffer.byteLength(JSON.stringify([pair]), 'utf8') > 1600) continue;
        pairs.push(pair);
        while (pairs.length > 8 || Buffer.byteLength(JSON.stringify(pairs), 'utf8') > 1600) pairs.shift();
      }
    } catch { /* Missing, legacy or damaged metadata is not evidence for another page. */ }
  }
  return pairs;
}
module.exports = {buildChapterContext};
