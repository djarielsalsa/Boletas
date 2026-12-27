// Corre el código de Apps Script contra un Drive de mentira.
const test = require('node:test'), eq = require('node:assert/strict'), vm = require('node:vm')
globalThis.crypto ??= require('node:crypto').webcrypto
const Drive = require('../lib/drive.js')
const iter = a => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] } }
let ids = 0
class Folder {
  constructor(name) { this.name = name; this.id = 'id' + ++ids; this.dirs = []; this.files = [] }
  getName() { return this.name } getId() { return this.id } isTrashed() { return !!this.trashed }
  getFolders() { return iter(this.dirs) } createFolder(n) { const f = new Folder(n); this.dirs.push(f); return f }
  getFilesByName(n) { return iter(this.files.filter(f => f.name === n)) }
  createFile(b) { const f = { ...b, setDescription(d) { this.d = d }, getDescription() { return this.d } }; this.files.push(f); return f }
}
function world(tops = ['03.Friseur Rechnung', '02.Dj Rechnung ', 'Friseur Rechnung']) {
  const mem = {}, all = tops.map(n => new Folder(n))
  const ctx = {
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => mem[k] ?? null, setProperty: (k, v) => { mem[k] = v } }) },
    DriveApp: { getFolderById: id => all.find(f => f.id === id), searchFolders: q => { const s = /contains "(.+?)"/.exec(q)[1].toLowerCase(); return iter(all.filter(f => f.name.toLowerCase().includes(s))) } },
    Utilities: { base64Decode: s => Buffer.from(s, 'base64'), newBlob: (bytes, type, name) => ({ bytes, type, name }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ s, setMimeType() { return this } }) }
  }
  vm.createContext(ctx); vm.runInContext(Drive.script('clave'), ctx)
  const post = q => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ key: 'clave', id: 'r1', pdf: 'JVBERi0x', issued: '2027-01-05', ...q }) } }).s)
  const paths = (f, at = '') => [...f.files.map(x => at + x.name), ...f.dirs.flatMap(d => paths(d, at + d.name + '/'))]
  return { all, post, paths }
}
test('Drive: usa las carpetas que ya existen, también con nombres escritos distinto', () => {
  const w = world(), [fr, dj] = w.all
  fr.createFolder('FR-2026-A.B.').createFolder('09.Septiembre 2026'); dj.createFolder('DAL-2025 ').createFolder('DJ 11.2025')
  eq.deepEqual(w.post({ ping: true }), { ok: true, folders: ['03.Friseur Rechnung', '02.Dj Rechnung'] })
  eq.deepEqual(w.post({ nr: 'FR-2026-0100', issued: '2026-09-02' }), { ok: true }); eq.deepEqual(w.post({ nr: 'DAL-2025-0009', issued: '2025-11-30' }), { ok: true })
  eq.deepEqual(w.paths(fr), ['FR-2026-A.B./09.Septiembre 2026/FR-2026-0100.pdf']); eq.deepEqual(w.paths(dj), ['DAL-2025 /DJ 11.2025/DAL-2025-0009.pdf'])
})
test('Drive: crea año y mes con el estilo de los anteriores', () => {
  const w = world(), [fr, dj] = w.all
  fr.createFolder('FR-2020-A.B.'); fr.createFolder('FR-2026-A.B.')
  w.post({ nr: 'FR-2027-0001' }); w.post({ nr: 'FR-2027-0002', issued: '2027-03-01' }); w.post({ nr: 'DAL-2027-0001', issued: '2027-12-31' })
  eq.deepEqual(w.paths(fr), ['FR-2027-A.B./01.JANUAR 2027/FR-2027-0001.pdf', 'FR-2027-A.B./03.MÄRZ 2027/FR-2027-0002.pdf']); eq.deepEqual(w.paths(dj), ['DAL-2027/DJ 12.2027/DAL-2027-0001.pdf'])
})
test('Drive: no repite ni reemplaza, y las pruebas van aparte', () => {
  const w = world(), [fr] = w.all
  w.post({ nr: 'FR-2027-0001' }); eq.deepEqual(w.post({ nr: 'FR-2027-0001' }), { ok: true }); eq.deepEqual(w.post({ nr: 'FR-2027-0001', id: 'otra' }), { ok: true, exists: true }); w.post({ nr: 'TEST-FR-2027-0001' })
  eq.deepEqual(w.paths(fr), ['FR-2027/01.JANUAR 2027/FR-2027-0001.pdf', 'TEST (se puede borrar)/FR-2027/01.JANUAR 2027/TEST-FR-2027-0001.pdf'])
})
test('Drive: rechaza clave mala, datos raros y carpeta dudosa', () => {
  const w = world()
  eq.match(w.post({ key: 'x', ping: true }).error, /clave/)
  for (const bad of [{ nr: '../FR-2027-0001' }, { nr: 'FR-2027-0001', issued: '2027-13-01' }, { nr: 'FR-2027-0001', pdf: 'PGh0bWw+' }]) eq.match(w.post(bad).error, /incompleta/)
  eq.match(world(['02.Dj Rechnung']).post({ nr: 'FR-2027-0001' }).error, /No encontré/); eq.match(world(['03.Friseur Rechnung', '04.Friseur Rechnung']).post({ nr: 'FR-2027-0001' }).error, /más de una/)
  eq.equal(Drive.valid('https://script.google.com/macros/s/AK_x-1/exec'), true); eq.equal(Drive.valid('https://evil.example/macros/s/a/exec'), false)
})
