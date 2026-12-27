'use strict'
// Extracto del banco: lee el CSV de N26, DKB o Commerzbank y lo compara con los libros. Lógica pura, sin pantalla.
const Bank = (() => {
  const C = globalThis.Core || (typeof require !== 'undefined' ? require('./core.js') : Core)
  const COLUMNS = {
    d: /^(buchungsdatum|buchungstag|booking date|datum|date|fecha)$/,
    value: /^(wertstellung|valuta|valutadatum|value date)$/,
    n: /^(betrag|amount|umsatz|importe)( ?\(?(eur|€)\)?)?$/,
    text: /^(verwendungszweck|buchungstext|payment reference|referenz|zahlungsreferenz)$/,
    who: /^(partner name|partnername|payee|empfanger|name|auftraggeber ?\/ ?(empfanger|begunstigter)|beguenstigter ?\/ ?zahlungspflichtiger)$/,
    payer: /^zahlungspflichtige/, payee: /^zahlungsempfanger/, status: /^status$/
  }

  // Los bancos alemanes guardan en UTF-8 o en Windows-1252.
  function decode(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('windows-1252').decode(bytes) }
  }
  function cells(text, sep) {
    const out = []; let row = [], cur = '', quoted = false
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]
      if (quoted) { if (ch !== '"') cur += ch; else if (text[i + 1] === '"') { cur += '"'; i++ } else quoted = false } else if (ch === '"') quoted = true
      else if (ch === sep) { row.push(cur); cur = '' } else if (ch === '\n') { row.push(cur); out.push(row); row = []; cur = '' } else if (ch !== '\r') cur += ch
    }
    if (cur || row.length) { row.push(cur); out.push(row) }
    return out.map(r => r.map(c => c.trim()))
  }
  function date(v) {
    let m = /^(\d{4})-(\d\d)-(\d\d)/.exec(v)
    if (m) return m[0]
    m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(v)
    return m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''
  }
  // "-1.234,56 €", "1234.5" o "+20" -> céntimos con signo. Un solo separador con tres cifras detrás es de miles.
  function amount(v) {
    let s = v.replace(/[€\s\u00a0]|EUR/g, '').replace(/^[−–]/, '-')
    const m = /^([+-]?)(\d[\d.,]*)$/.exec(s)
    if (!m) return null
    s = m[2]
    const cut = Math.max(s.lastIndexOf(','), s.lastIndexOf('.')), dec = cut >= 0 && s.length - cut - 1 <= 2
    const c = dec ? Number(s.slice(0, cut).replace(/[.,]/g, '')) * 100 + Number(s.slice(cut + 1).padEnd(2, '0')) : Number(s.replace(/[.,]/g, '')) * 100
    return m[1] === '-' ? -c : c
  }

  function read(text) {
    text = text.replace(/^\ufeff/, '')
    if (/^%PDF/.test(text)) throw Error('Es un PDF. Bajá los movimientos como CSV desde la página del banco.')
    let table, at = -1, col
    for (const sep of [';', ',', '\t']) {
      table = cells(text, sep)
      at = table.findIndex(r => {
        const heads = r.map(h => C.flat(h)), c = Object.fromEntries(Object.entries(COLUMNS).map(([k, re]) => [k, heads.findIndex(h => re.test(h))]))
        if (c.d < 0) c.d = c.value
        if (c.d >= 0 && c.n >= 0) col = c
        return c.d >= 0 && c.n >= 0
      })
      if (at >= 0) break
    }
    if (at < 0) throw Error('No reconozco este archivo. Tiene que ser el CSV de movimientos de N26, DKB o Commerzbank.')
    const heads = table[at].map(h => C.flat(h)).join('|'), area = /zahlungspflichtige/.test(heads) ? 'DJ' : /partner name|payment reference/.test(heads) ? 'Friseur' : /umsatzart\|buchungstext/.test(heads) ? 'Privado' : ''
    const lines = [], bad = [], times = new Map(), get = (r, k) => col[k] >= 0 ? r[col[k]] || '' : ''
    table.slice(at + 1).forEach((r, i) => {
      if (!r.some(Boolean) || /^vorgemerkt/i.test(get(r, 'status'))) return
      const d = date(get(r, 'd')) || date(get(r, 'value')), n = amount(get(r, 'n'))
      if (!d || n === null) return bad.push(at + i + 2)
      if (!n) return
      const text = get(r, 'text').replace(/\s+/g, ' ').slice(0, 200), who = (get(r, 'who') || get(r, n < 0 ? 'payee' : 'payer')).replace(/\s+/g, ' ').slice(0, 80) || text.slice(0, 40)
      // Dos movimientos idénticos el mismo día son dos; el mismo extracto cargado otra vez no suma nada.
      const key = [d, n, who, text].join('|'), k = (times.get(key) || 0) + 1
      times.set(key, k); lines.push({ key: key + '|' + k, d, n, who, text })
    })
    if (!lines.length) throw Error('El archivo no tiene movimientos.')
    return { area, lines, bad }
  }

  // Suma al archivo lo que todavía no estaba. El id sale del contenido: dos aparatos no lo duplican. Devuelve cuántos agregó.
  function add(data, area, lines, test) {
    const own = data.bank ||= [], had = new Set(own.filter(x => x.a === area && !!x.test === !!test).map(x => x.key)), fresh = lines.filter(x => !had.has(x.key))
    for (const x of fresh) own.push({ id: [area, test ? 'test' : '', x.key].join('|'), a: area, test: !!test, ...x })
    return fresh.length
  }

  const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5
  const words = s => C.flat(s).replace(/amzn/g, 'amazon').split(/[^a-z0-9]+/).filter(w => w.length > 2 && !/^(gmbh|und|der|die|das|von|the|inc|ltd|sarl)$/.test(w))
  // Cuánto se parecen el nombre del libro y el del banco: 2 = número de boleta, 1 = nombre, 0 = nada.
  function alike(r, x) {
    const said = C.flat(x.who + ' ' + x.text), tight = said.replace(/[^a-z0-9]/g, '')
    if ([r.nr, r.ref].some(k => k && C.flat(k).replace(/[^a-z0-9]/g, '').length > 4 && tight.includes(C.flat(k).replace(/[^a-z0-9]/g, '')))) return 2
    const w = new Set(words(x.who + ' ' + x.text))
    return words(r.name).some(k => w.has(k)) ? 1 : 0
  }
  // Une primero lo más parecido; cada movimiento se usa una sola vez.
  function pairs(list, lines, near) {
    const all = []
    list.forEach((f, i) => lines.forEach((x, j) => {
      if (f.n !== x.n) return
      const like = f.r.kind === 'move' ? 1 : alike(f.r, x), gap = days(f.d, x.d)
      if (like === 2 ? gap <= 120 : gap <= near(like)) all.push({ i, j, like, gap })
    }))
    const usedI = new Set(), usedJ = new Set(), out = []
    for (const p of all.sort((a, b) => b.like - a.like || a.gap - b.gap)) if (!usedI.has(p.i) && !usedJ.has(p.j)) { usedI.add(p.i); usedJ.add(p.j); out.push({ f: list[p.i], x: lines[p.j], like: p.like }) }
    return out
  }

  // Compara un mes. rows: líneas del libro; lines: movimientos guardados del banco.
  function compare(rows, lines, area, month) {
    const mine = rows.filter(r => r.a === area), all = lines.filter(x => x.a === area).sort((a, b) => a.d.localeCompare(b.d))
    // Se une con todo el extracto, no solo con el mes: un pago del 31 puede entrar el 2.
    const flows = C.flows(mine).filter(f => f.m !== 'Bar'), same = pairs(flows, all, like => like ? 10 : 5)
    const seenF = new Set(same.map(p => p.f)), seenX = new Set(same.map(p => p.x)), free = all.filter(x => !seenX.has(x) && !x.ok)
    // Lo que sigue pendiente en el libro y ya aparece en el banco.
    const due = mine.filter(r => C.left(r) > 0 && r.kind !== 'move').map(r => ({ r, d: r.d, n: r.kind === 'expense' ? -C.left(r) : C.left(r) }))
    const ready = pairs(due, free.filter(x => due.some(f => f.n === x.n && f.d <= x.d)), like => like ? 120 : 30).filter(p => p.f.d <= p.x.d)
    // Si hay más de una boleta igual de posible, elige Ari.
    const taken = new Set(ready.filter(p => p.like === 2).map(p => p.f.r))
    for (const p of ready) if (p.like < 2) {
      const all = due.filter(f => f.n === p.x.n && f.d <= p.x.d && !taken.has(f.r) && alike(f.r, p.x) === p.like && days(f.d, p.x.d) <= (p.like ? 120 : 30)).map(f => f.r)
      if (all.length > 1) p.options = all
    }
    const seenR = new Set(ready.map(p => p.x)), now = x => x.d.startsWith(month), list = all.filter(now), inn = list.filter(x => x.n > 0), out = list.filter(x => x.n < 0)
    const first = all[0]?.d, last = all.at(-1)?.d, payees = new Map()
    for (const x of out) { const k = x.who.toLowerCase(), p = payees.get(k) || { who: x.who, n: 0, times: 0 }; p.n -= x.n; p.times++; payees.set(k, p) }
    const rest = free.filter(x => now(x) && !seenR.has(x))
    return {
      list, in: C.sum(inn.map(x => x.n)), out: 0 - C.sum(out.map(x => x.n)),
      bookIn: C.sum(flows.filter(f => now(f) && f.n > 0).map(f => f.n)), bookOut: 0 - C.sum(flows.filter(f => now(f) && f.n < 0).map(f => f.n)),
      same: same.filter(p => now(p.x)), doubt: same.filter(p => now(p.x) && !p.like && !p.x.ok), ready: ready.filter(p => now(p.x)),
      noSale: rest.filter(x => x.n > 0), noCost: rest.filter(x => x.n < 0), set: list.filter(x => x.ok && !seenX.has(x)),
      // Lo del libro que el banco no muestra, solo en las fechas que el extracto cubre.
      missing: flows.filter(f => now(f) && !seenF.has(f) && f.d >= first && f.d <= last),
      payees: [...payees.values()].sort((a, b) => b.n - a.n), first, last
    }
  }
  return { decode, read, add, compare }
})()
if (typeof module !== 'undefined') module.exports = Bank
