'use strict'
// De lo dictado (español o alemán, mezclados) a cliente, renglones y forma de pago. Lógica pura, sin pantalla.
const Voice = (() => {
  const C = globalThis.Core || (typeof require !== 'undefined' ? require('./core.js') : Core)
  // código del catálogo ; cómo se puede decir. Va primero lo más específico.
  const SAID = [
    ['ks', /^(cortes?( de| para)?( el| la)? (nin[oa]s?|chic[oa]s?|infantil)|kinder ?schnitte?|ks)$/],
    // Damenschnitt a secas tiene los cuatro precios del combo; en seco es SCH.
    ['w+sch+fön', /^(cortes?( de| para)?( la)? (mujer(es)?|damas?|senoras?)|damen ?schnitte?)$/],
    ['sch', /^(cortes?( de| para)?( la)? (mujer(es)?|damas?|senoras?) (en )?seco|cortes? (en |al )?seco|(en )?seco|trocken ?(schnitte?|schneiden)( damen)?|s ?c ?h|ese ce h?ache)$/],
    ['hs', /^(cortes?( de| para)?( el)? (hombres?|caballeros?|senor(es)?|varon(es)?)|herren ?schnitte?|hs)$/],
    ['abz', /^((depilar|depilacion de|sacar)( las)? cejas|cejas depiladas|augenbrauen zupfen|abz)$/],
    ['abf', /^((color|tinte|tenir)( de| en| las)* cejas|cejas tenidas|augenbrauen farben|abf)$/],
    ['wf', /^((color|tinte|tenir)( de| en| las)* pestanas|pestanas( tenidas)?|wimpern( farben)?|wf)$/],
    ['fb', /^(color|coloracion|tinte|tenir|tenido|farben?|ferben|fb)$/],
    ['str', /^(mechas?|mechitas|reflejos|strahnen|balayage|str)$/],
    // Kur se dice "kua", y el iPhone en español la escribe de muchas maneras.
    ['kur', /^(haar ?kur|[kc]uh?r|k-u-r|[kc]u(a|ah|ba|ra)|pac?k?(ung|un|um)|pack|pac[ko]|pako|tratamiento|mascar(a|illa)|maske|bano de crema)$/],
    ['fön', /^(secado|secar|brushing|fohn(en)?|fon(en)?|foen|fen|fun)$/],
    ['st', /^(styling|estailin|peinado|peinar|st)$/],
    ['w', /^(lavado|lavar|waschen|w)$/]
  ]
  const PAY = [['Bar', /^(efectivo|contado|bar|cash)$/], ['Überweisung', /^(transferencia|uberweisung|banco|tarjeta|karte)$/]]
  const NUMBERS = { un: 1, uno: 1, una: 1, ein: 1, eine: 1, einen: 1, eins: 1, dos: 2, zwei: 2, tres: 3, drei: 3, cuatro: 4, vier: 4, cinco: 5, funf: 5, seis: 6, sechs: 6, siete: 7, sieben: 7, ocho: 8, acht: 8, nueve: 9, neun: 9, diez: 10, zehn: 10, quince: 15, veinte: 20, zwanzig: 20, veinticinco: 25, treinta: 30, dreissig: 30, cuarenta: 40, vierzig: 40, cincuenta: 50, funfzig: 50, sesenta: 60, sechzig: 60, setenta: 70, siebzig: 70, ochenta: 80, achtzig: 80, noventa: 90, neunzig: 90, cien: 100, hundert: 100, ciento: 100, doscientos: 200, trescientos: 300 }
  const FILL = /^(y|e|und|con|mit|mas|plus|de|del|la|el|los|las|le|a|al|en|por|per|fur|para|der|die|das|euros?|tambien|auch|hice|hizo|hicimos|servicios?|eh|ehm|bueno|luego|despues|pago|paga|pagado|boleta|poneme|pon|agrega)$/
  const CLIENT = /^(client[ea]|kunde|kundin|nombre|name)$/, PRODUCT = /^(productos?|produkte?)$/, EVENT = /^(eventos?|events?)$/, EURO = /^(euros?|€)$/
  const SIZE = [[4, /^extra ?(largo|lange?)$/], [1, /^(corto|kurz|kurs)$/], [2, /^(melena|medio|mediano|mittel|mittellang)$/], [3, /^(largo|lange?)$/]]
  const bare = s => C.flat(s).replace(/[^a-z0-9]/g, '')

  function words(text) {
    const out = []
    for (const m of text.replace(/(\d)\s*€/g, '$1 euro').replace(/\+/g, ' ').matchAll(/[^\s]+/g)) {
      const raw = m[0].replace(/^[¿¡"«(]+|[.,;:!?"»)]+$/g, '')
      if (raw) out.push({ raw, f: C.flat(raw), end: /[.,;:!?]$/.test(m[0]) })
    }
    return out
  }

  // names: clientes conocidos, para escribirlos siempre igual.
  function parse(text, catalog, products = [], names = [], startArea = 'Friseur') {
    let w = words(text)
    const res = { area: startArea, name: '', method: '', items: [], unknown: [], unpaid: false }
    // "Todavía no pagó": se saca de la frase entera, para que "pagó" no quede suelto.
    const OWES = /^((todavia|aun|noch) )?(no|nicht) (me |lo |la |lo ha |la ha |me ha |ha |esta |hat |ist )?(pago|pague|pagado|pagada|pagaron|cobre|cobrado|cobrada|bezahlt|gezahlt)( (todavia|aun|noch))?$|^(falta|queda) (pagar|cobrar|pendiente)$|^(me )?(debe|quedo debiendo|queda debiendo)$|^(noch )?offen$|^(paga|pagara|zahlt) (despues|luego|manana|spater)$/
    for (let i = 0; i < w.length; i++) for (let n = Math.min(6, w.length - i); n > 0; n--) if (OWES.test(w.slice(i, i + n).map(x => x.f).join(' '))) {
      if (w[i - 1] && w[i + n - 1].end) w[i - 1].end = true
      w.splice(i, n); res.unpaid = true; i--; break
    }
    if (w.length && EVENT.test(w[0].f)) { res.area = 'DJ'; w = w.slice(1) }
    const by = new Map(catalog.map(s => [s.code, s])), join = (i, n) => w.slice(i, i + n).map(x => x.f).join(' ')
    // Una coma corta la frase: no se juntan palabras de los dos lados.
    const whole = (i, n) => i + n <= w.length && !w.slice(i, i + n - 1).some(x => x.end)
    const number = i => { const x = w[i]; return !x ? null : /^\d{1,5}([.,]\d{1,2})?$/.test(x.f) ? Math.round(Number(x.f.replace(',', '.')) * 100) : NUMBERS[x.f] ? NUMBERS[x.f] * 100 : null }

    // Qué empieza en la palabra i: { n palabras, ... } o null.
    function service(i) {
      if (/^[ck]omb[oi]s?\d?$/.test(w[i].f)) {
        for (let n = Math.min(7, w.length - i); n > 0; n--) {
          const code = C.combo(join(i, n)), hit = code !== join(i, n) && by.get(code)
          if (hit) return { n, s: hit }
        }
      }
      for (let n = 9; n > 2; n--) if (i + n <= w.length) {
        const hit = by.get(C.womanCombo(join(i, n)))
        if (hit) return { n, s: hit }
      }
      for (let n = 5; n > 0; n--) if (whole(i, n)) {
        const t = join(i, n), said = SAID.find(([code, re]) => by.has(code) && re.test(t))
        if (said) return { n, s: by.get(said[0]) }
        const hit = catalog.find(s => C.flat(s.name) === t || (n === 1 && C.flat(s.code) === t))
        if (hit) return { n, s: hit }
      }
      return null
    }
    function product(i) {
      for (let n = 6; n > 0; n--) if (whole(i, n)) {
        const t = bare(join(i, n))
        const hit = t.length >= 5 && products.find(p => bare(p.name) === t || bare(p.name).replace(/\d+ml$/, '') === t)
        if (hit) return { n, p: hit }
      }
      return null
    }
    // "shampoo repair me", "repair me conditioner" o "shampoo y conditioner repair me": tipo y línea, en cualquier orden.
    // Si la línea no tiene MASQUE, "máscara" es su RINSE.
    const near = (a, b) => { if (a === b) return true; const max = b.length >= 8 ? 2 : b.length >= 5 ? 1 : 0; if (Math.abs(a.length - b.length) > max) return false; let d = Array.from({ length: b.length + 1 }, (_, k) => k); for (let x = 1; x <= a.length; x++) { const e = [x]; for (let y = 1; y <= b.length; y++) e[y] = Math.min(e[y - 1] + 1, d[y] + 1, d[y - 1] + (a[x - 1] !== b[y - 1])); d = e } return d[b.length] <= max }
    const lines = products.flatMap(p => { const m = /^(.{3,}?)(wash|rinse|masque)(\d+ml)?$/.exec(bare(p.name)); return m ? [{ p, line: m[1], kind: m[2] }] : [] })
    function typed(i) {
      for (let n = Math.min(7, w.length - i); n > 1; n--) if (whole(i, n)) {
        const t = w.slice(i, i + n).map(x => x.f).filter(x => !/^(de|del|el|la)$/.test(x)), kinds = t.map(C.kind), k = kinds.filter(Boolean)
        if (!k.length || k.length > 2 || (k.length === 2 && (k[0] === k[1] || (kinds[0] && k.includes('masque'))))) continue
        // La "y" solo puede unir los dos tipos: en otro lado separa cosas distintas.
        if (t.some((x, j) => /^(y|e|und|con|mit)$/.test(x) && !(k.length === 2 && kinds[j - 1] && kinds[j + 1])) || (k.length === 2 && !kinds[t.length - 1] && !kinds[0])) continue
        const line = bare(t.filter((x, j) => !kinds[j] && !/^(y|e|und|con|mit)$/.test(x)).join('')).replace('everlasting', 'everl')
        if (line.length < 3) continue
        const best = lines.some(l => l.line === line) ? l => l.line === line : l => near(line, l.line)
        const hits = k.map(x => lines.find(l => best(l) && l.kind === x) || (x === 'masque' && lines.find(l => best(l) && l.kind === 'rinse')))
        if (hits.every(Boolean)) return { n, all: hits.map(h => h.p) }
      }
      return null
    }
    const pay = i => PAY.find(([, re]) => re.test(w[i].f))
    const special = i => pay(i) || CLIENT.test(w[i].f) || PRODUCT.test(w[i].f)
    const stops = i => special(i) || typed(i) || service(i) || product(i) || number(i) !== null

    if (res.area === 'DJ') return event(res, w, number, pay)

    let qty = 100, last = null, lost = []
    const flush = () => { if (lost.length) res.unknown.push(lost.join(' ')); lost = [] }
    const add = x => { flush(); last = { q: qty, ...x }; qty = 100; res.items.push(last) }
    for (let i = 0; i < w.length;) {
      const p = pay(i)
      if (p) { flush(); res.method = p[0]; i++; continue }
      if (CLIENT.test(w[i].f)) {
        flush()
        const from = ++i
        while (i < w.length && i - from < 4 && !stops(i) && !/^(y|und|con|mit|en|paga)$/.test(w[i].f)) if (w[i++].end) break
        const said = w.slice(from, i).map(x => x.raw).join(' ')
        res.name = names.find(n => C.flat(n) === C.flat(said)) || said.replace(/(^|\s)\p{Ll}/gu, c => c.toUpperCase())
        continue
      }
      if (PRODUCT.test(w[i].f)) {
        const from = ++i, both = i < w.length && typed(i), exact = i < w.length && product(i)
        if (both) continue
        if (exact) { add({ t: exact.p.name, u: exact.p.u, k: 'p', known: true }); i += exact.n; continue }
        while (i < w.length && i - from < 5 && !special(i) && !typed(i) && !service(i) && number(i) === null) if (w[i++].end) break
        const said = w.slice(from, i).map(x => x.raw).join(' '), hit = said && C.search(products, said)[0]
        if (said) add(hit ? { t: hit.name, u: hit.u, k: 'p', known: true } : { t: said, u: null, k: 'p', known: true })
        continue
      }
      const b = typed(i)
      if (b) { const n = qty; b.all.forEach(p => { qty = n; add({ t: p.name, u: p.u, k: 'p', known: true }) }); i += b.n; continue }
      const s = service(i)
      if (s) { add({ t: s.s.name, u: s.s.u, hint: s.s.hint, tiers: s.s.tiers, known: true, code: s.s.code }); i += s.n; continue }
      const g = product(i)
      if (g) { add({ t: g.p.name, u: g.p.u, k: 'p', known: true }); i += g.n; continue }
      const size = last?.tiers?.length && last.u == null && (SIZE.find(([, re]) => whole(i, 2) && re.test(join(i, 2))) || SIZE.find(([, re]) => re.test(w[i].f)))
      if (size) { last.u = last.tiers[Math.min(size[0], last.tiers.length) - 1]; i += size[0] === 4 && /^extra$/.test(w[i].f) ? 2 : 1; continue }
      const c = number(i)
      if (c !== null) {
        const euro = w[i + 1] && EURO.test(w[i + 1].f), next = i + 1 < w.length && (typed(i + 1) || service(i + 1) || product(i + 1) || PRODUCT.test(w[i + 1].f))
        // Un número detrás de algo que no se entendió no es el precio del renglón anterior.
        if (lost.length && !next) { lost.push(w[i].raw); i += euro ? 2 : 1 }
        else if (euro) { if (last) last.u = c; else lost.push(w[i].raw); i += 2 }
        else if (last?.tiers?.length && last.u == null && last.tiers[c / 100 - 1]) { last.u = last.tiers[c / 100 - 1]; i++ }
        else if (next && c < 1000 && c % 100 === 0) { qty = c; i++ }
        else if (last && c >= 500) { last.u = c; i++ }
        else { if (!(w[i].f in NUMBERS)) lost.push(w[i].raw); i++ }
        continue
      }
      if (FILL.test(w[i].f)) flush(); else lost.push(w[i].raw)
      i++
    }
    flush()
    // El combo de mujer con su largo ya elegido sale con el nombre de ese largo.
    for (const x of res.items) if (x.code === 'w+sch+fön' && x.u != null) {
      const hit = [1, 2, 3, 4].map(k => by.get('combo' + k)).find(s => s?.u === x.u)
      if (hit) Object.assign(x, { t: hit.name, hint: hit.hint, tiers: hit.tiers, code: hit.code })
    }
    // Lavar + corte de hombre + styling dichos por separado son el combo de hombre.
    const men = by.get('w+hs+st')
    if (men) for (let i = 0; i + 3 <= res.items.length; i++) {
      const three = res.items.slice(i, i + 3)
      if (three.map(x => x.code).sort().join() === 'hs,st,w' && three.every(x => x.q === three[0].q && (x.u == null || x.u === by.get(x.code).u))) res.items.splice(i, 3, { q: three[0].q, t: men.name, u: men.u, hint: men.hint, tiers: men.tiers, known: true, code: men.code })
    }
    return res
  }

  // Eventos: lo que se hizo queda como texto y el importe es el número con "euros" (o el último).
  function event(res, w, number, pay) {
    const rest = []
    let price = null
    for (let i = 0; i < w.length; i++) {
      const p = pay(i), c = number(i)
      if (p) { res.method = p[0]; if (/^(en|por|in|per)$/.test(rest.at(-1)?.f || '')) rest.pop(); continue }
      if (CLIENT.test(w[i].f)) {
        const from = ++i
        while (i < w.length && i - from < 5 && !pay(i) && number(i) === null) if (w[i++].end) break
        res.name = w.slice(from, i).map(x => x.raw).join(' '); i--; continue
      }
      if (c !== null && ((w[i + 1] && EURO.test(w[i + 1].f)) || (c >= 1000 && i === w.length - 1))) { price = c; if (w[i + 1] && EURO.test(w[i + 1].f)) i++; if (/^(por|fur|a)$/.test(rest.at(-1)?.f || '')) rest.pop(); continue }
      rest.push(w[i])
    }
    const t = rest.map(x => x.raw).join(' ').slice(0, 60)
    if (t || price) res.items.push({ q: 100, t: t && t[0].toUpperCase() + t.slice(1), u: price, known: true })
    return res
  }
  return { parse }
})()
if (typeof module !== 'undefined') module.exports = Voice
