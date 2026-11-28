const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class CorrectionStore {
  constructor(file) { this.file = file; }
  read() {
    try {
      const entries = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Array.isArray(entries) ? entries.filter(e => e && typeof e.original === 'string' && typeof e.text === 'string') : [];
    } catch { return []; }
  }
  write(entries) {
    fs.mkdirSync(path.dirname(this.file), {recursive:true});
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(entries, null, 2));
    fs.renameSync(this.file + '.tmp', this.file);
  }
  list(book) { return this.read().filter(e => e.book === book); }
  forJob(book, language) {
    return Object.fromEntries(this.list(book).filter(e => e.language === language).map(e => [e.original, e.text]));
  }
  learn(book, language, before, after) {
    if (!['en','ja','ko','zh'].includes(language)) return;
    const entries = this.read();
    for (let i=0; i<before.length; i++) {
      const original = before[i].original_text?.trim(), text = after[i]?.text?.trim();
      if (!original || !text || text.length > 10000 || text === before[i].text?.trim()) continue;
      const prior = entries.find(e => e.book === book && e.language === language && e.original === original);
      if (prior) { prior.text = text; prior.updated = Date.now(); }
      else entries.push({id:crypto.randomUUID(), book, language, original, text, updated:Date.now()});
    }
    this.write(entries);
  }
  edit(book, id, text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 10000) throw Error('Tradução inválida.');
    const entries=this.read(), entry=entries.find(e=>e.book===book && e.id===id);
    if (!entry) throw Error('Correção não encontrada.');
    entry.text=text.trim();entry.updated=Date.now();this.write(entries);
  }
  remove(book,id) { this.write(this.read().filter(e=>e.book!==book || e.id!==id)); }
}
module.exports = {CorrectionStore};
