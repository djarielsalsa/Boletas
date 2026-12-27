const test = require('node:test'), eq = require('node:assert/strict'), C = require('../lib/core.js'), B = require('../lib/bank.js')
const N26 = '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount"\n2026-05-04,2026-05-04,"Erika Muster","DE00","Credit Transfer","FR-2026-0003, danke",Main,45.00,\n2026-05-05,2026-05-05,"AMZN Mktp DE","","Presentment","",Main,-1019.9,\n2026-05-06,2026-05-06,"Kiosk","","Presentment","",Main,-3.5,\n2026-05-06,2026-05-06,"Kiosk","","Presentment","",Main,-3.5,\n'
const DKB = '\ufeff"Girokonto";"DE00"\r\n\r\n"Kontostand vom 31.05.2026:";"1.234,56 €"\r\n""\r\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)"\r\n"05.05.26";"05.05.26";"Gebucht";"Club Muster";"Max";"Rechnung; ""Mai""";"Eingang";"DE00";"1.300"\r\n"06.05.26";"06.05.26";"Gebucht";"Max";"Technikhaus";"Kabel";"Ausgang";"DE00";"-12,34"\r\n"07.05.26";"";"Vorgemerkt";"Max";"X";"";"Ausgang";"";"-1"\r\n'
const COBA = 'Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag;Währung;IBAN Kontoinhaber;Kategorie\n01.05.2026;01.05.2026;Lastschrift;Telefon Muster Rechnung;-29,99;EUR;DE00;\n'
test('lee los tres bancos y reconoce de cuál es', () => {
  const n = B.read(N26), d = B.read(DKB), c = B.read(COBA)
  eq.deepEqual([n.area, d.area, c.area], ['Friseur', 'DJ', 'Privado']); eq.deepEqual(n.lines.map(x => x.n), [4500, -101990, -350, -350]); eq.equal(new Set(n.lines.map(x => x.key)).size, 4)
  eq.deepEqual(d.lines.map(x => [x.d, x.n, x.who, x.text]), [['2026-05-05', 130000, 'Club Muster', 'Rechnung; "Mai"'], ['2026-05-06', -1234, 'Technikhaus', 'Kabel']]); eq.deepEqual([c.lines[0].n, c.lines[0].who], [-2999, 'Telefon Muster Rechnung'])
  eq.throws(() => B.read('hola;que\n1;2'), /No reconozco/); eq.throws(() => B.read('%PDF-1.4'), /PDF/); eq.deepEqual(B.read(COBA + 'mal;;;;x;;;').bad, [3])
  eq.match(B.decode(new Uint8Array([87, 228, 104])), /Wäh/)
})
test('cargar dos veces el mismo extracto no repite', () => {
  const data = {}, l = B.read(N26).lines
  eq.equal(B.add(data, 'Friseur', l, false), 4); eq.equal(B.add(data, 'Friseur', l, false), 0); eq.equal(B.add(data, 'Friseur', l, true), 4)
})
test('compara el banco con el libro', () => {
  const sale = (id, name, d, c, more = {}) => ({ id, kind: 'sale', a: 'Friseur', nr: 'FR-2026-000' + id, name, d, method: 'Überweisung', items: [{ q: 100, t: 'x', u: c }], pay: [{ d, c }], ...more })
  const cost = (id, name, d, c, more = {}) => ({ ...sale(id, name, d, c), kind: 'expense', nr: undefined, ...more }), x = (d, n, who, text = '') => ({ a: 'Friseur', d, n, who, text })
  const rows = [
    sale(1, 'Ana Muster', '2026-04-30', 4500), sale(2, 'Berta Beispiel', '2026-05-03', 4500), sale(3, 'Carla Test', '2026-05-01', 5000, { pay: [] }), sale(4, 'Dora Fehlt', '2026-05-04', 6000), sale(5, 'Bar Kundin', '2026-05-04', 2000, { method: 'Bar' }),
    cost(6, 'Amazon', '2026-05-05', 1999), cost(7, 'Haarshop', '2026-05-02', 8000, { pay: [] }), sale(8, 'Eva Spaet', '2026-05-30', 4000), sale(9, 'Otro Nombre', '2026-05-10', 2700)
  ]
  const r = B.compare(rows, [x('2026-05-02', 4500, 'Muster, Ana'), x('2026-05-04', 4500, 'B. Beispiel'), x('2026-05-08', 5000, 'Mama Test', 'FR-2026-0003'), x('2026-05-06', -1999, 'AMZN Mktp DE'), x('2026-05-09', -8000, 'HAARSHOP GMBH'), x('2026-05-11', 2700, 'Zoe'), x('2026-05-12', 999, 'Desconocido'), x('2026-05-13', -1500, 'Temu'), { ...x('2026-05-14', -700, 'Yo'), ok: true }, x('2026-05-20', -1500, 'Temu')], 'Friseur', '2026-05')
  eq.deepEqual(r.same.map(p => p.f.r.id).sort(), [1, 2, 6, 9]); eq.deepEqual(r.doubt.map(p => p.f.r.id), [9]); eq.deepEqual(r.ready.map(p => p.f.r.id).sort(), [3, 7])
  eq.deepEqual(r.noSale.map(l => l.who), ['Desconocido']); eq.deepEqual(r.noCost.map(l => l.who), ['Temu', 'Temu']); eq.deepEqual(r.missing.map(f => f.r.id), [4]); eq.equal(r.set.length, 1)
  eq.deepEqual([r.in, r.out], [17699, 13699]); eq.deepEqual(r.payees[0], { who: 'HAARSHOP GMBH', n: 8000, times: 1 }); eq.equal(r.payees[1].times, 2)
})
test('dos boletas iguales de posibles: elige Ari, en cualquier orden', () => {
  const s = (id, name) => ({ id, kind: 'sale', a: 'Friseur', nr: 'FR-2026-000' + id, name, d: '2026-05-01', issued: '2026-05-01', method: 'Überweisung', items: [{ q: 100, t: 'x', u: 4500 }], pay: [] }), x = { a: 'Friseur', d: '2026-05-03', n: 4500, who: 'Unbekannt', text: '' }
  for (const l of [[s(1, 'Ana'), s(2, 'Berta')], [s(2, 'Berta'), s(1, 'Ana')]]) { const r = B.compare(l, [x], 'Friseur', '2026-05'); eq.equal(r.ready.length, 1); eq.deepEqual(r.ready[0].options.map(o => o.id).sort(), [1, 2]) }
  eq.equal(B.compare([s(1, 'Ana'), s(2, 'Berta')], [{ ...x, who: 'Berta B.' }], 'Friseur', '2026-05').ready[0].f.r.id, 2); eq.equal(B.compare([s(1, 'Ana'), s(2, 'Berta')], [{ ...x, text: 'FR-2026-0001' }], 'Friseur', '2026-05').ready[0].options, undefined)
})
test('prueba de la mesa: formato alemán, dos cargos iguales, doble importación y 37 € de la caja al banco', () => {
  const csv = '"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Betrag (€)"\r\n"04.05.26";"04.05.26";"Gebucht";"Bareinzahlung";"Ich";"Einzahlung";"37,00"\r\n"05.05.26";"05.05.26";"Gebucht";"Ich";"Bank";"";"-1.234,56"\r\n"05.05.26";"05.05.26";"Gebucht";"Ich";"Bank";"";"-1.234,56"\r\n'
  const data = { entries: [] }, sale = { id: 's', kind: 'sale', a: 'DJ', nr: 'DAL-2026-0001', name: 'Muster', d: '2026-05-03', issued: '2026-05-03', method: 'Bar', items: [{ q: 100, t: 'x', u: 3700 }], pay: [{ d: '2026-05-03', c: 3700 }] }
  const move = { id: 'm', kind: 'move', a: 'DJ', name: 'Zur Bank', d: '2026-05-04', method: 'Bar', items: [{ q: 100, t: 'Zur Bank', u: 3700 }], pay: [{ d: '2026-05-04', c: -3700, m: 'Bar' }, { d: '2026-05-04', c: 3700, m: 'Überweisung' }] }
  eq.equal(B.add(data, 'DJ', B.read(csv).lines, false), 3); eq.equal(B.add(data, 'DJ', B.read(csv).lines, false), 0)
  const r = B.compare([sale, move], data.bank, 'DJ', '2026-05'); eq.deepEqual(r.same.map(p => p.f.r.id), ['m']); eq.equal(r.noSale.length, 0); eq.deepEqual(r.noCost.map(x => x.n), [-123456, -123456])
  eq.equal(C.annual([sale, move], '2026'), 3700); eq.equal(C.journal([sale, move], 'DJ', '2026-05').income, 3700); eq.equal(C.closing([sale, move], 'DJ', '2026-05', 0).end, 0)
})
