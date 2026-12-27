const test = require('node:test'), eq = require('node:assert/strict')
const C = require('../lib/core.js'), S = require('../lib/sync.js')
const clone = structuredClone, ev = (at, text) => ({ at, text })
const base = () => { const d = { entries: [], drafts: [], events: [ev('1', 'a')], settings: { start: {}, cash: { Friseur: 0, DJ: 0 }, target: 1 } }; C.issue(d, sale('a')); return d }
const sale = (id, o = {}) => ({ id, a: 'Friseur', name: 'Muster', d: '2026-12-10', issued: '2026-12-10', method: 'Überweisung', test: false, addr: '', items: [{ q: 100, t: 'Schnitt', u: 3000 }, { q: 100, t: 'Schnitt', u: 3000 }], ...o })
test('dos aparatos: se juntan altas, cobros y ajustes de los dos lados', () => {
  const b = base(), x = clone(b), y = clone(b)
  C.collect(x, 'a', 'p1', '2026-12-11', 1000, '2026-12-12'); C.addExpense(x, { id: 'g', a: 'DJ', name: 'L', c: 500, d: '2026-12-01', issued: '2026-12-02', method: 'Bar', test: false }); x.settings.target = 2; x.events.push(ev('3', 'x'))
  C.collect(y, 'a', 'p2', '2026-12-11', 2000, '2026-12-12'); C.saveDraft(y, { id: 'b', name: 'B' }); y.settings.cash.DJ = 9; y.events.push(ev('2', 'y'))
  const m = S.merge(b, x, y)
  eq.deepEqual(m.entries.map(r => r.id).sort(), ['a', 'g']); eq.equal(C.paid(m.entries.find(r => r.id === 'a')), 3000); eq.equal(m.entries.find(r => r.id === 'a').items.length, 2)
  eq.equal(m.drafts.length, 1); eq.equal(m.settings.target, 2); eq.equal(m.settings.cash.DJ, 9); eq.deepEqual(m.events.map(e => e.text), ['a', 'y', 'x'])
  eq.ok(S.same(m, S.merge(b, y, x)) || S.same(new Set(m.entries.map(S.text)), new Set(S.merge(b, y, x).entries.map(S.text))))
  eq.ok(S.same(S.merge(y, m, y), m)); eq.ok(S.same(S.merge(m, m, m), m))
})
test('un borrador anotado en otro aparato no vuelve, y lo borrado sigue borrado', () => {
  const b = base(); C.saveDraft(b, { id: 'd', name: 'D' }); C.saveDraft(b, { id: 'e', name: 'E' })
  const x = clone(b), y = clone(b)
  x.drafts.find(q => q.id === 'd').name = 'D2'; C.issue(y, sale('d')); C.dropDraft(y, 'e')
  const m = S.merge(b, x, y); eq.equal(m.drafts.length, 0); eq.equal(m.entries.length, 2)
})
test('planilla: una fila por boleta, con producto aparte y lo pendiente', () => {
  const d = base(); C.issue(d, sale('p', { a: 'DJ', method: 'Bar', addr: 'Weg 1\n1 Ort', items: [{ q: 200, t: 'DJ', u: 5000 }, { q: 100, t: 'CD', u: 1000, k: 'p' }] })); C.addMove(d, { id: 'm', a: 'Friseur', type: 'Zur Bank', c: 100, d: '2026-12-01', issued: '2026-12-02', text: '' })
  const t = S.sheet(C, C.view(d, false), '2026'); eq.deepEqual(t.map(x => x.rows.length), [2, 2, 1, 2]); eq.deepEqual(t[1].rows[1].slice(2, 11), ['2 DJ', 100, 'CD', 10, 110, '2026-12-10', '2026-12-10', 'Bar', 0]); eq.equal(t[0].rows[1][10], 60)
  for (const x of t) for (const r of x.rows) eq.equal(r.length, x.rows[0].length)
})
test('el mismo cobro desde dos aparatos se cuenta una vez, en cualquier orden', () => {
  for (const flip of [false, true]) {
    const b = base(), x = clone(b), y = clone(b); C.collect(x, 'a', 'p1', '2026-12-11', 6000, '2026-12-12'); C.collect(y, 'a', 'p2', '2026-12-12', 6000, '2026-12-12')
    const m = flip ? S.merge(b, y, x) : S.merge(b, x, y), r = m.entries[0]; eq.equal(C.paid(r), 6000); eq.equal(C.left(r), 0); eq.equal(r.review.length, 1); eq.equal(r.pay[0].id, flip ? 'p1' : 'p2'); eq.match(m.events.at(-1).text, /60,00/)
    eq.ok(S.same(S.merge(flip ? x : y, m, flip ? x : y), m))
  }
  // Se anuló en uno y se cobró en el otro: el cobro no queda sumando.
  const b = base(), x = clone(b), y = clone(b); C.collect(x, 'a', 'p1', '2026-12-11', 6000, '2026-12-12'); C.storno(y, 'a', 's', '2026-12-12', 'x')
  const m = S.merge(b, x, y); eq.equal(C.sum(C.flows(m.entries).map(f => f.n)), 0); eq.equal(m.entries.find(r => r.id === 'a').review.length, 1)
})
test('servicio de diciembre hecho en enero: planilla y número en el año nuevo', () => {
  const d = base(); C.issue(d, sale('n', { d: '2026-12-31', issued: '2027-01-02' })); C.storno(d, 'a', 's', '2027-01-03', 'x')
  const of = y => S.sheet(C, C.view(d, false), y)[0].rows.slice(1).map(r => [r[0], r[7], r[12]]); eq.deepEqual(of('2026'), [['FR-2026-0001', '2026-12-10', '2026-12-10']]); eq.deepEqual(of('2027'), [['FR-2027-0001', '2027-01-02', '2026-12-31'], ['FR-2027-0002', '2027-01-03', '2026-12-10']])
})
