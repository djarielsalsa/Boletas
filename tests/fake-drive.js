// Un Drive de mentira donde corre el código real de Apps Script.
const vm = require('node:vm')
const iter = a => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] } }
module.exports = (code, tops = ['03.Friseur Rechnung', '02.Dj Rechnung ', 'Friseur Rechnung']) => {
  const mem = {}, byId = new Map(), books = new Map()
  const net = { seen: [], held: false, busy: false, answer: () => ({}) }
  let ids = 0
  const node = o => { o.id = 'id' + ++ids; byId.set(o.id, o); return o }
  const blob = (bytes, type, name) => ({ bytes, type, name, getBytes: () => bytes, getContentType: () => type, getDataAsString: () => bytes.toString() })
  class Item {
    getName() { return this.name } getId() { return this.id } isTrashed() { return !!this.trashed } setTrashed(x) { this.trashed = x }
    setDescription(d) { this.d = d } getDescription() { return this.d ?? null } getBlob() { return blob(this.bytes, this.type, this.name) }
    setContent(t) { this.bytes = Buffer.from(t) } moveTo(f) { this.parent = f; f.files.push(this) }
  }
  class Folder extends Item {
    constructor(name) { super(); this.name = name; this.dirs = []; this.files = []; node(this) }
    getFolders() { return iter(this.dirs.filter(f => !f.trashed)) } createFolder(n) { const f = new Folder(n); this.dirs.push(f); return f }
    getFiles() { return iter(this.files.filter(f => !f.trashed)) } getFilesByName(n) { return iter(this.files.filter(f => f.name === n && !f.trashed)) }
    createFile(b, text, type) { const f = node(Object.assign(new Item(), typeof b === 'string' ? { name: b, bytes: Buffer.from(text), type } : { name: b.name, bytes: b.bytes, type: b.type })); this.files.push(f); return f }
  }
  class Tab {
    constructor(name) { this.name = name; this.rows = []; this.max = 1000 }
    setName(n) { this.name = n } getMaxRows() { return this.max } insertRowsAfter(_, n) { this.max += n } clearContents() { this.rows = [] } setFrozenRows() {}
    getRange(r, c, h = 1, w = 1) {
      if (r + h - 1 > this.max) throw Error('fuera de la hoja')
      return { setValues: v => { if (v.length !== h || v.some(x => x.length !== w)) throw Error('medidas'); this.rows = v }, setFontWeight() {}, setNote() {}, setNumberFormat: f => { (this.formats ||= {})[c] = f } }
    }
  }
  const all = tops.map(n => new Folder(n)), get = id => { if (!byId.has(id)) throw Error('no existe'); return byId.get(id) }
  const ctx = {
    LockService: { getScriptLock: () => ({ waitLock() { if (net.busy) throw Error('Lock timeout'); if (net.held) throw Error('bloqueo doble'); net.held = true }, releaseLock() { net.held = false } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => mem[k] ?? null, setProperty: (k, v) => { mem[k] = v }, deleteProperty: k => { delete mem[k] } }) },
    UrlFetchApp: { fetch: (url, o) => { net.seen.push({ url, ...o, held: !!net.held }); const a = net.answer(url, o); return { getResponseCode: () => a.status || 200, getContentText: () => JSON.stringify(a.body || {}) } } },
    DriveApp: { getFolderById: get, getFileById: get, createFolder: n => { const f = new Folder(n); all.push(f); return f }, searchFolders: q => { const s = /contains "(.+?)"/.exec(q)[1].toLowerCase(); return iter(all.filter(f => f.name.toLowerCase().includes(s))) } },
    SpreadsheetApp: { openById: id => books.get(id), create: n => { const f = node(Object.assign(new Item(), { name: n, bytes: Buffer.alloc(0) })), tabs = [new Tab('Hoja 1')], b = { tabs, getId: () => f.id, getSheets: () => tabs, getSheetByName: x => tabs.find(t => t.name === x) || null, insertSheet: x => { const t = new Tab(x); tabs.push(t); return t }, setSpreadsheetLocale() {}, setSpreadsheetTimeZone() {} }; books.set(f.id, b); f.book = b; return b } },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, computeDigest: (a, s) => [...require('node:crypto').createHash(a).update(s).digest()], base64Decode: s => Buffer.from(s, 'base64'), base64Encode: b => Buffer.from(b).toString('base64'), newBlob: blob, formatDate: (d, z, f) => d.toISOString().slice(0, 10) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ s, setMimeType() { return this } }) }
  }
  vm.createContext(ctx); vm.runInContext(code, ctx)
  const paths = (f, at = '') => [...f.files.filter(x => !x.trashed).map(x => at + x.name), ...f.dirs.flatMap(d => paths(d, at + d.name + '/'))]
  const raw = body => ctx.doPost({ postData: { contents: body } }).s
  const app = () => all.find(f => f.name === 'Buchhaltung App'), book = n => app().files.find(f => f.name === n)?.book
  return { net, mem, all, raw, paths, app, book, tab: (n, t) => book(n).tabs.find(x => x.name === t).rows }
}
