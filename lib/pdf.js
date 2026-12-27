'use strict'
// Boleta en A5. La hoja doble (A4 apaisada) pone dos boletas juntas solo para imprimir.
const Pdf = (() => {
  const C = globalThis.Core || Core
  const ROWS = 11
  // Las letras que la fuente del PDF no tiene (ł, ş…) pasan a su letra base.
  const safe = s => String(s).replace(/[^\u0000-\u00ff€–—„“”‚‘’…•]/g, ch => ({ ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i' })[ch] || ch.normalize('NFD').replace(/[^\u0000-\u00ff]/g, '') || '?')

  const pages = r => {
    const out = []
    for (let i = 0; i < r.items.length; i += ROWS) out.push({ r, items: r.items.slice(i, i + ROWS), last: i + ROWS >= r.items.length, n: out.length + 1 })
    return out
  }
  function draw(doc, { r, items, last, n }, x0) {
    const L = x0 + 12, R = x0 + 136, f = r.from || {}
    const t = (s, x, y, o = {}) => {
      doc.setFont('helvetica', o.b ? 'bold' : 'normal'); doc.setFontSize(o.s || 9.5); doc.setTextColor(o.c || 25)
      doc.text(o.w ? doc.splitTextToSize(safe(s), o.w).slice(0, o.max || 9) : safe(s), x, y, { align: o.a || 'left' })
    }
    // Una descripción larga baja a dos renglones chicos en vez de cortarse.
    const text = (s, x, y) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.getTextWidth(safe(s)) <= 72 ? t(s, x, y) : t(s, x, y - 1.6, { s: 7.5, w: 72, max: 2 }) }
    const line = (y, w = .2) => { doc.setDrawColor(120); doc.setLineWidth(w); doc.line(L, y, R, y) }
    if (r.test) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(46); doc.setTextColor(232); doc.text('ENTWURF', x0 + 74, 135, { align: 'center', angle: 30 })
    }
    t(r.stornoOf ? 'Stornorechnung' : 'Quittung / Rechnung', L, 18, { b: 1, s: 15 })
    t('Nr. ' + r.nr, R, 18, { b: 1, s: 11, a: 'right' })
    if (r.test) t('TEST – keine gültige Rechnung', L, 23, { s: 8, c: 150 })
    if (r.stornoOf) t('Storno zu Rechnung Nr. ' + r.stornoOf + (r.reason ? ' – ' + r.reason : ''), L, 27, { s: 8.5, w: 120, max: 1 })
    line(30, .4)
    t('Absender', L, 36, { s: 8, c: 110 }); t(f.address || '(Absender fehlt)', L, 41, { w: 62, max: 6 })
    t('Rechnungsdatum', R - 26, 36, { s: 8, c: 110, a: 'right' }); t(C.de(r.issued), R, 36, { a: 'right' })
    t('Leistungsdatum', R - 26, 41, { s: 8, c: 110, a: 'right' }); t(C.de(r.d), R, 41, { a: 'right' })
    if (n > 1 || !last) t('Seite ' + n, R, 46, { s: 8, a: 'right' })
    t('Empfänger', L, 66, { s: 8, c: 110 }); t(r.name + (r.addr ? '\n' + r.addr : ''), L, 71, { w: 122, max: 6 })
    line(94); t('Menge', L, 99, { b: 1, s: 8.5 }); t('Beschreibung', L + 16, 99, { b: 1, s: 8.5 }); t('Einzel €', R - 24, 99, { b: 1, s: 8.5, a: 'right' }); t('Betrag €', R, 99, { b: 1, s: 8.5, a: 'right' }); line(101.5)
    items.forEach((i, k) => {
      const y = 107 + k * 5.6
      t(C.qtyText(i.q), L, y); text(i.t, L + 16, y); t(C.plain(i.u), R - 24, y, { a: 'right' }); t(C.plain(C.lineTotal(i)), R, y, { a: 'right' })
    })
    line(166)
    if (!last) return t('Fortsetzung auf der nächsten Seite', R, 172, { s: 8.5, a: 'right' })
    const box = (x, on, label) => { doc.setDrawColor(60); doc.setLineWidth(.3); doc.rect(x, 169.2, 3.4, 3.4); if (on) { doc.line(x + .6, 170.9, x + 1.5, 172); doc.line(x + 1.5, 172, x + 2.9, 169.8) } t(label, x + 5, 172) }
    box(L, r.method === 'Bar', 'Bar'); box(L + 20, r.method !== 'Bar', 'Überweisung')
    t('Gesamtbetrag', R - 30, 172, { b: 1, a: 'right' }); t(C.euro(C.total(r)), R, 172, { b: 1, s: 12, a: 'right' })
    t('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', L, 181, { s: 8.5 })
    if (f.tax) t('Steuernummer: ' + f.tax, L, 186, { s: 8.5 })
    if (r.method !== 'Bar' && !r.stornoOf && f.iban) t(`Bei Überweisung bitte die Rechnungs-Nr. angeben.\n${f.bank ? f.bank + ' · ' : ''}IBAN: ${f.iban}`, L, 193, { s: 8.5, w: 124 })
  }
  const make = o => new globalThis.jspdf.jsPDF({ unit: 'mm', ...o })
  function single(r) {
    const doc = make({ format: 'a5' })
    pages(r).forEach((p, i) => { if (i) doc.addPage(); draw(doc, p, 0) })
    return doc.output('blob')
  }
  function sheet(rs) {
    const doc = make({ format: 'a4', orientation: 'landscape' })
    rs.flatMap(pages).forEach((p, i) => { if (i && i % 2 === 0) doc.addPage(); draw(doc, p, i % 2 ? 148.5 : 0) })
    return doc.output('blob')
  }
  const book = (title, sub, rows) => books([{ title, sub, rows }])
  // Varios libros en un solo PDF, cada uno en su hoja.
  function books(list) {
    let doc
    for (const b of list) doc = drawBook(doc, b)
    return doc.output('blob')
  }
  function drawBook(old, { title, sub, rows }) {
    // El diario tiene ocho columnas y va apaisado; Kasse y Bank, siete.
    const wide = rows[0].length === 8, end = wide ? 283 : 196, bottom = wide ? 195 : 280
    const page = wide ? 'landscape' : 'portrait', doc = old ? old.addPage('a4', page) : make({ format: 'a4', orientation: page }), X = wide ? [14, 36, 74, 156, 196, 220, 246, 283] : [14, 36, 66, 132, 154, 158, 196], right = wide ? [4, 5, 6, 7] : [3, 4, 6]
    const fit = (s, w) => { s = safe(s); if (doc.getTextWidth(s) <= w) return s; while (doc.getTextWidth(s + '…') > w) s = s.slice(0, -1); return s + '…' }
    let y = 0
    const row = (r, b) => {
      doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(8.5)
      r.forEach((v, i) => doc.text(fit(v, i === 2 ? (wide ? 78 : 46) : wide ? 37 : 32), X[i], y, { align: right.includes(i) ? 'right' : 'left' }))
      doc.setDrawColor(200); doc.line(14, y + 2, end, y + 2); y += 6.5
    }
    const head = () => { doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(safe(title), 14, 18); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(safe(sub), 14, 24); y = 33; row(rows[0], true) }
    head()
    for (const r of rows.slice(1)) { if (y > bottom) { doc.addPage('a4', page); head() } row(r) }
    return doc
  }
  // Portada: qué trae el paquete y qué falta.
  function cover(title, sub, sections) {
    const doc = make({ format: 'a4' })
    let y = 24
    const put = (s, size, b, gap) => {
      doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(size)
      for (const l of doc.splitTextToSize(safe(s), 182)) { if (y > 278) { doc.addPage(); y = 20 } doc.text(l, 14, y); y += gap }
    }
    put(title, 17, true, 8); put(sub, 9.5, false, 6)
    for (const [head, ...lines] of sections) { y += 5; put(head, 12, true, 6.5); lines.forEach(l => put(l, 9.5, false, 5.2)) }
    return doc.output('blob')
  }
  return { cover, single, sheet, book, books, safe }
})()
