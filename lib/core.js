'use strict'
// Lógica contable pura: sin pantalla ni almacenamiento. Importes siempre en céntimos enteros.
const Core = (() => {
  const AREAS = { Friseur: 'FR', DJ: 'DAL' }
  const TARGET = 2500000

  // código ; nombre en la boleta ; precio (vacío = se pregunta siempre) ; ayuda
  const COMBOS = `combo1 ; Waschen, Schneiden & Föhnen – kurz ; 40
combo2 ; Waschen, Schneiden & Föhnen – mittellang ; 45
combo3 ; Waschen, Schneiden & Föhnen – lang ; 50
combo4 ; Waschen, Schneiden & Föhnen – extra lang ; 60`
  const CATALOG = COMBOS + `
w ; Waschen ;
hs ; Herrenschnitt ; 20
w+hs+st ; Waschen, Herrenschnitt & Styling ; 27
ks ; Kinderschnitt ; 15
w+sch+fön ; Waschen, Schneiden & Föhnen ; ; 40 / 45 / 50 / 60 según largo
sch ; Trockenschnitt ; ; 30 / 35 corto o largo
fön ; Föhnen ; 25
st ; Styling ;
fb ; Färben ; ; desde 40
str ; Strähnen ; ; 50 a 200
kur ; Haarkur (Packung) ; ; 10 / 15 / 20
abf ; Augenbrauen färben ; 10
abz ; Augenbrauen zupfen ; 10
wf ; Wimpern färben ; 10`

  const sum = a => a.reduce((s, n) => s + n, 0)
  const euro = c => (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
  const plain = c => (c / 100).toFixed(2).replace('.', ',')
  const de = d => d.split('-').reverse().join('.')
  const qtyText = q => String(q / 100).replace('.', ',')

  function decimal(text, what) {
    const s = String(text).trim().replace(/\s*€$/, '')
    if (!/^\d{1,6}([.,]\d{1,2})?$/.test(s)) throw Error(`Revisá ${what}: "${text}". Usá, por ejemplo, 27 o 27,50.`)
    const [a, b = ''] = s.split(/[.,]/)
    return Number(a) * 100 + Number(b.padEnd(2, '0'))
  }
  const money = t => decimal(t, 'el importe')
  const quantity = t => {
    const q = decimal(t, 'la cantidad')
    if (!q) throw Error('La cantidad no puede ser cero.')
    return q
  }
  const lineTotal = i => Math.round(i.q * i.u / 100)

  // Listas guardadas antes: Kur sin sus tres precios, SCH como Damenschnitt y TR como Trockenschnitt.
  function upgradeCatalog(text) {
    text = text.replace(/^(kur ; Haarkur \(Packung\) ; ;) 10 a 15$/m, '$1 10 / 15 / 20')
    text = text.replace(/^ds ; Damenschnitt ; ; 40 \/ 45 \/ 50 \/ 60 según largo\n?/m, '')
    if (!/^sch *; *Damenschnitt *;/im.test(text)) return text
    const pick = code => CATALOG.split('\n').find(l => l.startsWith(code + ' ;'))
    return text.replace(/^tr *; *Trockenschnitt.*\n?/im, '').replace(/^sch *; *Damenschnitt *;(.*)$/im, (_, rest) => `w+sch+fön ; Waschen, Schneiden & Föhnen ;${rest}\n${pick('sch')}`)
  }
  function parseList(text) {
    return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const [code, name, price, hint] = l.split(/[;\t]/).map(x => x.trim())
      if (!code || !name) throw Error(`Falta el código o el nombre en: "${l}"`)
      return { code: code.toLowerCase(), name, u: price ? money(price) : null, hint: hint || '', tiers: price ? [] : tiers(hint) }
    })
  }
  // "40 / 45 / 50 / 60 según largo" -> precios que se eligen con 1, 2, 3 y 4.
  function tiers(hint) {
    const m = (hint || '').match(/^\d+(?:[.,]\d{1,2})?(?:\s*\/\s*\d+(?:[.,]\d{1,2})?)+/)
    return m ? m[0].split('/').map(money) : []
  }
  // Un número suelto que es una opción vale el precio de esa opción; cualquier otro es el precio escrito.
  function priceOf(text, options = []) {
    const s = String(text).trim()
    return /^\d$/.test(s) && options[s - 1] ? options[s - 1] : money(text)
  }

  const flat = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
  const pairs = s => { const out = new Set(); for (const w of s.split(/[^a-z0-9]+/)) for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2)); return out }
  // Cómo se dice cada tipo de producto: WASH es shampoo; RINSE, conditioner; MASQUE, máscara o Packung.
  const KINDS = [['wash', /^(wash|wosh|guash|shampoos?|shampu|sampu|champus?|champo|schampoo?)$/], ['rinse', /^(rinse|rins|rinsen?|conditioner|condicionador|acondicionador|spulung|enjuague|balsamo)$/], ['masque', /^(masque|mask|maske|mascara|mascarilla|packung|pack|pac|pako|paco|pacum|pakung)$/]]
  const kind = w => KINDS.find(([, re]) => re.test(w))?.[0] || ''
  // Productos parecidos a lo escrito, el más parecido primero. Tolera letras cambiadas u omitidas.
  function search(list, text) {
    const q = flat(text).trim(), said = q.split(/\s+/).map(w => kind(w) || w).join(' ')
    if (!q) return list
    const seen = new Set()
    return (said === q ? [q] : [q, said]).flatMap(x => similar(list, x)).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.p).filter(p => !seen.has(p) && seen.add(p))
  }
  function similar(list, q) {
    const words = q.split(/\s+/), want = pairs(q)
    return list.map((p, i) => {
      const n = flat(p.name), c = flat(p.code || ''), parts = n.split(/[^a-z0-9]+/)
      if (c === q) return { p, i, s: 5 }
      if (n.startsWith(q)) return { p, i, s: 4 }
      if (words.every(w => parts.some(x => x.startsWith(w)))) return { p, i, s: 3 }
      if (words.every(w => n.includes(w) || c.startsWith(w))) return { p, i, s: 2 }
      const have = pairs(n)
      return { p, i, s: want.size ? [...want].filter(x => have.has(x)).length / want.size : 0 }
    }).filter(x => x.s >= .5)
  }

  // "combo 2 frau", "Combo dos, mujer" o "combo dama largo" -> combo2, combo3; "combo mujer" es corto; "combo hombre" -> w+hs+st.
  // Si queda una palabra que no conoce, no adivina.
  const MEN = 'w+hs+st'
  const SIZES = [/\b(1|uno|una|un|eins|corto|kurz|kurs)\b/, /\b(2|dos|zwei|melena|medio|mediano|media|mittel|mittellang)\b/, /\b(3|tres|drei|largo|lange?)\b/, /\b(4|cuatro|vier|extra ?(largo|lange?))\b/]
  function combo(body) {
    const s = flat(body).replace(/[.,;:]/g, ' ').replace(/([a-z])(?=\d)/g, '$1 ')
    if (!/^[ck]omb[oi]\b/.test(s)) return body
    let rest = s.replace(/^[ck]omb[oi]\b/, '')
    const has = re => { const y = re.test(rest); rest = rest.replace(new RegExp(re, 'g'), ' '); return y }
    const size = [4, 1, 2, 3].filter(n => has(SIZES[n - 1]))
    const man = has(/\b(hombres?|caballeros?|senor(es)?|herr(en)?|mann|manner)\b/), woman = has(/\b(damas?|mujer(es)?|senoras?|da|damen|frau(en)?)\b/)
    has(/\b(numero|nummer|nr|para|fur|de|la|el|pelo|haare?)\b/)
    if (rest.trim() || size.length > 1 || (man && woman)) return body
    if (man) return !size.length || size[0] === 1 ? MEN : body
    return size.length || woman ? 'combo' + (size[0] || 1) : body
  }

  // Waschen + SCH (kurz, mittel, lang, extra lang) + Fön es el combo de mujer 1 a 4. Sin largo, se pregunta.
  const LENGTHS = [[4, /^extra ?(lange?|largo)$/], [1, /^(kurz|kurs|corto)$/], [2, /^(mittel|mittellang|medio|mediano|melena)$/], [3, /^(lange?|largo)$/]]
  const AND = '(?:(?:y|und|con|mit|mas|plus|e) )?', LONG = '(?: (extra ?(?:lange?|largo)|kurz|kurs|corto|mittel|mittellang|medio|mediano|melena|lange?|largo))?'
  const WASH_CUT_DRY = RegExp(`^(?:waschen|lavado|lavar|w) ${AND}(?:schneiden|schnitt|cortes?|cortar|sch|damen ?schnitt|trocken ?schnitt)${LONG} ${AND}(?:fohn(?:en)?|fon(?:en)?|foen|fen|fun|secado|secar|brushing)$`)
  function womanCombo(text) {
    const m = WASH_CUT_DRY.exec(flat(text).replace(/[+,()]/g, ' ').replace(/\s+/g, ' ').trim())
    return m && (m[1] ? 'combo' + LENGTHS.find(([, re]) => re.test(m[1]))[0] : 'w+sch+fön')
  }

  // "2ks + 1(sch,fön) + fb" -> renglones. Lo desconocido queda como texto y sin precio.
  function parseCodes(text, catalog) {
    const norm = s => s.toLowerCase().replace(/\s+/g, '').replace(/foen|f[ouü]n/g, 'fön')
    const by = new Map(catalog.map(s => [norm(s.code), s]))
    const parts = []
    text = text.replace(/\s+(?:y|und)\s+(?=\d*\s*[ck]omb[oi])/gi, '+')
    let depth = 0, cur = ''
    for (const ch of text) {
      if (ch === '(') depth++
      if (ch === ')') depth = Math.max(0, depth - 1)
      if (ch === '+' && !depth) { parts.push(cur); cur = '' } else cur += ch
    }
    parts.push(cur)
    let tokens = parts.map(p => p.trim()).filter(Boolean).map(p => {
      const m = p.match(/^(\d{1,3})?\s*(.+)$/)
      if (!m) throw Error(`No entiendo "${p}".`)
      return { q: Number(m[1] || 1) * 100, body: combo(m[2].trim()) }
    })
    if (tokens.some(t => !t.q)) throw Error('La cantidad no puede ser cero.')
    for (let i = 0; i < tokens.length; i++) for (const n of [1, 3]) {
      const part = tokens.slice(i, i + n), code = part.length === n && part.every(t => t.q === part[0].q) && womanCombo(part.map(t => t.body).join(' '))
      if (code && by.has(norm(code))) tokens.splice(i, n, { q: part[0].q, body: code })
    }
    // Paquetes con precio propio escritos sin paréntesis (w+hs+st).
    const combos = catalog.filter(s => s.code.includes('+')).sort((a, b) => b.code.length - a.code.length)
    for (const c of combos) {
      const want = norm(c.code).split('+')
      for (let i = 0; i + want.length <= tokens.length; i++) {
        const slice = tokens.slice(i, i + want.length)
        if (slice.every((t, k) => norm(t.body) === want[k] && t.q === slice[0].q)) tokens.splice(i, want.length, { q: slice[0].q, body: c.code })
      }
    }
    return tokens.map(({ q, body }) => {
      const group = body.match(/^\((.+)\)$/)
      const key = norm(group ? group[1].replace(/,/g, '+') : body)
      const hit = by.get(key)
      if (hit) return { q, t: hit.name, u: hit.u, hint: hit.hint, tiers: hit.tiers, known: true }
      const level = key.match(/^(.+)(\d)$/), base = level && by.get(level[1])
      if (base?.tiers?.[level[2] - 1]) return { q, t: base.name, u: base.tiers[level[2] - 1], hint: base.hint, tiers: base.tiers, known: true }
      if (group) {
        const each = key.split('+').map(k => by.get(k))
        if (each.every(Boolean)) return { q, t: each.map(s => s.name).join(' & '), u: null, hint: 'precio del conjunto', known: true }
      }
      return { q, t: body, u: null, hint: '', known: false }
    })
  }

  const total = r => sum(r.items.map(lineTotal))
  const paid = r => sum(r.pay.map(p => p.c))
  const left = r => r.canceledBy || r.stornoOf || r.kind === 'move' ? 0 : total(r) - paid(r)
  // En qué mes y año va cada cosa: una boleta, por el día en que se hizo, igual que su número; lo demás, por su fecha.
  const when = r => r.kind === 'sale' ? r.issued : r.d
  const MOVES = { Einlage: 'Pongo dinero mío', Entnahme: 'Saco para mí', 'Zur Bank': 'Llevo al banco', 'Von der Bank': 'Traigo del banco' }

  const pad = n => String(n).padStart(4, '0')
  // El número sale del último emitido o del inicio configurado, el mayor. Nunca se reutiliza.
  function nextNumber(data, area, year, test) {
    const prefix = `${test ? 'TEST-' : ''}${AREAS[area]}-${year}-`
    const used = data.entries.filter(r => !!r.test === !!test && r.nr?.startsWith(prefix)).map(r => Number(r.nr.slice(prefix.length)))
    const start = test ? 1 : Number(data.settings.start?.[`${AREAS[area]}-${year}`] || 1)
    return prefix + pad(Math.max(start, ...used.map(n => n + 1)))
  }

  function validateSale(r) {
    if (!r.name) throw Error('Falta el nombre del cliente.')
    if (!r.items.length) throw Error('Agregá al menos un servicio o producto.')
    if (r.items.some(i => !i.t)) throw Error('Hay un renglón sin descripción.')
    if (r.items.some(i => !Number.isInteger(i.u) || i.u <= 0)) throw Error('Falta un precio.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.d)) throw Error('Falta la fecha.')
    if (r.d > r.issued) throw Error('La fecha del servicio no puede ser futura.')
    if (r.addr.split('\n').length > 4) throw Error('La dirección puede tener hasta 4 líneas.')
    if (r.a === 'DJ' && !r.addr) throw Error('Las boletas de Eventos necesitan la dirección del cliente.')
  }

  // Borrador: el formulario tal como está, sin número. No cuenta en caja, libros ni totales.
  function saveDraft(data, form) {
    if (data.entries.some(r => r.id === form.id)) throw Error('Esta boleta ya está emitida.')
    if (!form.name.trim() && !form.codes.trim() && !form.items.length) throw Error('El borrador está vacío.')
    dropDraft(data, form.id)
    data.drafts.push({ ...structuredClone(form), step: 'edit' })
    return form
  }
  function dropDraft(data, id) { data.drafts = (data.drafts || []).filter(x => x.id !== id) }

  // Repetir la misma operación (mismo id) devuelve la boleta ya emitida. Si el contenido cambió, avisa en vez de callarse.
  const content = r => JSON.stringify([r.a, r.name, r.addr || '', r.d, r.method, r.items.map(i => [i.q, i.t, i.u, i.k || ''])])
  function issue(data, draft) {
    const old = data.entries.find(r => r.id === draft.id)
    if (old && content(old) !== content(draft)) throw Error(`Esta boleta ya quedó anotada como ${old.nr}, con otros datos. Miralas en el libro antes de cambiar algo.`)
    if (old) return old
    validateSale(draft)
    const { unpaid, ...rest } = draft
    const r = { ...rest, kind: 'sale', nr: nextNumber(data, draft.a, draft.issued.slice(0, 4), draft.test), pay: [] }
    if (r.method === 'Bar' && !unpaid) r.pay.push({ d: r.d, c: total(r) })
    data.entries.push(r)
    dropDraft(data, r.id)
    return r
  }

  // Una boleta emitida no se borra: se anula con una Stornorechnung con número propio.
  function storno(data, id, newId, today, reason) {
    const done = data.entries.find(r => r.id === newId)
    if (done) return done
    const o = data.entries.find(r => r.id === id)
    if (!o || o.kind !== 'sale' || o.stornoOf) throw Error('Esta boleta no se puede anular.')
    if (o.canceledBy) throw Error('Esta boleta ya está anulada.')
    const back = paid(o)
    const r = {
      ...structuredClone(o), id: newId, issued: today, stornoOf: o.nr, reason, printed: '', drive: '',
      nr: nextNumber(data, o.a, today.slice(0, 4), o.test),
      items: o.items.map(i => ({ ...i, u: -i.u })),
      pay: back ? [{ d: today, c: -back }] : []
    }
    o.canceledBy = r.nr
    data.entries.push(r)
    return r
  }

  function collect(data, id, payId, d, c, today) {
    const r = data.entries.find(x => x.id === id)
    if (r.pay.some(p => p.id === payId)) return r
    if (!(c > 0) || c > left(r)) throw Error(`El importe no puede superar lo pendiente (${euro(left(r))}).`)
    if (!d || d < r.d || d > today) throw Error('Revisá la fecha de cobro.')
    r.pay.push({ id: payId, d, c })
    return r
  }

  function addExpense(data, x) {
    const old = data.entries.find(r => r.id === x.id)
    if (old) return old
    if (!x.name) throw Error('Falta el proveedor.')
    if (!(x.c > 0)) throw Error('Falta el importe.')
    if (!x.d || x.d > x.issued) throw Error('Revisá la fecha de pago.')
    const { c, ...rest } = x
    const r = { ...rest, kind: 'expense', items: [{ q: 100, t: x.text || 'Ausgabe', u: c }], pay: x.unpaid ? [] : [{ d: x.d, c }] }
    data.entries.push(r)
    return r
  }

  // Dinero propio y pasos entre caja y banco: mueven saldos, no son ganancia ni gasto.
  function addMove(data, x) {
    const old = data.entries.find(r => r.id === x.id)
    if (old) return old
    if (!MOVES[x.type] || !['Friseur', 'DJ'].includes(x.a)) throw Error('Elegí qué movimiento es.')
    if (!(x.c > 0)) throw Error('Falta el importe.')
    if (!x.d || x.d > x.issued) throw Error('Revisá la fecha.')
    const { c, ...rest } = x, bar = m => ({ d: x.d, c: m, m: 'Bar' }), bank = m => ({ d: x.d, c: m, m: 'Überweisung' })
    const pay = { Einlage: [bar(c)], Entnahme: [bar(-c)], 'Zur Bank': [bar(-c), bank(c)], 'Von der Bank': [bank(-c), bar(c)] }[x.type]
    const r = { ...rest, kind: 'move', name: x.type, method: 'Bar', items: [{ q: 100, t: x.text || x.type, u: c }], pay }
    data.entries.push(r)
    return r
  }

  function sheetMoney(v) {
    let s = String(v ?? '').replace(/[€\s]/g, '')
    if (!s) return 0
    const cut = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
    const dec = cut >= 0 && s.length - cut - 1 <= 2
    s = dec ? s.slice(0, cut).replace(/[.,]/g, '') + '.' + s.slice(cut + 1) : s.replace(/[.,]/g, '')
    if (!/^\d+(\.\d{0,2})?$/.test(s)) throw Error('importe "' + v + '"')
    return Math.round(Number(s) * 100)
  }
  // Filas copiadas de "Geschriebene Rechnungen" (hojas Friseur y DJ). Informa lo que no pudo leer.
  function importSheet(data, text, catalog, test, newId) {
    const res = { added: 0, repeated: 0, bad: [] }
    const iso = v => { const m = String(v || '').trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '' }
    const yes = v => /^(true|wahr|verdadero)$/i.test(String(v || '').trim())
    for (const line of text.split(/\r?\n/)) {
      const c = line.split('\t').map(x => x.trim()), nr = c[0]
      if (!/^(FR|DAL)-\d{4}-\d{4}$/.test(nr)) continue
      if (!c[1]) continue
      if (data.entries.some(r => r.nr === nr && !!r.test === !!test && !r.voided)) { res.repeated++; continue }
      try {
        const fr = nr.startsWith('FR'), items = []
        const [sum1, sold, all] = fr ? [c[3], c[5], c[6]].map(sheetMoney) : [sheetMoney(c[3]), 0, sheetMoney(c[3])]
        if (sum1) items.push({ q: 100, t: (fr ? parseCodes(c[2] || 'Dienstleistung', catalog).map(i => (i.q > 100 ? qtyText(i.q) + ' ' : '') + i.t).join(' + ') : c[2]) || 'Dienstleistung', u: sum1 })
        if (sold) items.push({ q: 100, t: c[4] || 'Produkt', u: sold, k: 'p' })
        if (!items.length) throw Error('sin importe')
        if (sum1 + sold !== all) throw Error('el total no coincide')
        const d = iso(fr ? c[7] : c[4]), p = iso(fr ? c[8] : c[5]), bar = yes(fr ? c[11] : c[7])
        if (!d) throw Error('fecha "' + (fr ? c[7] : c[4]) + '"')
        if ((fr ? c[8] : c[5]) && !p) throw Error('fecha de cobro')
        const r = { id: newId(), kind: 'sale', imported: true, test, nr, a: fr ? 'Friseur' : 'DJ', name: c[1], addr: '', d, issued: d, method: bar ? 'Bar' : 'Überweisung', items, pay: p ? [{ d: p, c: all }] : [] }
        data.entries.push(r); res.added++
      } catch (e) { res.bad.push(nr + ': ' + e.message) }
    }
    return res
  }

  // Productos de la planilla: filas "PRODUKT, código, nombre, precio" o copiadas de la hoja Configuracion (nombre, precio, …, código).
  function importProducts(old, text) {
    const list = new Map(old.split('\n').map(l => l.trim()).filter(Boolean).map(l => [l.split(/[;\t]/)[0].trim().toLowerCase(), l]))
    let n = 0
    for (const line of text.split(/\r?\n/)) {
      const c = line.split('\t').map(x => x.trim()), [code, name, price] = c[0] === 'PRODUKT' ? c.slice(1) : c.length >= 8 && !/^(FR|DAL)-/.test(c[0]) ? [c[7], c[0], c[1]] : []
      if (!name || !/^[\w-]{1,12}$/.test(code || '') || !/^(\d{1,5}([.,]\d{1,2})?( ?€)?)?$/.test(price || '')) continue
      list.set(code.toLowerCase(), `${code} ; ${name.replaceAll(';', ',')} ; ${(price || '').replace(/ ?€/, '')}`); n++
    }
    return { n, text: [...list.values()].join('\n') }
  }

  function duplicates(data, r) {
    return data.entries.filter(x => x.id !== r.id && x.test === r.test && x.kind === r.kind && !x.voided && !x.canceledBy && !x.stornoOf &&
      ((r.hash && x.hash === r.hash) || (x.a === r.a && x.d === r.d && x.name.toLowerCase() === r.name.toLowerCase() && total(x) === (r.c ?? total(r)))))
  }

  const view = (data, test) => data.entries.filter(r => !!r.test === !!test && !r.voided)
  const flows = rows => rows.flatMap(r => r.pay.map(p => ({ d: p.d, n: r.kind === 'expense' ? -p.c : p.c, m: p.m || r.method, r })))
    .sort((a, b) => a.d.localeCompare(b.d))

  const annual = (rows, year) => sum(flows(rows.filter(r => r.kind === 'sale')).filter(f => f.d.startsWith(year)).map(f => f.n))

  function closing(rows, area, month, base) {
    const all = flows(rows.filter(r => r.a === area))
    const cash = all.filter(f => f.m === 'Bar'), now = f => f.d.startsWith(month)
    const opening = base + sum(cash.filter(f => f.d.slice(0, 7) < month).map(f => f.n))
    let b = opening
    const kasse = cash.filter(now).map(f => ({ ...f, b: b += f.n }))
    const bank = all.filter(f => f.m !== 'Bar' && now(f))
    return {
      opening, end: b, kasse, bank,
      negative: opening < 0 || kasse.some(f => f.b < 0),
      noReceipt: [...kasse, ...bank].filter(f => f.r.kind === 'expense' && !f.r.file).map(f => f.r),
      open: rows.filter(r => r.a === area && r.kind === 'sale' && left(r) > 0),
      owed: rows.filter(r => r.a === area && r.kind === 'expense' && left(r) > 0)
    }
  }

  // Lo que va en el paquete del mes: boletas emitidas en el mes y gastos del mes o pagados en él.
  function monthly(rows, area, month) {
    const mine = rows.filter(r => r.a === area), by = (a, b) => a.d.localeCompare(b.d)
    const sales = mine.filter(r => r.kind === 'sale' && r.issued.startsWith(month)).sort((a, b) => a.nr.localeCompare(b.nr))
    const costs = mine.filter(r => r.kind === 'expense' && (r.d.startsWith(month) || r.pay.some(p => p.d.startsWith(month)))).sort(by)
    return { sales: sales.filter(r => !r.imported), imported: sales.filter(r => r.imported), costs, missing: costs.filter(r => !r.file) }
  }

  const beleg = f => f.r.nr || f.r.ref || ''
  const text = f => f.r.kind === 'move' ? f.r.name + (f.r.items[0].t !== f.r.name ? ' – ' + f.r.items[0].t : '') : f.r.kind === 'expense' ? `${f.r.name} – ${f.r.items[0].t}` : `${f.r.name}${f.r.stornoOf ? ' (Storno ' + f.r.stornoOf + ')' : ''}`
  function closingRows(c, book) {
    const head = ['Datum', 'Beleg', 'Belegtext', 'Einlagen', 'Ausgaben', 'Gegenkonto', 'Bestand']
    const row = f => [de(f.d), beleg(f), text(f), f.n > 0 ? plain(f.n) : '', f.n < 0 ? plain(-f.n) : '', f.r.account || '', book === 'Kasse' ? plain(f.b) : '']
    const body = c[book.toLowerCase()].map(row)
    if (!body.length) body.push(['', '', 'Keine Buchungen', '', '', '', ''])
    if (book === 'Kasse') {
      body.unshift(['', '', 'Anfangsbestand', '', '', '', plain(c.opening)])
      body.push(['', '', 'Endbestand', '', '', '', plain(c.end)])
    }
    return [head, ...body]
  }
  // Libro diario: todo lo que entra y sale, en orden de fecha, con la ganancia al final.
  function journal(rows, area, month) {
    const list = flows(rows.filter(r => area === 'Todo' ? r.a !== 'Privado' : r.a === area)).filter(f => f.d.startsWith(month)).map(f => {
      if (f.r.kind === 'move') return { ...f, move: f.n }
      if (f.r.kind === 'expense') return { ...f, out: -f.n }
      const t = total(f.r), prod = t ? Math.round(f.n * sum(f.r.items.filter(i => i.k === 'p').map(lineTotal)) / t) : 0
      return { ...f, product: prod, service: f.n - prod }
    })
    const add = k => sum(list.map(f => f[k] || 0)), s = { service: add('service'), product: add('product'), out: add('out'), move: add('move') }
    return { list, ...s, income: s.service + s.product, profit: s.service + s.product - s.out }
  }
  function journalRows(j) {
    const p = n => n ? plain(n) : ''
    const body = j.list.map(f => [de(f.d), beleg(f), text(f), f.m === 'Bar' ? 'Kasse' : 'Bank', p(f.service), p(f.product), p(f.out), p(f.move)])
    if (!body.length) body.push(['', '', 'Keine Buchungen', '', '', '', '', ''])
    return [['Datum', 'Beleg', 'Text', 'Konto', 'Dienstleistung', 'Verkauf', 'Ausgaben', 'Privat/Umbuchung'], ...body,
      ['', '', 'Summen', '', plain(j.service), plain(j.product), plain(j.out), plain(j.move)], ['', '', 'Einnahmen – Ausgaben', '', plain(j.profit), '', '', '']]
  }
  // Neutraliza fórmulas en textos; los importes propios (columnas indicadas) quedan como número.
  const csv = (rows, nums = [3, 4, 6]) => '\ufeff' + rows.map(r => r.map((v, i) =>
    '"' + ((!nums.includes(i) && /^\s*[=+@\-]/.test(v) ? "'" : '') + v).replaceAll('"', '""') + '"').join(';')).join('\r\n')

  return { AREAS, TARGET, MOVES, addMove, sheetMoney, importSheet, journal, journalRows, CATALOG, COMBOS, sum, euro, plain, de, qtyText, money, quantity, lineTotal, parseList, upgradeCatalog, womanCombo, flat, combo, priceOf, search, parseCodes, total, paid, left, when, nextNumber, validateSale, saveDraft, dropDraft, issue, storno, collect, addExpense, importProducts, kind, duplicates, view, flows, annual, closing, monthly, closingRows, csv }
})()
if (typeof module !== 'undefined') module.exports = Core
