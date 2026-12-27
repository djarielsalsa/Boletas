'use strict'
// Junta los cambios de varios aparatos. `base` es lo último que este aparato y el Drive tenían igual:
// lo que cambió un solo lado, gana; si cambiaron los dos, se junta campo por campo.
const Sync = (() => {
  const LISTS = ['entries', 'drafts', 'events', 'counts', 'suppliers', 'pay', 'bank', 'review']
  const plain = x => x && typeof x === 'object' && !Array.isArray(x)
  const text = x => JSON.stringify(x, (k, v) => plain(v) ? Object.fromEntries(Object.keys(v).sort().filter(q => v[q] !== undefined).map(q => [q, v[q]])) : v)
  const same = (a, b) => a === b || text(a) === text(b)
  const id = x => x.id || text(x)

  function lists(b, mine, theirs) {
    const map = l => new Map((l || []).map(x => [id(x), x])), B = map(b), M = map(mine), T = map(theirs), out = []
    for (const k of new Set([...T.keys(), ...M.keys()])) {
      const x = value(B.get(k), M.get(k), T.get(k))
      if (x !== undefined) out.push(x)
    }
    return out
  }
  function value(b, mine, theirs, name) {
    if (same(mine, theirs) || same(mine, b)) return theirs
    if (same(theirs, b)) return mine
    // Uno lo borró y el otro lo cambió: se conserva.
    if (mine === undefined || theirs === undefined) return mine ?? theirs
    if (LISTS.includes(name) && Array.isArray(mine) && Array.isArray(theirs)) return lists(b, mine, theirs)
    if (plain(mine) && plain(theirs)) {
      const out = {}
      for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) { const x = value(plain(b) ? b[k] : undefined, mine[k], theirs[k], k); if (x !== undefined) out[k] = x }
      return out
    }
    return mine
  }
  // El mismo cobro cargado en dos aparatos no se cuenta dos veces: gana lo que ya estaba en el Drive y el otro queda para revisar.
  function settle(base, mine, theirs, out, now) {
    const sum = l => l.reduce((s, p) => s + p.c, 0), total = r => r.items.reduce((s, i) => s + Math.round(i.q * i.u / 100), 0), by = l => new Map((l || []).map(r => [r.id, r])), B = by(base?.entries), M = by(mine.entries), T = by(theirs.entries)
    out.entries = out.entries.map(r => {
      const m = M.get(r.id), t = T.get(r.id), storno = r.canceledBy && out.entries.find(x => x.nr === r.canceledBy && x.stornoOf === r.nr), most = storno ? 0 - sum(storno.pay) : total(r)
      if (!m || !t || !['sale', 'expense'].includes(r.kind) || r.stornoOf || sum(r.pay) <= most) return r
      const old = new Set([...(B.get(r.id)?.pay || [])].map(id)), there = new Set(t.pay.map(id)), pay = [...r.pay], review = []
      for (const late of [p => !there.has(id(p)), p => !old.has(id(p))]) for (const p of r.pay.filter(late).reverse()) if (sum(pay) > most && pay.includes(p) && p.c > 0) { pay.splice(pay.indexOf(p), 1); review.push(p) }
      if (review.length) out.events.push({ at: now, text: `${r.nr || r.name}: un pago llegó de dos aparatos y pasaba el total. Quedó aparte: ${review.map(p => (p.c / 100).toFixed(2).replace('.', ',') + ' €, ' + p.d).join('; ')}` })
      return { ...r, pay, review: [...(r.review || []), ...review] }
    })
  }
  function merge(base, mine, theirs, now = new Date().toISOString()) {
    const out = value(base || undefined, mine, theirs), done = new Set(out.entries.map(r => r.id))
    if (out === mine || out === theirs) return out
    settle(base, mine, theirs, out, now)
    // Un borrador que otro aparato ya anotó deja de ser borrador.
    if (out.drafts) out.drafts = out.drafts.filter(x => !done.has(x.id))
    out.events = out.events.slice().sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0)
    return out
  }

  // Las filas de la planilla del Drive: una pestaña por área, más gastos y movimientos de caja.
  const HEAD = {
    bills: ['Nr.', 'Empfänger', 'Dienstleistung', 'Dienstl. €', 'Produkt', 'Verkauf €', 'Total €', 'Datum', 'Zahlungseingang', 'Zahlungsart', 'Ausstand €', 'Hinweis', 'Leistungsdatum'],
    costs: ['Bereich', 'Datum', 'Lieferant', 'Text', 'Betrag €', 'Bezahlt am', 'Zahlungsart', 'Offen €', 'Rechnungsnr.', 'Gegenkonto', 'Beleg'],
    moves: ['Bereich', 'Datum', 'Art', 'Betrag €', 'Notiz']
  }
  const areaDe = a => ({ DJ: 'DJ/Events', Privado: 'Privat' })[a] || a
  function sheet(C, rows, year) {
    const mine = rows.filter(r => C.when(r).startsWith(year)), n = c => c / 100, by = (a, b) => (a.nr || a.d).localeCompare(b.nr || b.d)
    const names = l => l.map(i => (i.q === 100 ? '' : C.qtyText(i.q) + ' ') + i.t).join(' + '), last = r => r.pay.length ? r.pay.map(p => p.d).sort().at(-1) : ''
    const bills = a => mine.filter(r => r.kind === 'sale' && r.a === a).sort(by).map(r => {
      const sold = r.items.filter(i => i.k === 'p'), work = r.items.filter(i => i.k !== 'p'), cents = l => n(C.sum(l.map(C.lineTotal)))
      return [r.nr, r.name, names(work), cents(work), names(sold), cents(sold), n(C.total(r)), r.issued, last(r), r.method, n(C.left(r)), r.stornoOf ? 'Storno zu ' + r.stornoOf : r.canceledBy ? 'Storniert mit ' + r.canceledBy : '', r.d]
    })
    return [
      { name: 'Friseur', money: [4, 6, 7, 11], rows: [HEAD.bills, ...bills('Friseur')] },
      { name: 'DJ-Events', money: [4, 6, 7, 11], rows: [HEAD.bills, ...bills('DJ')] },
      { name: 'Ausgaben', money: [5, 8], rows: [HEAD.costs, ...mine.filter(r => r.kind === 'expense').sort(by).map(r => [areaDe(r.a), r.d, r.name, r.items[0].t, n(C.total(r)), last(r), r.method, n(C.left(r)), r.ref || '', r.account || '', r.file ? 'ja' : 'fehlt'])] },
      { name: 'Kasse-Umbuchungen', money: [4], rows: [HEAD.moves, ...mine.filter(r => r.kind === 'move').sort(by).map(r => [areaDe(r.a), r.d, r.name, n(C.total(r)), r.items[0].t || ''])] }
    ]
  }
  return { merge, same, text, sheet }
})()
if (typeof module !== 'undefined') module.exports = Sync
