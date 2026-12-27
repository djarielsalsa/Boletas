'use strict'
// Boleta en A5. La hoja doble (A4 apaisada) pone dos boletas juntas para imprimir.
const Pdf = (() => {
  const C = globalThis.Core || Core
  const ROWS = 11
  // Logos guardados en Ajustes, por identificador. Cada boleta recuerda con cuál se hizo.
  let logos = {}
  // Las letras que la fuente del PDF no tiene (ł, ş…) pasan a su letra base.
  const safe = s => String(s).replace(/[^\u0000-\u00ff€–—„“”‚‘’…•]/g, ch => ({ ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i' })[ch] || ch.normalize('NFD').replace(/[^\u0000-\u00ff]/g, '') || '?')

  const pages = r => {
    const out = []
    for (let i = 0; i < r.items.length; i += ROWS) out.push({ r, items: r.items.slice(i, i + ROWS), last: i + ROWS >= r.items.length, n: out.length + 1 })
    return out
  }
  // Los dos diseños de Ari: título entre líneas y tabla con casillas. los dos llevan logo; Friseur es más compacto.
  function draw(doc, { r, items, last, n }, x0) {
    const L = x0 + 12, R = x0 + 136, f = r.from || {}, black = 20, grey = 110, fr = r.a === 'Friseur'
    const t = (s, x, y, o = {}) => {
      s = safe(s); doc.setFont('helvetica', o.b ? 'bold' : 'normal'); doc.setTextColor(o.c ?? black)
      let size = o.s || 9.5
      doc.setFontSize(size)
      while (o.w && size > 6 && doc.getTextWidth(s) > o.w) doc.setFontSize(size -= .5)
      doc.text(s, x, y, { align: o.a || 'left' })
      if (o.u && s) { const w = doc.getTextWidth(s), x1 = x - ({ right: w, center: w / 2 }[o.a] || 0); doc.setDrawColor(o.c ?? black); doc.setLineWidth(.2); doc.line(x1, y + .8, x1 + w, y + .8) }
    }
    if (r.test) { doc.setFont('helvetica', 'bold'); doc.setFontSize(46); doc.setTextColor(232); doc.text('ENTWURF', x0 + 74, 145, { align: 'center', angle: 30 }) }
    const y0 = fr ? 22 : 13, bar = fr ? 6 : 8, from = (f.address || '(Absender fehlt)').split('\n').map(s => s.trim()).filter(Boolean).slice(0, fr ? 5 : 6), to = r.addr.split('\n').filter(Boolean).slice(0, 4)
    doc.setDrawColor(0); doc.setLineWidth(.7); doc.line(L, y0, R, y0); doc.line(L, y0 + bar, R, y0 + bar)
    const title = { b: 1, s: fr ? 11 : 12.5 }
    t(r.stornoOf ? 'Stornorechnung Nr.:' : 'Quittung / Rechnung Nr.:', L + 1, y0 + bar - (fr ? 1.7 : 2.4), title); t(r.nr, L + (fr ? 52 : 59), y0 + bar - (fr ? 1.7 : 2.4), title)
    if (r.stornoOf) t('Storno zu Rechnung Nr. ' + r.stornoOf + (r.reason ? ' – ' + r.reason : ''), L + 1, y0 - 2, { s: 8.5, w: 122 })
    else if (r.test) t('TEST – keine gültige Rechnung', L + 1, y0 - 2, { s: 7.5, c: 150 })
    const date = (y, u) => [['Datum:', r.issued], ['Leistungsdatum:', r.d]].forEach(([k, d], i) => { t(k, R - 24, y + i * 5, { b: 1, s: fr ? 8 : 9, a: 'right' }); t(C.de(d), R - 1, y + i * 5, { b: 1, s: fr ? 8 : 9, a: 'right', u }) })
    const logo = logos[f.logo], [boxW, boxH, logoY] = fr ? [50, 37, 30] : [56, 38, 25]
    if (logo) { const p = doc.getImageProperties(logo), k = Math.min(boxW / p.width, boxH / p.height); doc.addImage(logo, L + 95 - p.width * k / 2, logoY, p.width * k, p.height * k, f.logo, 'MEDIUM') }
    let y = fr ? 40.5 : 39.5, top = 97
    t('Absender', L + 1, fr ? 33 : 31, fr ? { b: 1, s: 10 } : { b: 1, s: 10.5, c: grey, u: 1 })
    from.forEach((s, i) => { const k = Math.min(i, 2); t(s, L + 1, y, { b: 1, u: !fr, w: 62, s: (fr ? [16, 13, 9.5] : [17, 13, 10])[k] }); y += (fr ? [6.8, 5.6, 4.6] : [7.2, 5.8, 5])[k] })
    if (fr) {
      date(logo ? 73.5 : 53, 1) // con logo, las fechas bajan a la altura del cliente
      t('Empfänger', L + 1, 70, { b: 1, s: 10 })
      doc.setDrawColor(0); doc.setLineWidth(.25); doc.line(L, 74.5, L + 50, 74.5); doc.line(L, 80, L + 50, 80)
      t(r.name, L + 25, 78.4, { b: 1, s: 9, a: 'center', w: 48 }); to.forEach((s, i) => t(s, L + 1, 84.5 + i * 4.2, { s: 9, w: 62 }))
      top = 88 + to.length * 4.2
    } else {
      t('Empfänger', L + 1, 72, { b: 1, s: 10.5, c: grey, u: 1 })
      ;[r.name, ...to].forEach((s, i) => t(s, L + 1, 77 + i * 4.3, { s: 9.5, w: 62 }))
      date(72)
    }
    if (n > 1 || !last) t('Seite ' + n, R - 1, top - 3, { s: 8, a: 'right' })
    const h = fr ? 4.7 : 5.4, c1 = L + (fr ? 12 : 15), c2 = R - 24, bottom = top + h * (ROWS + 1), down = h / 2 + 1.1
    doc.setFillColor(183); doc.rect(L, top, R - L, h, 'F')
    t(fr ? 'Menge' : 'Stunden', (L + c1) / 2, top + down, { b: 1, s: 8.5, a: 'center' }); t('Beschreibung', (c1 + c2) / 2, top + down, { b: 1, s: 8.5, a: 'center' }); t('Betrag €', (c2 + R) / 2, top + down, { b: 1, s: 8.5, a: 'center' })
    items.forEach((i, k) => {
      const at = top + h * (k + 1) + down
      t(C.qtyText(i.q), (L + c1) / 2, at, { s: 9, a: 'center' }); t(i.t + (i.q === 100 ? '' : ` (à ${C.euro(i.u)})`), fr ? c1 + 1 : (c1 + c2) / 2, at, { b: 1, s: 9, a: fr ? 'left' : 'center', w: c2 - c1 - 2 }); t(C.euro(C.lineTotal(i)), R - 1, at, { s: 9, a: 'right' })
    })
    doc.setDrawColor(0); doc.setLineWidth(.25)
    for (let k = 0; k <= ROWS + 1; k++) doc.line(L, top + h * k, R, top + h * k)
    for (const x of [L, c1, c2, R]) doc.line(x, top, x, bottom)
    if (!last) return t('Fortsetzung auf der nächsten Seite', R, bottom + 6, { s: 8.5, a: 'right' })
    doc.setFillColor(183); doc.rect(c2, bottom, R - c2, 9, 'FD'); doc.rect(c2 - 27, bottom, 27, 9)
    t('Gesamtbetrag', c2 - 1.5, bottom + 6, { b: 1, s: 9.5, a: 'right' }); t(C.euro(C.total(r)), R - 1, bottom + 6, { b: 1, s: 9.5, a: 'right', w: 22 })
    const box = (x, on, s) => {
      doc.setLineWidth(.4)
      if (on) { doc.setFillColor(0); doc.setDrawColor(0); doc.rect(x, bottom + 2.6, 4.4, 4.4, 'FD'); doc.setDrawColor(255); doc.setLineWidth(.6); doc.line(x + .9, bottom + 4.9, x + 1.8, bottom + 5.9); doc.line(x + 1.8, bottom + 5.9, x + 3.6, bottom + 3.8) } else { doc.setDrawColor(225, 50, 40); doc.rect(x, bottom + 2.6, 4.4, 4.4) }
      t(s, x + 6.5, bottom + 6, { b: 1, s: 9 })
    }
    box(L + 10, r.method === 'Bar', 'Bar'); box(L + 36, r.method !== 'Bar', 'Überweisung')
    const mid = x0 + 74
    let z = bottom + 16
    const foot = (s, o) => { t(s, mid, z, { s: 8.5, a: 'center', w: 122, c: 60, ...o }); z += 4.8 }
    foot('Keine gesonderte Ausweisung der Umsatzsteuer, Kleinunternehmer'); foot('gem. § 19 UStG', fr ? {} : { b: 1, u: 1 })
    if (f.tax) foot('Steuernummer: ' + f.tax, { c: black })
    if (f.iban && !r.stornoOf) { foot(`Bei Überweisung bitte mit Rechnungs-Nr. auf folgendes Konto${f.bank ? ' bei der ' + f.bank : ''}:`); foot('IBAN: ' + f.iban) }
  }
  const make = o => new globalThis.jspdf.jsPDF({ unit: 'mm', ...o })
  const single = r => many([r])
  // Boletas del mes: Friseur, dos por hoja y correlativas de izquierda a derecha; Eventos, una por página.
  const bills = rs => rs[0].a === 'Friseur' ? sheet(rs) : many(rs)
  function many(rs) {
    const doc = make({ format: 'a5' })
    rs.flatMap(pages).forEach((p, i) => { if (i) doc.addPage(); draw(doc, p, 0) })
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
  return { setLogos: x => { logos = x || {} }, cover, bills, single, sheet, book, books, safe }
})()
