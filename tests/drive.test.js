// Corre el código de Apps Script contra un Drive de mentira.
const test = require('node:test'), eq = require('node:assert/strict')
globalThis.crypto ??= require('node:crypto').webcrypto
const Drive = require('../lib/drive.js')
const fake = require('./fake-drive.js')
function world(tops) {
  const w = fake(Drive.script('clave'), tops)
  JSON.parse(w.raw(JSON.stringify({ key: 'clave', op: 'enroll', mine: 'a'.repeat(48), name: 'iPhone' })))
  return { ...w, send: q => JSON.parse(w.raw(JSON.stringify(q))), post: q => JSON.parse(w.raw(JSON.stringify({ key: 'a'.repeat(48), id: 'r1', pdf: 'JVBERi0x', issued: '2027-01-05', ...q }))) }
}
test('Drive: usa las carpetas que ya existen, también con nombres escritos distinto', () => {
  const w = world(), [fr, dj] = w.all
  fr.createFolder('FR-2026-A.B.').createFolder('09.Septiembre 2026'); dj.createFolder('DAL-2025 ').createFolder('DJ 11.2025')
  eq.deepEqual(w.post({ ping: true }), { ok: true, version: 4, folders: ['03.Friseur Rechnung', '02.Dj Rechnung'] })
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
  eq.match(w.post({ key: 'x', ping: true }).error, /permiso/)
  for (const bad of [{ nr: '../FR-2027-0001' }, { nr: 'FR-2027-0001', issued: '2027-13-01' }, { nr: 'FR-2027-0001', pdf: 'PGh0bWw+' }]) eq.match(w.post(bad).error, /incompleta/)
  eq.match(world(['02.Dj Rechnung']).post({ nr: 'FR-2027-0001' }).error, /No encontré/); eq.match(world(['03.Friseur Rechnung', '04.Friseur Rechnung']).post({ nr: 'FR-2027-0001' }).error, /más de una/)
  eq.equal(Drive.valid('https://script.google.com/macros/s/AK_x-1/exec'), true); eq.equal(Drive.valid('https://evil.example/macros/s/a/exec'), false)
})
test('Drive: los datos solo se guardan sobre la última versión, con una copia por día', () => {
  const w = world(), box = 'x'.repeat(60)
  eq.deepEqual(w.post({ op: 'pull', rev: 0 }), { ok: true, rev: 0 }); eq.equal(w.post({ op: 'push', rev: 0, box }).rev, 1)
  eq.deepEqual(w.post({ op: 'push', rev: 0, box }), { ok: true, conflict: true, rev: 1 }); eq.deepEqual(w.post({ op: 'pull', rev: 1 }), { ok: true, rev: 1 }); eq.equal(w.post({ op: 'pull', rev: 0 }).box, box)
  w.post({ op: 'push', rev: 1, box }); eq.equal(w.post({ op: 'push', rev: 2, box }).rev, 3)
  eq.equal(w.paths(w.app()).filter(p => p.startsWith('Copias/datos-')).length, 1); eq.match(w.post({ op: 'push', rev: 3, box: '' }).error, /incompletos/)
})
test('Drive: comprobantes en su carpeta, sin repetir, y solo se leen los de la app', () => {
  const w = world(), q = { op: 'put', id: 'g1', a: 'DJ', d: '2026-12-10', name: 'Laden: 4/5.pdf', type: 'application/pdf', body: Buffer.from('hola').toString('base64') }
  const { file } = w.post(q); eq.equal(w.post(q).file, file); eq.deepEqual(w.paths(w.app()), ['Gastos/Eventos/2026/12/Laden  4 5.pdf'])
  eq.equal(Buffer.from(w.post({ op: 'get', id: 'g1', file }).body, 'base64').toString(), 'hola')
  eq.match(w.post({ op: 'get', id: 'otro', file }).error, /no es de la app/); eq.match(w.post({ ...q, type: 'text/html' }).error, /incompleto/)
  eq.notEqual(w.post({ ...q, body: Buffer.from('otra foto').toString('base64') }).file, file); eq.equal(Buffer.from(w.post({ op: 'get', id: 'g1', file }).body, 'base64').toString(), 'hola', 'otra foto no reemplaza la primera')
})
test('Drive: la planilla lleva fechas y números de verdad y neutraliza fórmulas', () => {
  const w = world(), tabs = [{ name: 'Friseur', money: [2], rows: [['Nr.', '€', 'Datum'], ['=HYPERLINK("x")', 12.5, '2026-12-10']] }, { name: 'DJ-Events', money: [], rows: [['Nr.']] }]
  w.post({ op: 'sheet', year: '2026', rev: 5, tabs }); const r = w.tab('Buchhaltung 2026', 'Friseur')[1]
  eq.equal(r[0], '\'=HYPERLINK("x")'); eq.equal(r[1], 12.5); eq.equal(r[2].getMonth(), 11)
  w.post({ op: 'sheet', year: '2026', rev: 4, tabs: [{ ...tabs[0], rows: [['vieja']], money: [] }] }); eq.equal(w.tab('Buchhaltung 2026', 'Friseur').length, 2)
  w.post({ op: 'sheet', year: '2026', rev: 6, tabs }); eq.equal(w.paths(w.app()).length, 1); eq.equal(w.book('Buchhaltung 2026').tabs.length, 2)
})
test('Drive: cada aparato tiene su clave, el enlace sirve una vez y se puede quitar', () => {
  const w = world(), A = 'a'.repeat(48), B = 'b'.repeat(48), X = 'c'.repeat(48), code = 'd'.repeat(48)
  for (const key of ['clave', B]) eq.match(w.send({ key, op: 'pull', rev: 0 }).error, /permiso/)
  eq.match(w.send({ key: 'clave', op: 'enroll', mine: B }).error, /ya se usó/); eq.ok(w.send({ key: 'clave', op: 'enroll', mine: A }).ok, 'repetir el mismo pedido no falla')
  eq.match(w.send({ key: B, op: 'invite', code }).error, /permiso/); eq.ok(w.send({ key: A, op: 'invite', code }).ok); eq.match(w.send({ key: code, op: 'pull', rev: 0 }).error, /permiso/)
  eq.ok(w.send({ key: code, op: 'enroll', mine: B, name: 'Mac' }).ok); eq.match(w.send({ key: code, op: 'enroll', mine: X }).error, /ya se usó/); eq.ok(w.send({ key: B, op: 'pull', rev: 0 }).ok)
  const { devices } = w.send({ key: A, op: 'devices' }); eq.deepEqual(devices.map(d => [d.name, d.me]), [['iPhone', true], ['Mac', false]]); eq.ok(!JSON.stringify(devices).includes(B))
  eq.ok(w.send({ key: A, op: 'revoke', id: devices[1].id }).ok); eq.match(w.send({ key: B, op: 'pull', rev: 0 }).error, /permiso/); eq.match(w.send({ key: A, op: 'revoke', me: true }).error, /único/)
})
test('Drive: la clave de Gemini queda en Google, con tope por día y sin frenar a los otros aparatos', () => {
  const w = world(), ask = more => w.post({ op: 'gemini', model: 'gemini-x', body: { contents: [] }, ...more })
  eq.match(ask().error, /Falta la clave/); eq.match(w.send({ key: 'x', op: 'gemini', model: 'm', body: {} }).error, /permiso/); eq.match(w.send({ key: 'x', op: 'secret', secret: 'k', model: 'm' }).error, /permiso/)
  w.net.answer = (url, o) => o.headers['x-goog-api-key'] === 'buena' ? { body: { candidates: [] } } : { status: 400, body: { error: {} } }
  eq.equal(w.post({ op: 'secret', secret: 'buena', model: 'gemini-x' }).status, 200); eq.equal(w.post({ op: 'secret', secret: 'mala', model: 'gemini-x' }).status, 400); eq.equal(w.mem.GEMINI, 'buena', 'una clave mala no pisa la buena')
  const r = ask(); eq.deepEqual(r, { ok: true, status: 200, out: { candidates: [] } }); const last = w.net.seen.at(-1); eq.ok(!last.url.includes('buena')); eq.equal(last.held, false); eq.match(last.url, /models\/gemini-x:generateContent$/)
  eq.match(ask({ model: '../x' }).error, /modelo/); w.mem.ASKED = JSON.stringify({ day: new Date().toISOString().slice(0, 10), n: 300 }); const n = w.net.seen.length; eq.match(ask().error, /tope de hoy/); eq.equal(w.net.seen.length, n)
  w.mem.ASKED = JSON.stringify({ day: '2020-01-01', n: 300 }); eq.ok(ask().ok); w.post({ op: 'secret' }); eq.match(ask().error, /Falta la clave/)
  w.net.busy = true; eq.match(w.post({ op: 'pull', rev: 0 }).error, /ocupado/)
})
