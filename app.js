'use strict'
const $ = id => document.getElementById(id)
const { euro, de, total, paid, left } = Core
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') }
const uid = () => crypto.randomUUID()
const fresh = () => ({ entries: [], drafts: [], events: [], settings: { live: false, start: {}, catalog: Core.CATALOG, combos: true, products: '', target: Core.TARGET, sender: { Friseur: {}, DJ: {} }, cash: { Friseur: 0, DJ: 0 }, lastBackup: '' } })

let data, area = 'Friseur', tab = 'home', month = today().slice(0, 7), readOnly = false, busy = false
// Con qué Drive trabaja este aparato y hasta dónde está al día: dirección, clave, versión y lo último que tenían igual.
let link = null, shown = null
let pack = null, sale = null, spend = null, supplier = null, book = 'Libro', move = 'Einlage', timer

// DJ es la clave interna de la serie DAL; en pantalla se llama Eventos (incluye las clases de baile).
const LABEL = { DJ: 'Eventos' }, label = a => LABEL[a] || a
const isTest = () => !data.settings.live
const drafts = () => (data.drafts || []).filter(x => !!x.test === isTest())
// Señal de verdad: HEAD no pasa por la copia guardada de la app, así que responde el servidor o nadie.
async function online() {
  if (!navigator.onLine) return false
  if (location.protocol === 'file:') return true
  try { return (await fetch('manifest.webmanifest', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) })).ok } catch { return false }
}
const rows = () => Core.view(data, isTest())
const find = id => data.entries.find(r => r.id === id)
function toast(m) { $('toast').textContent = m; clearTimeout(timer); timer = setTimeout(() => $('toast').textContent = '', 6000) }
// Un solo proceso a la vez: un segundo toque se ignora mientras el primero termina.
async function once(f) {
  if (busy) return
  busy = true; $('toast').textContent = ''
  try { await f() } catch (e) { toast(e.message || 'Algo falló. No se guardó.') } finally { busy = false }
}
// Los cambios se aplican a una copia y solo valen si el guardado termina bien.
// De a uno: lo que llega del Drive en segundo plano no puede pisar otro cambio.
let chain = Promise.resolve()
const alone = f => { const p = chain.then(f); chain = p.catch(() => {}); return p }
const linked = () => !!link?.url && !link.off
async function keep(next, l, file) {
  await Store.save({ ...next, link: l }, file)
  data = next; link = l; Pdf.setLogos(data.settings.logos)
}
// Para poder reconstruir el historial: qué había antes en cada campo que cambió. Lo nuevo no tiene antes.
function before(a, b) {
  const old = new Map(a.entries.map(r => [r.id, r])), diff = (x, y, skip = []) => Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].filter(k => !skip.includes(k) && !Sync.same(x[k], y[k])).map(k => [k, x[k] ?? null]))
  const out = b.entries.flatMap(r => { const o = old.get(r.id), d = o ? diff(o, r) : null; return !o ? [{ id: r.id, nuevo: true }] : Object.keys(d).length ? [{ id: r.id, antes: d }] : [] })
  const s = diff(a.settings, b.settings, ['logos', 'gemini', 'products', 'catalog', 'suppliers'])
  return Object.keys(s).length ? [...out, { id: 'ajustes', antes: s }] : out
}
function changed(message, change) {
  if (readOnly) throw Error('Este aparato es solo de consulta. Las boletas se hacen en el teléfono.')
  const next = structuredClone(data), result = change(next)
  const was = before(data, next)
  next.events.push({ at: new Date().toISOString(), text: typeof message === 'function' ? message(result) : message, ...(was.length && { was }) })
  return { next, result }
}
// Los cambios se aplican a una copia y solo valen si el guardado termina bien. Al Drive van enseguida, por detrás.
const commit = (message, change, file) => alone(async () => {
  const { next, result } = changed(message, change)
  await keep(next, link, file); later()
  return result
})
// Lo que lleva número se confirma primero en el Drive, para que dos aparatos nunca usen el mismo.
async function numbered(message, change) {
  if (!linked()) return commit(message, change)
  for (let i = 0; i < 5; i++) {
    await sync()
    const done = await alone(async () => {
      const { next, result } = changed(message, change), out = await Drive.push(link, { rev: link.rev, box: await Store.pack(next) })
      if (out.conflict) return null
      await keep(next, { ...link, rev: out.rev, base: next }); later()
      return { result }
    })
    if (done) return done.result
  }
  throw Error('Otro aparato está anotando a la vez. Probá de nuevo en un momento.')
}

/* ---------- El Drive como base ---------- */
let syncing = null, soon, cloud = ''
const sync = () => syncing ||= bring().finally(() => { syncing = null })
async function bring() {
  for (let i = 0; i < 8 && linked(); i++) {
    const got = await Drive.pull(link, { rev: link.rev }).catch(async e => {
      // Se pegó en Google un código nuevo: este aparato se anota otra vez, sin que Ari tenga que hacer nada.
      if (!e.denied || !link.setup) throw e
      await Drive.enroll(link.url, link.setup, link.key, NAME); return Drive.pull(link, { rev: link.rev })
    })
    if (!got.rev && link.rev) throw Error('No encuentro los datos de la app en el Drive. Fijate si se borró "Buchhaltung App" y recuperala de la papelera.')
    if (got.rev > link.rev) {
      const theirs = await Store.unpack(got.box)
      await alone(async () => { if (linked() && got.rev > link.rev) await keep(Sync.merge(link.base, data, theirs), { ...link, rev: got.rev, base: theirs }) })
    }
    const mine = data
    if (!linked() || (link.base && Sync.same(mine, link.base))) return
    const out = await Drive.push(link, { rev: link.rev, box: await Store.pack(mine) })
    if (!out.conflict) await alone(async () => { if (linked() && out.rev > link.rev) await keep(data, { ...link, rev: out.rev, base: mine }) })
  }
}
const receiptName = r => [r.d, r.name, Core.plain(total(r))].join(' ') + (r.fileName?.match(/\.\w{1,5}$/)?.[0] || '')
async function sendReceipts() {
  for (const r of data.entries.filter(r => r.file && !r.inDrive && !r.voided)) {
    if (!await Store.hasFile(r.file)) continue
    const file = await Drive.put(link, { id: r.id, a: r.a, d: r.d, test: !!r.test, name: receiptName(r) }, await Store.file(r.file))
    await commit(`Comprobante de ${r.name} guardado en el Drive`, n => { n.entries.find(x => x.id === r.id).inDrive = file })
  }
}
// El comprobante puede haberse cargado en otro aparato: se trae una vez y queda guardado acá.
async function receiptFile(r) {
  if (await Store.hasFile(r.file)) return Store.file(r.file)
  if (!linked() || !r.inDrive) throw Error('El comprobante está en otro aparato y todavía no llegó al Drive.')
  const f = await Drive.get(link, { file: r.inDrive, id: r.id })
  if (r.hash && await Store.hash(f.bytes) !== r.hash) throw Error('El comprobante del Drive no es igual al original.')
  await Store.putFile(r.file, f.bytes, r.fileType || f.type)
  return Store.file(r.file)
}
const sent = {}
async function sendSheets() {
  const test = isTest(), all = rows()
  for (const year of new Set(all.map(r => Core.when(r).slice(0, 4)))) {
    const tabs = Sync.sheet(Core, all, year), mark = JSON.stringify([test, tabs])
    if (sent[year] === mark) continue
    await Drive.sheet(link, { year, test, tabs, rev: link.rev }); sent[year] = mark
  }
}
let working = null, again = false
// Trae, junta y manda. Se llama al abrir, después de cada cambio, al volver la señal y cada minuto.
function background() {
  if (!data || !linked()) return Promise.resolve()
  if (working) { again = true; return working }
  return working = (async () => {
    const before = data
    try {
      do { again = false; await sync(); await flushDrive(true); await sendReceipts(); await moveKey(); await sync(); await sendSheets() } while (again)
      cloud = `Guardado en el Drive a las ${new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}.`
    } catch (e) { cloud = e.net ? 'Sin conexión con el Drive. Lo que hagas queda en este aparato y se manda solo cuando vuelva.' : e.message }
    finally { working = null }
    if (data !== before) refresh()
    document.querySelectorAll('[data-cloud]').forEach(x => { x.textContent = cloud })
  })()
}
const later = () => { if (linked()) { clearTimeout(soon); soon = setTimeout(background, 1200) } }
// Muestra lo que llegó de otro aparato, sin borrar algo a medio escribir.
function refresh() {
  if (!['home', 'books'].includes(tab) || busy || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.querySelector('#view details[open]')) return
  const y = scrollY
  if (shown && find(shown)) detail(shown); else render()
  scrollTo(0, y)
}
const suppliers = () => data.settings.suppliers || []
async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type })
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }) } catch (e) { if (e.name === 'AbortError') return false; throw Error('No se pudo compartir. Tocá otra vez.') }
    return true
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return true
}

/* ---------- Drive ---------- */
let sending = false
const waiting = () => data.entries.filter(r => r.drive === 'wait')
// Se llama al crear un PDF de boletas. Cada una va en su archivo, una sola vez; sin señal, queda pendiente.
async function toDrive(list) {
  if (readOnly || !linked()) return
  const ids = new Set(list.filter(r => r.kind === 'sale' && !r.imported && !r.drive).map(r => r.id))
  if (ids.size) await commit(`${ids.size === 1 ? '1 boleta' : ids.size + ' boletas'} para guardar en el Drive`, n => n.entries.forEach(r => { if (ids.has(r.id)) r.drive = 'wait' }))
  await flushDrive()
}
async function flushDrive(quiet) {
  const to = link
  if (sending || readOnly || !linked() || !waiting().length) return
  sending = true
  const done = new Map(), tried = new Set()
  let fail = null, next
  try {
    while (!fail && (next = waiting().find(r => !tried.has(r.id)))) {
      tried.add(next.id)
      try { done.set(next.id, (await Drive.save(to, next, Pdf.single(next))).exists ? 'exists' : 'ok') } catch (e) { fail = e }
      if (tried.size % 5 === 0) toast(`Guardando en el Drive: ${tried.size} listas…`)
    }
    if (done.size) await commit(`${done.size === 1 ? '1 boleta guardada' : done.size + ' boletas guardadas'} en el Drive`, n => n.entries.forEach(r => { if (done.has(r.id)) r.drive = done.get(r.id) }))
  } finally { sending = false }
  if (fail && quiet) throw fail
  const clash = data.entries.filter(r => done.get(r.id) === 'exists').map(r => r.nr), left = waiting().length
  toast(fail ? `${fail.message} ${left === 1 ? 'Queda 1 boleta pendiente' : `Quedan ${left} boletas pendientes`}; la app lo intenta de nuevo sola.` : clash.length ? `En el Drive ya había otro archivo con el número ${clash.join(', ')}. No lo reemplacé.` : done.size === 1 ? 'Boleta guardada en el Drive.' : `${done.size} boletas guardadas en el Drive.`)
}
// El PDF se entrega ya, dentro del toque, y el Drive sigue por detrás.
function give(blob, name, list) {
  const p = deliver(blob, name)
  toDrive(list).catch(e => toast(e.message))
  return p
}
const DRIVE = { ok: '<p class="ok">Guardada en el Drive.</p>', wait: '<p class="soft">Falta guardarla en el Drive. La app lo hace sola cuando hay internet.</p>', exists: '<p class="bad">En el Drive ya había otro archivo con este número. No lo reemplacé.</p>' }

/* ---------- Entrada ---------- */
const REPLACE = '<label class="check"><input type="checkbox" name="sure" required> Entiendo que se reemplaza lo que hay ahora en este aparato</label>'
function lockScreen(exists, mode) {
  $('app').hidden = true; $('lock').hidden = false
  $('lock').innerHTML = `<h1>Buchhaltung</h1>` + (mode === 'join'
    ? `<p>Este aparato va a trabajar con los mismos datos que los otros.</p>
      <form data-form="join"><label>Enlace que copiaste en Ajustes<input name="link" required autocapitalize="off" spellcheck="false" autocomplete="off" value="${esc(invite)}"></label>
      <label>Tu clave de siempre<input type="password" name="pass" required autocomplete="current-password"></label>${exists ? REPLACE : ''}
      <button class="main wide">Conectar</button></form><button class="wide" data-act="lock">Volver</button>`
    : mode === 'copy'
    ? `<p>${exists ? 'La copia reemplaza todo lo que hay en este aparato.' : 'Elegí la copia y escribí la clave con la que la hiciste.'}</p>
      <form data-form="restore"><label>Archivo de la copia<input type="file" name="file" accept=".json,application/json" required></label>
      <label>Clave de la copia<input type="password" name="pass" required autocomplete="current-password"></label>
      ${exists ? REPLACE : ''}
      <button class="main wide">Abrir la copia</button></form><button class="wide" data-act="lock">Volver</button>`
    : exists
      ? `<form data-form="unlock"><label>Clave<input type="password" name="pass" required autocomplete="current-password"></label><button class="main wide">Entrar</button></form>
        <details><summary>Abrir una copia de seguridad</summary><button class="wide" data-act="restore-screen">Elegir copia</button></details>
        <details><summary>Usar los datos del Drive</summary><button class="wide" data-act="join-screen">Conectar con el enlace</button></details>`
      : `<p>Tus boletas y gastos, guardados solo en este aparato y cifrados.</p>
        <form data-form="create"><label>Elegí una clave (10 caracteres o más)<input type="password" name="pass" minlength="10" required autocomplete="new-password"></label>
        <label>Repetila<input type="password" name="again" required autocomplete="new-password"></label>
        <p class="note">Si perdés la clave, los datos no se pueden recuperar. Guardala en Contraseñas del iPhone.</p>
        <button class="main wide">Empezar</button></form><button class="wide" data-act="join-screen">Ya uso la app en otro aparato</button><p></p><button class="wide" data-act="restore-screen">Ya tengo una copia</button>`)
}
const NAME = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows' : 'Aparato'
// Lo que está a medio anotar se guarda cifrado en este aparato, para seguir después de una llamada o un bloqueo.
let kept = '', keptFile = '', saving, touched = Date.now()
const spendStarted = () => spend && (spend.name || spend.c || spend.text || spend.file)
async function keepWork() {
  if (!data || readOnly) return
  const g = spendStarted() ? spend : null, s = started() ? { ...sale, step: 'edit' } : null, file = g?.file
  const text = s || g ? JSON.stringify({ sale: s, spend: g && { ...g, file: file ? { name: file.name, type: file.type, hash: file.hash } : null } }) : ''
  if (text === kept) return
  kept = text
  const old = keptFile; keptFile = file?.hash || ''
  await Store.keepWork(text, keptFile === old ? undefined : file || null).catch(() => { kept = '' })
}
async function takeWork() {
  const w = !readOnly && await Store.work()
  if (!w) return
  if (w.sale && !find(w.sale.id)) sale = w.sale
  if (w.spend && !find(w.spend.id)) spend = w.spend
}
const LOCK = 5 * 60000
async function idle() {
  if (!data || busy || asking || tape || ear || Date.now() - touched < LOCK) return
  await keepWork(); location.reload()
}
for (const e of ['pointerdown', 'keydown', 'input']) addEventListener(e, () => { touched = Date.now(); clearTimeout(saving); saving = setTimeout(keepWork, 800) }, true)
document.addEventListener('visibilitychange', () => {
  // Lo que muestra el iPhone al cambiar de app no deja ver los libros.
  document.body.classList.toggle('away', document.hidden)
  if (document.hidden) keepWork(); else idle()
})
setInterval(idle, 15000)
async function enter({ link: l, ...d }) {
  // La 0.13 guardaba la conexión dentro de los ajustes; ahora es propia de cada aparato.
  if (d.settings.drive) { l ||= { ...d.settings.drive, rev: 0, off: true }; delete d.settings.drive }
  data = d; link = l || null; Pdf.setLogos(data.settings.logos); readOnly = !linked() && (await Store.role()) === 'consulta'
  $('lock').hidden = true; $('lock').innerHTML = ''; $('app').hidden = false
  navigator.storage?.persist?.(); touched = Date.now()
  await takeWork()
  go('home')
  background()
}

/* ---------- Pantallas ---------- */
const TABS = { home: 'Inicio', sale: 'Anotar', spend: 'Gasto', books: 'Libros', settings: 'Ajustes' }
function go(t) { if (tape && t !== 'chat') { tape.dropped = true; tape.stop() } tab = t; render(); scrollTo(0, 0) }
const cloudLine = () => linked() ? `<p class="soft" data-cloud role="status">${esc(cloud || 'Poniéndose al día con el Drive…')}</p>` : ''
function render() {
  shown = null
  $('banner').textContent = readOnly ? 'Solo consulta · las boletas se hacen en el teléfono' : isTest() ? 'Modo prueba · las boletas salen como ENTWURF' : ''
  $('tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}"${k === tab || (k === 'spend' && tab === 'suppliers') || (k === 'sale' && tab === 'chat') ? ' aria-current="page"' : ''}>${v}</button>`).join('')
  $('view').innerHTML = { home, chat: chatView, sale: saleView, spend: spendView, books: booksView, settings: settingsView, suppliers: suppliersView }[tab]()
  if (tab === 'sale' && sale?.step === 'edit') totals()
}
const seg = (act, value, options) => `<div class="seg">${options.map(o => `<button type="button" data-act="${act}" data-v="${o}" aria-pressed="${o === value}">${label(o)}</button>`).join('')}</div>`
const monthInput = () => `<label>Mes<input type="month" data-change="month" value="${month}"></label>`

function rowButton(r) {
  const open = left(r), out = r.kind === 'expense', what = r.nr || (out ? 'Gasto' : Core.MOVES[r.name])
  return `<button data-act="detail" data-id="${r.id}"><span>${esc(r.name)}<small>${esc(what)} · ${de(r.d)}${r.canceledBy ? ' · anulada' : open ? out ? ' · falta pagar' : ' · falta cobrar' : ''}</small></span><b>${out ? '−' : ''}${euro(total(r))}</b></button>`
}
function home() {
  const all = rows(), mine = all.filter(r => r.a === area), f = Core.flows(mine).filter(x => x.d.startsWith(month))
  const income = Core.sum(f.filter(x => x.r.kind === 'sale').map(x => x.n)), costs = 0 - Core.sum(f.filter(x => x.r.kind === 'expense').map(x => x.n))
  const open = mine.filter(r => r.kind === 'sale' && left(r) > 0), owed = mine.filter(r => r.kind === 'expense' && left(r) > 0), cash = Core.closing(all, area, month, data.settings.cash[area] || 0), year = month.slice(0, 4), a = Core.annual(all, year), T = data.settings.target
  const level = a >= T ? 'Llegaste al objetivo.' : a >= T * .98 ? 'Estás muy cerca del objetivo.' : a >= T * .92 ? 'Te acercás al objetivo.' : a >= T * .8 ? 'Pasaste el 80 % del objetivo.' : ''
  const last = data.settings.lastBackup, days = last ? Math.floor((Date.now() - Date.parse(last)) / 864e5) : null
  const list = mine.filter(r => Core.when(r).startsWith(month)).sort((x, y) => y.d.localeCompare(x.d) || (y.nr || '').localeCompare(x.nr || ''))
  return `${seg('area', area, ['Friseur', 'DJ', 'Privado'])}${monthInput()}${cloudLine()}
    ${data.entries.length && !readOnly && !linked() && (days === null || days >= 7) ? `<div class="note row between"><span class="grow">${days === null ? 'Todavía no hiciste una copia de seguridad.' : `La última copia es de hace ${days} días.`}</span><button data-act="backup">Hacer copia</button></div>` : ''}
    ${started() ? `<button class="main wide" data-tab="sale">Seguir con ${sale.name.trim() ? 'la boleta de ' + esc(sale.name.trim()) : 'la boleta a medio anotar'}</button><p></p>` : ''}${spendStarted() ? `<button class="wide" data-tab="spend">Seguir con el gasto${spend.name ? ' de ' + esc(spend.name) : ''}</button><p></p>` : ''}
    ${draftList()}
    ${mine.some(r => r.review?.length) ? `<h2>Pagos para revisar</h2><p class="soft">Llegaron desde dos aparatos y pasaban el total. No los conté dos veces.</p><div class="list">${mine.filter(r => r.review?.length).map(rowButton).join('')}</div>` : ''}
    <div class="box nums">${area === 'Privado' ? '' : `<div><small>Cobrado</small><b>${euro(income)}</b></div>`}<div><small>Gastos</small><b>${euro(costs)}</b></div>${area === 'Privado' ? '' : `<div><small>Ganancia</small><b>${euro(income - costs)}</b></div><div><small>En caja</small><b>${euro(cash.end)}</b></div><div><small>Por cobrar</small><b>${euro(Core.sum(open.map(left)))}</b></div>`}<div><small>Por pagar</small><b>${euro(Core.sum(owed.map(left)))}</b></div></div>
    ${area === 'Privado' ? '' : `<div class="box"><div class="row between"><small>Cobrado en ${year}, Friseur y Eventos</small><small>objetivo ${euro(T)}</small></div><b>${euro(a)}</b><progress aria-label="Avance del objetivo anual" max="${T}" value="${Math.max(0, a)}"></progress>${level ? `<div class="note">${level} Hablalo con el Steuerberater.</div>` : ''}</div>`}
    ${open.length ? `<h2>Falta cobrar</h2><div class="list">${open.map(rowButton).join('')}</div>` : ''}
    ${owed.length ? `<h2>Falta pagar</h2><div class="list">${owed.map(rowButton).join('')}</div>` : ''}
    <h2>Este mes</h2>${list.length ? `<div class="list">${list.map(rowButton).join('')}</div>` : '<p class="soft">No hay movimientos en este mes.</p>'}`
}

function draftList() {
  const list = drafts()
  return list.length ? `<h2>Borradores sin número</h2><p class="soft">Todavía no están en el libro ni cuentan en la caja. Tocá uno para anotarlo con internet.</p><div class="list">${list.map(x => `<button data-act="draft-open" data-id="${x.id}"><span>${esc(x.name || 'Sin nombre')}<small>${label(x.a)} · ${de(x.d)}</small></span><b>${euro(formTotal(x))}</b></button>`).join('')}</div>` : ''
}

/* ---------- Asistente ---------- */
// La conversación vive solo mientras la app está abierta: no se guarda ni se sincroniza.
let talk = { lines: [], history: [] }, asking = false, tape = null, spending = false
// Con el Drive conectado, Gemini se llama desde el Google de Ari y la clave no está en ningún aparato. Sin Drive, directo.
function via() {
  const g = data.settings.gemini, model = g?.model || Gemini.MODEL
  if (g?.key) return Gemini.direct(g.key, model)
  return g?.far && linked() ? body => Drive.gemini(link, { model, body }) : null
}
// La clave que haya quedado en el aparato pasa a Google. Si todavía no se puede, sigue como estaba.
async function moveKey() {
  const g = data.settings.gemini
  if (!g?.key) return
  try { await Gemini.check(Drive.secret(link, { secret: g.key, model: g.model || Gemini.MODEL })) } catch { return }
  await commit('Clave de Gemini guardada en Google y borrada de la app', n => { if (n.settings.gemini?.key === g.key) n.settings.gemini = { model: g.model, far: true } })
}
const areaKey = a => a === 'Eventos' ? 'DJ' : a
function chatView() {
  if (!via()) return '<h1>Asistente</h1><p>Primero conectá Gemini en Ajustes.</p><button class="main wide" data-tab="settings">Ir a Ajustes</button>'
  const ready = sale && (sale.items.length || sale.name)
  return `<h1>Asistente</h1>
    <div class="chat" role="log" aria-live="polite">${talk.lines.length ? talk.lines.map(l => `<p class="${l.me ? 'me' : ''}">${esc(l.t).replaceAll('\n', '<br>')}</p>`).join('') : '<p>Contame qué hiciste y armo la boleta. También podés preguntarme, por ejemplo, cuánto falta cobrar.</p>'}${asking ? '<p>Pensando…</p>' : ''}</div>
    ${ready ? `<div class="box"><div class="row between"><b>${esc(sale.name || 'Falta el cliente')}</b><span>${label(sale.a)} · ${sale.method}</span></div><small>${de(sale.d)}</small>${sale.items.map(i => `<div class="row between"><span class="grow">${i.qt === '1' ? '' : esc(i.qt) + ' × '}${esc(i.t)}</span><b class="num">${i.ut ? esc(i.ut) + ' €' : '<span class="bad">falta precio</span>'}</b></div>`).join('')}
      <div class="total"><span>Total</span><span class="num">${euro(formTotal(sale))}</span></div><button class="main wide" data-act="chat-issue">Anotar en el libro</button><p></p><button class="wide" data-tab="sale">Cambiar a mano</button></div>` : ''}
    ${spending && spend ? `<div class="box"><b>Gasto: ${esc(spend.name)}</b><p>${esc(spend.c || 'falta el importe')} € · ${label(spend.a)} · ${esc(spend.text)}</p><button class="main wide" data-tab="spend">Revisar y agregar la foto</button></div>` : ''}
    <button class="wide mic" id="tape" data-act="tape" aria-pressed="${!!tape}"${asking ? ' disabled' : ''}>${tape ? 'Te escucho… tocá para mandar' : '🎤 Tocá y hablá'}</button>
    <form data-form="chat" class="row"><input class="grow" name="text" aria-label="Escribir a Gemini" placeholder="O escribí acá" autocomplete="off" enterkeyhint="send"><button${asking ? ' disabled' : ''}>Mandar</button></form>
    <div class="row between"><label class="check"><input type="checkbox" data-change="aloud"${localStorage.getItem('leer') === 'no' ? '' : ' checked'}> Leer la respuesta cuando hablo</label>${talk.lines.length ? '<button data-act="chat-new">Empezar de nuevo</button>' : ''}</div>`
}
const chatContext = () => {
  const price = s => s.u != null ? Core.plain(s.u) : s.tiers?.length ? s.tiers.map((u, i) => `${i + 1} = ${Core.plain(u)}`).join(', ') : 'preguntar' + (s.hint ? ` (${s.hint})` : '')
  const now = sale ? { area: label(sale.a), cliente: sale.name, pago: sale.method, fecha: sale.d, tiene_direccion: !!sale.addr, renglones: sale.items.map(i => ({ descripcion: i.t, cantidad: i.qt, precio: i.ut || null })) } : 'vacía'
  return { today: `${new Date().toLocaleDateString('es', { weekday: 'long' })} ${today()}`, services: catalog().map(s => `${s.name}${CHIP[s.code] ? ` (${CHIP[s.code]})` : ''}; ${price(s)}`).join('\n'), products: products().map(p => `${p.name}; ${price(p)}`).join('\n'), sale: JSON.stringify(now) }
}
// Lo que manda Gemini se revisa como si lo hubiera escrito una persona apurada.
const cents = (x, max = 1e7) => { const c = Math.round(Number(x) * 100); return x != null && Number.isFinite(c) && c >= 0 && c <= max ? c : null }
const day = d => /^\d{4}-\d\d-\d\d$/.test(d || '') && !isNaN(Date.parse(d)) && d <= today() ? d : null
const short = (s, n) => String(s ?? '').trim().slice(0, n)
const chatTools = {
  poner_boleta(x) {
    const a = areaKey(x.area) === 'DJ' ? 'DJ' : 'Friseur', name = short(x.cliente, 80), known = rows().find(r => r.kind === 'sale' && Core.flat(r.name) === Core.flat(name))?.name
    if (!Array.isArray(x.renglones) || x.renglones.length > 40) throw Error('Faltan los renglones.')
    const items = x.renglones.map(i => {
      const t = short(i.descripcion, 60), hit = l => l.find(s => Core.flat(s.name) === Core.flat(t)), s = a === 'Friseur' && !i.producto && hit(catalog()), p = !s && hit(offers()), q = cents(i.cantidad ?? 1, 1e5), u = cents(i.precio)
      if (!t || !q) throw Error('Un renglón no tiene descripción o cantidad.')
      return { q, t: (s || p)?.name || t, u: u != null ? Core.priceOf(unit(u), s?.tiers || []) : (s || p)?.u ?? null, hint: s?.hint, tiers: s?.tiers, k: p || i.producto ? 'p' : '' }
    })
    if (!sale || sale.step === 'review') sale = { ...(sale || newSale()), step: 'edit' }
    const other = name && Core.flat(name) !== Core.flat(sale.name)
    Object.assign(sale, { a, items: [], codes: '', ...(name && { name: known || name }), ...(x.direccion ? { addr: short(x.direccion, 200) } : other && { addr: '' }), ...(day(x.fecha) && { d: x.fecha }), ...(['Bar', 'Überweisung'].includes(x.pago) && { method: x.pago }), ...(typeof x.sin_pagar === 'boolean' && { unpaid: x.sin_pagar }) })
    items.forEach(addItem); knownAddress()
    const miss = [!sale.name && 'cliente', !items.length && 'servicios', ...items.filter(i => i.u == null).map(i => 'precio de ' + i.t), a === 'DJ' && !sale.addr && 'dirección', x.fecha && !day(x.fecha) && 'una fecha válida que no sea futura', !x.pago && 'confirmar la forma de pago'].filter(Boolean)
    return { total: euro(formTotal(sale)), renglones: sale.items.map(i => ({ descripcion: i.t, cantidad: i.qt, precio: i.ut || null })), pago: sale.method, fecha: sale.d, falta: miss }
  },
  poner_gasto(x) {
    const c = cents(x.importe), old = suppliers().find(s => Core.flat(s.name) === Core.flat(short(x.proveedor, 80)))
    if (spend?.file && !spending) throw Error('Ari tiene otro gasto a medio cargar. Pedile que lo termine primero.')
    spend = { ...newSpend(), file: spend?.file || null, a: ['Friseur', 'DJ', 'Privado'].includes(areaKey(x.area)) ? areaKey(x.area) : 'Friseur', name: old?.name || short(x.proveedor, 80), text: short(x.que, 80) || old?.text || '', c: c ? Core.plain(c) : '', d: day(x.fecha) || today(), method: ['Bar', 'Überweisung'].includes(x.pago) ? x.pago : old?.method || 'Bar', account: old?.account || '' }
    spending = true
    return { listo: true, falta: [!c && 'importe', !spend.text && 'qué se compró', !x.pago && !old && 'forma de pago', 'foto del comprobante'].filter(Boolean) }
  },
  consultar(x) {
    const from = String(x.desde), to = String(x.hasta), a = x.area && areaKey(x.area), q = Core.flat(short(x.buscar, 60)), all = rows().filter(r => ['sale', 'expense'].includes(r.kind) && (a ? r.a === a : r.a !== 'Privado') && (!x.tipo || (x.tipo === 'gastos') === (r.kind === 'expense')) && (!q || Core.flat([r.name, r.nr, ...r.items.map(i => i.t)].join(' ')).includes(q)))
    if (![from, to].every(d => /^\d{4}-\d\d-\d\d$/.test(d))) throw Error('Las fechas van como AAAA-MM-DD.')
    const inside = d => d >= from && d <= to, found = all.filter(r => (x.pendientes ? left(r) > 0 : true) && inside(r.d)).sort((p, r) => r.d.localeCompare(p.d)), of = k => found.filter(r => r.kind === k), f = Core.flows(all).filter(y => inside(y.d)), sum = k => Core.sum(f.filter(y => y.r.kind === k).map(y => y.n))
    return { modo: isTest() ? 'datos de prueba' : 'datos reales', cobrado_en_esas_fechas: euro(sum('sale')), pagado_en_gastos_en_esas_fechas: euro(0 - sum('expense')), boletas: of('sale').length, total_boletas: euro(Core.sum(of('sale').map(total))), falta_cobrar: euro(Core.sum(of('sale').map(left))), gastos: of('expense').length, total_gastos: euro(Core.sum(of('expense').map(total))), falta_pagar: euro(Core.sum(of('expense').map(left))),
      ...(!a && { incluye: 'Friseur y Eventos, sin Privado' }), ...((x.detalle || q || x.pendientes) && { lineas: found.slice(0, 40).map(r => ({ fecha: r.d, numero: r.nr, nombre: r.name, area: label(r.a), que: r.items.map(i => i.t).join(' + '), total: euro(total(r)), falta: left(r) ? euro(left(r)) : undefined })) }), ...(found.length > 40 && { aviso: `Hay ${found.length} líneas; van las 40 últimas. Los totales son de todas.` }) }
  }
}
const showChat = () => { if (tab !== 'chat') return; render(); document.querySelector('.chat').lastElementChild?.scrollIntoView({ block: 'nearest' }) }
async function tell(parts, line, spoken) {
  if (asking) return
  if (readOnly) throw Error('Este aparato es solo de consulta.')
  const mine = talk, road = via()
  if (!road) throw Error('Primero conectá Gemini en Ajustes.')
  asking = true; mine.lines.push({ me: true, t: line }); showChat()
  try {
    const r = await Gemini.ask({ via: road, history: mine.history, parts, context: chatContext, run: (n, x) => { if (mine !== talk) return { error: 'Ari empezó otra conversación.' }; if (!Object.hasOwn(chatTools, n)) throw Error('Esa herramienta no existe.'); return chatTools[n](x) } })
    mine.history = r.history; mine.lines.push({ t: r.text })
    if (spoken && mine === talk && localStorage.getItem('leer') !== 'no') say(r.text)
  } catch (e) { mine.lines.push({ t: e.message }) } finally { asking = false; showChat() }
}
function say(t) {
  if (!window.speechSynthesis) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(t); u.lang = 'es-ES'; speechSynthesis.speak(u)
}
async function record() {
  if (tape) return tape.stop()
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error('Este navegador no deja grabar. Usá el micrófono del teclado en el recuadro de abajo.')
  // El iPhone solo deja hablar después si se lo despierta dentro del toque.
  if (window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance('')) }
  let stream
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { throw Error('No tengo permiso para el micrófono. Activalo, o usá el micrófono del teclado en el recuadro de abajo.') }
  const chunks = [], me = tape = new MediaRecorder(stream), end = setTimeout(() => me.state === 'recording' && me.stop(), 90000), at = Date.now()
  me.ondataavailable = e => chunks.push(e.data)
  me.onstop = async () => {
    clearTimeout(end); stream.getTracks().forEach(t => t.stop()); tape = null; showChat()
    if (me.dropped || tab !== 'chat') return
    if (Date.now() - at < 600) return toast('Fue muy corto. Tocá, hablá y volvé a tocar.')
    let part
    try { part = await Gemini.audio(new Blob(chunks, { type: me.mimeType })) } catch { return toast('No pude leer la grabación. Probá otra vez o escribila.') }
    tell([part], '🎤 Mensaje de voz', true).catch(e => toast(e.message))
  }
  me.start(); showChat()
}

/* ---------- Boleta ---------- */
const newSale = () => ({ id: uid(), step: 'edit', a: area === 'DJ' ? 'DJ' : 'Friseur', name: '', addr: '', d: today(), method: 'Bar', items: [], codes: '' })
// Un archivo creado antes de los combos los recibe solo, hasta que se guarden los Ajustes.
const catalogText = () => (data.settings.combos ? '' : Core.COMBOS + '\n') + Core.upgradeCatalog(data.settings.catalog)
const CHIP = { combo1: 'Mujer 1 corto', combo2: 'Mujer 2 melena', combo3: 'Mujer 3 largo', combo4: 'Mujer 4 extra largo', 'w+hs+st': 'Combo hombre' }
const catalog = () => Core.parseList(catalogText())
const products = () => Core.parseList(data.settings.products || '')
// La lista de Ajustes y, detrás, lo que ya se vendió alguna vez y no está en ella.
function offers() {
  const list = products(), seen = new Set(list.map(p => p.name.toLowerCase()))
  for (const r of rows().toReversed()) if (r.kind === 'sale' && !r.stornoOf) for (const i of r.items) if (i.k === 'p' && !seen.has(i.t.toLowerCase())) { seen.add(i.t.toLowerCase()); list.push({ code: '', name: i.t, u: r.imported ? null : i.u }) }
  return list
}
let found = []
function showProducts() {
  const box = $('product-list'), text = $('product').value.trim()
  found = Core.search(offers(), text)
  const more = text && !found.some(p => p.name.toLowerCase() === text.toLowerCase()) ? `<button type="button" data-act="product-new"><span>Agregar «${esc(text)}»<small>No está en la lista. Le ponés el precio vos.</small></span></button>` : ''
  box.innerHTML = found.map((p, i) => `<button type="button" data-act="product" data-i="${i}"><span>${esc(p.name)}</span><b>${p.u == null ? '' : euro(p.u)}</b></button>`).join('') + more || '<p class="soft">Todavía no hay productos cargados. Escribí el nombre, o cargá la lista en Ajustes.</p>'
  box.hidden = false
}
const unit = u => u == null ? '' : Core.plain(u).replace(',00', '')
const addItem = i => sale.items.push({ qt: Core.qtyText(i.q), t: i.t, ut: unit(i.u), hint: i.hint || '', tiers: i.tiers || [], k: i.k || '', known: i.known !== false })

/* ---------- Voz ---------- */
// La app instalada en el iPhone no puede escuchar por sí misma; ahí se usa el micrófono del teclado.
const Listener = window.SpeechRecognition || window.webkitSpeechRecognition
const canListen = () => !!Listener && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches)
let ear = null, deaf = false
const understand = text => Voice.parse(text, catalog(), offers(), [...new Set(data.entries.filter(r => r.kind === 'sale').map(r => r.name))], sale.a)
function voicePreview() {
  const text = $('heard').value.trim(), r = understand(text)
  $('understood').innerHTML = !text ? '' : [r.name && `Cliente: ${r.name}`, ...r.items.map(i => `${Core.qtyText(i.q)} × ${i.t}: ${i.u != null ? euro(i.u) : i.tiers?.length ? `elegí ${i.tiers.map(unit).join(', ').replace(/, (?=[^,]*$)/, ' o ')} €` : 'falta el precio'}`), r.method && `Pago: ${r.method}`, r.unpaid && 'Todavía no pagó'].filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('') + (r.unknown.length ? `<p class="bad">No entendí: ${esc(r.unknown.join(', '))}</p>` : '')
}
function voiceState(on) {
  $('mic').textContent = on ? 'Escuchando… tocá para terminar' : '🎤 Dictar'; $('mic').setAttribute('aria-pressed', on)
}
function voiceKeyboard(why) {
  $('voice').hidden = false; $('voice-help').textContent = `${why}Tocá el micrófono del teclado y hablá. Cuando cierres el teclado, se carga solo.`; $('heard').focus()
}
function voiceApply() {
  const text = $('heard').value.trim()
  if (!text) throw Error('No escuché nada. Probá otra vez.')
  const r = understand(text)
  if (!r.items.length && !r.name && !r.method && !r.unpaid) throw Error('No reconocí ningún servicio. Probá, por ejemplo: "combo 2 mujer y color 60".')
  sale.a = r.area; if (r.name) { sale.name = r.name; knownAddress() }
  if (r.method) sale.method = r.method
  if (r.unpaid) sale.unpaid = true
  r.items.forEach(addItem); render()
  document.querySelectorAll('.item')[sale.items.findIndex(i => !i.ut)]?.scrollIntoView({ block: 'center' })
  const miss = r.items.filter(i => i.u == null).map(i => i.t)
  toast([r.unknown.length && `No entendí: ${r.unknown.join(', ')}.`, miss.length && `Elegí el precio de ${miss.join(', ')}.`].filter(Boolean).join(' ') || 'Listo. Revisá antes de anotar.')
}
function listen() {
  if (ear) return ear.stop()
  if (deaf || !canListen()) return voiceKeyboard('')
  const me = ear = new Listener(), box = $('heard')
  let refused = false
  me.lang = localStorage.getItem('voz') === 'Deutsch' ? 'de-DE' : 'es-ES'; me.interimResults = true; me.continuous = true
  $('voice').hidden = false; $('voice-help').textContent = 'Por ejemplo: "cliente Ana, combo 2 mujer y color 60, efectivo".'; box.value = ''; voicePreview(); voiceState(true)
  me.onresult = e => { if (!box.isConnected) return me.abort(); box.value = Array.from(e.results, r => r[0].transcript.trim()).join(' '); voicePreview() }
  me.onerror = e => { if (!['no-speech', 'aborted'].includes(e.error)) { refused = true; deaf = e.error !== 'network' } }
  me.onend = () => {
    ear = null
    if (!box.isConnected) return
    voiceState(false)
    if (refused && !box.value.trim()) return voiceKeyboard('El navegador no me deja escuchar. ')
    setTimeout(() => once(async () => voiceApply()))
  }
  try { me.start() } catch { ear = null; deaf = true; voiceState(false); voiceKeyboard('El navegador no me deja escuchar. ') }
}

function saleView() {
  if (!sale) sale = newSale()
  if (sale.step === 'review') return reviewView()
  const names = [...new Map(data.entries.filter(r => r.kind === 'sale' && r.a === sale.a).map(r => [r.name.toLowerCase(), r.name])).values()]
  return `<h1>Anotar</h1>${seg('sale-area', sale.a, ['Friseur', 'DJ'])}
    ${via() && !readOnly ? '<button type="button" class="main wide mic" data-tab="chat">✨ Hablar con Gemini</button>' : ''}
    <button type="button" id="mic" class="wide mic" data-act="voice" aria-pressed="false">🎤 Dictar</button>
    <div id="voice" class="box" hidden>${canListen() ? seg('voice-lang', localStorage.getItem('voz') || 'Español', ['Español', 'Deutsch']) : ''}<p id="voice-help" class="soft"></p><textarea id="heard" aria-label="Lo que dijiste" rows="2"></textarea><div id="understood"></div><button type="button" class="main wide" data-act="voice-apply">Poner</button></div>
    <form data-form="review" autocomplete="off">
    <label>Cliente<input data-s="name" value="${esc(sale.name)}" list="clients" maxlength="80"></label><datalist id="clients">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    ${sale.a === 'DJ' ? `<label>Dirección del cliente<textarea data-s="addr" maxlength="200">${esc(sale.addr)}</textarea></label>` : `<details${sale.addr ? ' open' : ''}><summary>Agregar dirección</summary><textarea data-s="addr" aria-label="Dirección del cliente" maxlength="200">${esc(sale.addr)}</textarea></details>`}
    <label>Fecha del servicio<input type="date" data-s="d" value="${sale.d}" max="${today()}"></label>
    ${sale.a === 'Friseur' ? `<h2>Servicios</h2><div class="chips">${catalog().map((s, i) => ({ s, i })).filter(x => x.s.code !== 'w+sch+fön').sort((a, b) => !!CHIP[b.s.code] - !!CHIP[a.s.code]).map(({ s, i }) => `<button type="button" data-act="service" data-i="${i}">${esc(CHIP[s.code] || s.code)}</button>`).join('')}</div>
    <div class="row"><input class="grow" aria-label="Escribir códigos" placeholder="combo 1 mujer, fb+kur" data-s="codes" value="${esc(sale.codes)}" autocapitalize="off" autocorrect="off" spellcheck="false"><button type="button" data-act="codes">Agregar</button></div>
    <label>Producto<input id="product" placeholder="Tocá o escribí el nombre" maxlength="60" autocorrect="off" spellcheck="false" enterkeyhint="done"></label><div id="product-list" class="list pick" hidden></div>` : '<h2>Detalle</h2>'}
    <div id="items">${sale.items.map(itemRow).join('')}</div>
    <button type="button" class="wide" data-act="blank">Agregar otro renglón</button>
    <div class="total"><span>Total</span><span id="sum" class="num"></span></div>
    ${seg('method', sale.method, ['Bar', 'Überweisung'])}
    ${sale.method === 'Bar' ? `<label class="check"><input type="checkbox" data-change="unpaid"${sale.unpaid ? ' checked' : ''}> Todavía no me pagó</label>` : ''}
    <button class="main wide">Revisar y anotar</button></form><p></p>
    ${readOnly ? '' : `<button class="wide" data-act="draft-save">Guardar como borrador</button>`}${drafts().some(x => x.id === sale.id) ? '<p></p><button class="danger wide" data-act="draft-drop">Borrar este borrador</button>' : ''}`
}
const itemRow = (i, n) => `<div class="item"><label class="desc">Descripción<input data-n="${n}" data-f="t" maxlength="60" value="${esc(i.t)}"></label><label>Cant.<input data-n="${n}" data-f="qt" inputmode="decimal" value="${esc(i.qt)}"></label><label>Precio €<input data-n="${n}" data-f="ut"${i.tiers?.length ? ' data-change="tier"' : ''} inputmode="decimal" value="${esc(i.ut)}"></label><label class="check"><input type="checkbox" data-n="${n}" data-f="k"${i.k ? ' checked' : ''}> Producto</label><button type="button" data-act="remove" data-i="${n}" aria-label="Quitar ${esc(i.t || 'renglón')}">✕</button>${i.tiers?.length ? `<div class="tiers">${i.tiers.map((u, k) => `<button type="button" data-act="tier" data-i="${n}" data-k="${k}" aria-pressed="${i.ut === unit(u)}">${i.tiers.length > 3 ? `<small>${k + 1}</small> ` : ''}${unit(u)} €</button>`).join('')}</div>` : i.hint ? `<small>Precio: ${esc(i.hint)}</small>` : ''}${i.known ? '' : '<small class="bad">Código que no conozco. Sale tal como está escrito.</small>'}</div>`
function formTotal(form) {
  let c = 0
  for (const i of form.items) try { c += Core.lineTotal({ q: Core.quantity(i.qt), u: Core.priceOf(i.ut, i.tiers) }) } catch {}
  return c
}
// Cliente conocido: recupera su dirección si todavía no hay una.
function knownAddress() {
  const old = !sale.addr && data.entries.findLast(r => r.kind === 'sale' && r.a === sale.a && r.addr && r.name.toLowerCase() === sale.name.trim().toLowerCase())
  if (old) sale.addr = old.addr
  return !!old
}
const totals = () => { $('sum').textContent = euro(formTotal(sale)) }
const started = () => sale && (sale.name.trim() || sale.codes.trim() || sale.items.length)
async function keepDraft(message) {
  const form = { ...sale, test: isTest() }
  await commit(`Borrador ${form.name.trim() || 'sin nombre'}`, n => Core.saveDraft(n, form))
  sale = null; go('home'); toast(message)
}
function draft() {
  const items = sale.items.filter(i => i.t.trim() || i.ut.trim()).map(i => {
    if (!i.ut.trim()) throw Error(`Falta el precio de "${i.t}".`)
    return { q: Core.quantity(i.qt), t: i.t.trim(), u: Core.priceOf(i.ut, i.tiers), ...(i.k && { k: 'p' }) }
  })
  const r = { id: sale.id, a: sale.a, name: sale.name.trim(), addr: sale.addr.trim(), d: sale.d, issued: today(), method: sale.method, ...(sale.unpaid && sale.method === 'Bar' && { unpaid: true }), items, test: isTest(), from: { ...data.settings.sender[sale.a] } }
  Core.validateSale(r)
  return r
}
function paper(r) {
  return `<div class="box"><div class="row between"><b>${r.nr ? esc(r.nr) : 'Vista previa'}</b><span>${de(r.issued)}</span></div>
    <p>${esc(r.name)}${r.addr ? '<br>' + esc(r.addr).replaceAll('\n', '<br>') : ''}<br><small>Servicio del ${de(r.d)} · ${r.method}</small></p>
    <div class="list">${r.items.map(i => `<button type="button" disabled><span>${Core.qtyText(i.q)} × ${esc(i.t)}</span><b>${euro(Core.lineTotal(i))}</b></button>`).join('')}</div>
    <div class="total"><span>Gesamtbetrag</span><span class="num">${euro(total(r))}</span></div></div>`
}
function reviewView() {
  const r = draft(), dup = Core.duplicates(data, { ...r, kind: 'sale' })
  return `<h1>Revisar</h1>${paper(r)}
    ${dup.length ? `<div class="note">Ya hay una boleta igual (${esc(dup[0].nr)}): mismo cliente, fecha e importe.</div>` : ''}
    ${r.a === 'Friseur' && total(r) > 25000 && !r.addr ? '<div class="note">Pasa los 250 €. Normalmente hace falta la dirección del cliente.</div>' : ''}
    <p class="soft">${!navigator.onLine ? 'Sin internet no se asigna número: queda como borrador y no cuenta como cobrada.' : `${r.unpaid ? 'Queda por cobrar. No entra en la caja hasta que la marques cobrada.' : r.method === 'Bar' ? `Queda cobrada en efectivo el ${de(r.d)}.` : 'Queda por cobrar hasta que entre la transferencia.'} Número: ${esc(Core.nextNumber(data, r.a, r.issued.slice(0, 4), r.test))}${linked() ? ' (se confirma en el Drive al anotar)' : ''}`}</p>
    <button class="main wide" data-act="issue">${navigator.onLine ? 'Anotar en el libro' : 'Guardar como borrador'}</button><p></p><button class="wide" data-act="edit">Corregir</button>`
}

// Lo que no es una boleta hecha acá se anula sin Stornorechnung.
const plainVoid = r => r.kind !== 'sale' || r.imported
// Se imprimen las boletas y los PDF recibidos. De una foto ya existe el papel.
const printable = r => r.kind === 'sale' ? !r.imported : r.kind === 'expense' && r.fileType === 'application/pdf'

/* ---------- Detalle ---------- */
function detail(id) {
  shown = id
  const r = find(id), out = r.kind === 'expense', isMove = r.kind === 'move', sales = rows().filter(x => x.kind === 'sale' && !x.imported && x.id !== id).sort((a, b) => b.issued.localeCompare(a.issued) || b.nr.localeCompare(a.nr)).slice(0, 40)
  $('view').innerHTML = `<button data-tab="${tab}">Volver</button><h1>${isMove ? 'Movimiento' : out ? 'Gasto' : r.stornoOf ? 'Anulación' : 'Boleta'}</h1>${paper(r)}
    ${r.canceledBy ? `<div class="note">Anulada con ${esc(r.canceledBy)}.</div>` : ''}${r.stornoOf ? `<div class="note">Anula la boleta ${esc(r.stornoOf)}.</div>` : ''}
    ${r.review?.length ? `<div class="note">Pago repetido desde otro aparato: ${r.review.map(p => `${euro(p.c)} el ${de(p.d)}`).join(', ')}. No lo conté.${readOnly ? '' : `<p></p><button data-act="review-ok" data-id="${id}">Entendido</button>`}</div>` : ''}
    ${isMove ? '' : `<p>${r.pay.map(p => `${out ? 'Pagado' : p.c < 0 ? 'Devuelto' : 'Cobrado'} el ${de(p.d)}: ${euro(Math.abs(p.c))}`).join('<br>') || (r.canceledBy || r.stornoOf ? 'Sin movimiento de dinero.' : out ? 'Todavía no se pagó.' : 'Sin cobros.')}</p>
      ${out ? '' : r.imported ? '<p class="soft">Viene de tu planilla. El PDF original está en Drive.</p>' : `<button class="main wide" data-act="pdf" data-id="${id}">Hacer la boleta</button>${linked() ? DRIVE[r.drive] || '' : ''}`}
      ${left(r) > 0 && !readOnly ? `<h2>${out ? 'Pago' : 'Cobro'}</h2><form data-form="collect" data-id="${id}" data-pay="${uid()}"><div class="row"><label class="grow">${out ? 'Pagado' : 'Entró'} el<input type="date" name="d" required min="${r.d}" max="${today()}" value="${today()}"></label><label class="grow">Importe €<input name="c" inputmode="decimal" required value="${Core.plain(left(r))}"></label></div><button class="wide">Marcar como ${out ? 'pagado' : 'cobrada'}</button></form>` : ''}
      ${sales.length && !out && !r.imported ? `<h2>Imprimir dos en una hoja</h2><div class="row"><select class="grow" id="pair" aria-label="Segunda boleta">${sales.map(s => `<option value="${s.id}">${esc(s.nr)} · ${esc(s.name)}</option>`).join('')}</select><button data-act="sheet" data-id="${id}">Hoja doble</button></div>` : ''}`}
    ${r.file ? `<button class="wide" data-act="receipt" data-id="${id}">Ver comprobante</button>` : out ? '<p class="bad">Falta el comprobante.</p>' : ''}
    ${printable(r) && !readOnly ? `<p></p><button class="wide" data-act="printed" data-id="${id}">${r.printed ? 'Volver a poner para imprimir' : 'Ya está impreso'}</button>` : ''}
    ${readOnly || r.canceledBy || r.stornoOf ? '' : `<details><summary>Anular</summary><p class="soft">${plainVoid(r) ? 'Deja de contar, pero queda en el historial.' : 'La boleta se conserva y se crea una Stornorechnung con número propio.'}</p><form data-form="void" data-id="${id}" data-new="${uid()}"><label>Motivo${plainVoid(r) ? '' : ' (en alemán, sale en el PDF)'}<input name="reason" required maxlength="60"></label><button class="danger wide">Anular</button></form></details>`}`
  scrollTo(0, 0)
}

/* ---------- Gasto ---------- */
const newSpend = () => ({ id: uid(), a: area, method: 'Bar', name: '', text: '', c: '', d: today(), account: '', ref: '', unpaid: false, file: null })
function spendView() {
  if (!spend) spend = newSpend()
  const s = spend, field = (k, l, x = '') => `<label>${l}<input data-g="${k}" value="${esc(s[k])}" maxlength="80" ${x}></label>`
  return `<div class="row between"><h1>Nuevo gasto</h1><button data-tab="suppliers">Proveedores</button></div>${seg('spend-area', s.a, ['Friseur', 'DJ', 'Privado'])}
    <form data-form="spend" autocomplete="off"><label>Foto o PDF del comprobante<input type="file" data-change="file" accept="image/*,application/pdf"></label>${s.file ? `<p class="ok">Listo: ${esc(s.file.name)}</p>` : ''}
    ${field('name', 'Proveedor', 'list="suppliers"')}<datalist id="suppliers">${suppliers().map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>${field('c', 'Importe €', 'inputmode="decimal"')}${field('text', 'Qué compraste (en alemán)')}<label class="check"><input type="checkbox" data-g="unpaid"${s.unpaid ? ' checked' : ''}> Todavía no lo pagué</label><label>Fecha de pago (o de la factura, si falta pagar)<input type="date" data-g="d" value="${s.d}" max="${today()}"></label>
    <p class="soft">¿Cómo se paga? Überweisung incluye tarjeta y débito.</p>${seg('spend-method', s.method, ['Bar', 'Überweisung'])}
    <details><summary>Datos para la contadora</summary>${field('ref', 'Número de factura')}${field('account', 'Gegenkonto')}</details>
    <button class="main wide">Guardar gasto</button></form>`
}

/* ---------- Proveedores ---------- */
function suppliersView() {
  const year = month.slice(0, 4), spent = n => Core.sum(rows().filter(r => r.kind === 'expense' && r.d.startsWith(year) && r.name.toLowerCase() === n.toLowerCase()).map(total))
  if (supplier) {
    const x = supplier, f = (k, l, more = '') => `<label>${l}<input name="${k}" value="${esc(x[k])}" maxlength="80" ${more}></label>`, pick = (k, l, o) => `<label>${l}<select name="${k}">${o.map(v => `<option value="${v}"${v === x[k] ? ' selected' : ''}>${label(v)}</option>`).join('')}</select></label>`
    return `<h1>${x.id ? esc(x.name) : 'Nuevo proveedor'}</h1><form data-form="supplier" autocomplete="off">${f('name', 'Nombre', 'required')}${f('email', 'Mail desde el que manda las facturas', 'type="email" autocapitalize="off"')}${pick('a', 'Es para', ['Friseur', 'DJ', 'Privado'])}${pick('method', 'Se paga con', ['Überweisung', 'Bar'])}${f('text', 'Qué compro siempre (en alemán)')}${f('account', 'Gegenkonto')}<button class="main wide">Guardar proveedor</button></form><p></p>${x.id ? '<button class="danger wide" data-act="supplier-remove">Quitar de la lista</button><p></p>' : ''}<button class="wide" data-act="supplier-close">Volver</button>`
  }
  return `<h1>Proveedores</h1>${readOnly ? '' : '<button class="main wide" data-act="supplier">Agregar proveedor</button><p></p>'}${suppliers().length ? `<div class="list">${suppliers().map(x => `<button data-act="supplier" data-id="${x.id}"><span>${esc(x.name)}<small>${label(x.a)} · ${esc(x.email || 'sin mail')}</small></span><b>${euro(spent(x.name))}</b></button>`).join('')}</div><p class="soft">El importe es lo comprado en ${year}.</p>` : '<p class="soft">Agregá a quién le comprás. Al cargar un gasto, la app completa el resto.</p>'}`
}

/* ---------- Libros ---------- */
function booksView() {
  // Lo privado no lleva caja: solo diario y cierre.
  const own = area === 'Privado', b = own && ['Libro', 'Caja'].includes(book) ? 'Diario' : book
  return `<h1>Libros</h1>${seg('area', area, ['Friseur', 'DJ', 'Privado'])}${seg('book-tab', b, own ? ['Banco', 'Diario', 'Cierre'] : ['Libro', 'Caja', 'Banco', 'Diario', 'Cierre'])}${monthInput()}` + { Libro: ledgerView, Caja: cashView, Banco: bankView, Diario: journalView, Cierre: closeView }[b](area)
}
const line = (f, n, small) => `<button data-act="detail" data-id="${f.r.id}"><span>${esc(f.r.name)}<small>${de(f.d)} · ${esc(f.r.nr || f.r.items[0].t)}${small}</small></span><b class="${n < 0 ? 'bad' : 'ok'}">${n < 0 ? '−' : '+'}${euro(Math.abs(n))}</b></button>`
// El libro es la fuente: cada línea guarda qué se hizo y cuánto, y de ahí sale la boleta cuando haga falta.
const ledger = a => rows().filter(r => r.a === a && r.kind === 'sale' && r.issued.startsWith(month)).sort((x, y) => y.d.localeCompare(x.d) || y.nr.localeCompare(x.nr))
function ledgerView(a) {
  const list = ledger(a), own = list.filter(r => !r.imported), owes = r => r.stornoOf ? 'anulación' : r.canceledBy ? 'anulada' : left(r) ? 'falta cobrar' : r.method === 'Bar' ? 'Bar' : 'Überweisung'
  return `<div class="total"><span>${list.length} ${list.length === 1 ? 'línea' : 'líneas'}</span><span class="num">${euro(Core.sum(list.map(total)))}</span></div>
    ${readOnly ? '' : '<button class="main wide" data-tab="sale">Anotar</button><p></p>'}
    ${list.length ? `<div class="list">${list.map(r => `<button data-act="detail" data-id="${r.id}"><span>${esc(r.name)}<small>${de(r.d)} · ${esc(r.nr)} · ${owes(r)}</small><small>${esc(r.items.map(i => (i.q === 100 ? '' : Core.qtyText(i.q) + ' ') + i.t).join(' + '))}</small></span><b>${euro(total(r))}</b></button>`).join('')}</div><p class="soft">Tocá una línea para hacer su boleta, cobrarla o anularla.</p>` : '<p class="soft">No hay nada anotado este mes.</p>'}
    ${own.length ? `<button class="wide" data-act="month-bills">Hacer ${own.length === 1 ? 'la boleta' : `las ${own.length} boletas`} del mes</button>` : ''}`
}
function cashView(a) {
  const c = Core.closing(rows(), a, month, data.settings.cash[a] || 0), counts = (data.counts || []).filter(x => x.a === a && !!x.test === isTest() && x.d.startsWith(month))
  return `<div class="box nums"><div><small>Empieza</small><b>${euro(c.opening)}</b></div><div><small>Entró</small><b>${euro(Core.sum(c.kasse.map(f => Math.max(0, f.n))))}</b></div><div><small>Salió</small><b>${euro(Core.sum(c.kasse.map(f => Math.max(0, -f.n))))}</b></div></div>
    <div class="total"><span>En caja</span><span class="num">${euro(c.end)}</span></div>
    ${c.negative ? '<div class="note">La caja queda en negativo. Falta un ingreso o el saldo inicial en Ajustes.</div>' : ''}
    ${c.kasse.length ? `<div class="list">${c.kasse.map(f => line(f, f.n, ' · quedan ' + euro(f.b))).join('')}</div>` : '<p class="soft">No hubo efectivo este mes.</p>'}
    <p></p><div class="row"><button class="grow" data-act="book" data-v="Kasse">PDF</button><button class="grow" data-act="csv" data-v="Kasse">CSV</button></div>
    ${readOnly ? '' : `<h2>Mover efectivo</h2><form data-form="move" data-id="${uid()}" data-a="${a}"><label>Qué hago<select name="type">${Object.entries(Core.MOVES).map(([k, v]) => `<option value="${k}"${k === move ? ' selected' : ''}>${v}</option>`).join('')}</select></label><div class="row"><label class="grow">Fecha<input type="date" name="d" required max="${today()}" value="${today()}"></label><label class="grow">Importe €<input name="c" inputmode="decimal" required></label></div><label>Nota (en alemán, opcional)<input name="text" maxlength="60"></label><button class="wide">Guardar movimiento</button></form>
    <h2>Contar la caja</h2><form data-form="count" data-id="${uid()}" data-a="${a}"><label>Efectivo que hay ahora €<input name="c" inputmode="decimal" required></label><button class="wide">Comparar y guardar</button></form>`}
    ${counts.length ? `<h2>Conteos</h2>${counts.slice().reverse().map(x => `<p>${de(x.d)}: contaste ${euro(x.counted)}. ${x.counted === x.expected ? 'Coincide.' : `<span class="bad">${x.counted > x.expected ? 'Sobran' : 'Faltan'} ${euro(Math.abs(x.counted - x.expected))}.</span>`}</p>`).join('')}` : ''}`
}
const statement = () => (data.bank || []).filter(x => !!x.test === isTest())
function bankView(a) {
  const b = Bank.compare(rows(), statement(), a, month), n = (k, one, many) => `${k} ${k === 1 ? one : many}`
  const row = (x, more, buttons) => `<div class="bank"><div class="row between"><span>${esc(x.who)}<small>${de(x.d)}${x.text && x.text !== x.who ? ' · ' + esc(x.text) : ''}</small>${more ? `<small>${more}</small>` : ''}</span><b class="${x.n < 0 ? 'bad' : 'ok'}">${x.n < 0 ? '−' : '+'}${euro(Math.abs(x.n))}</b></div>${readOnly || !buttons ? '' : `<div class="row">${buttons}</div>`}</div>`
  const act = (name, x, text, id = '') => `<button class="grow" data-act="${name}" data-line="${esc(x.id)}"${id ? ` data-id="${id}"` : ''}>${text}</button>`, fine = x => act('bank-ok', x, 'Está bien así'), part = (title, info, list) => list.length ? `<h2>${title} (${list.length})</h2><p class="soft">${info}</p><div class="list">${list.join('')}</div>` : ''
  const load = readOnly ? '' : `<form data-form="bank"><label>Extracto del banco (CSV)<input type="file" name="file" accept=".csv,text/csv,text/plain" required></label><button class="${b.list.length ? '' : 'main '}wide">Cargar y comparar</button></form>`
  if (!b.list.length) return `<p>Bajá los movimientos en CSV desde la página de tu banco y elegí el archivo acá. La app lee N26, DKB y Commerzbank.</p>${load}<p class="soft">Queda cifrado con el resto. Podés cargar el mismo archivo otra vez: no se repite nada.</p>`
  return `<div class="box nums"><div><small>Entró</small><b>${euro(b.in)}</b></div><div><small>Salió</small><b>${euro(b.out)}</b></div><div><small>Diferencia</small><b>${euro(b.in - b.out)}</b></div></div>
    <p class="soft">Según tus libros, por banco entró ${euro(b.bookIn)} y salió ${euro(b.bookOut)}. ${n(b.same.length, 'movimiento coincide', 'movimientos coinciden')} de ${b.list.length}. Extracto cargado del ${de(b.first)} al ${de(b.last)}.</p>
    ${b.ready.length + b.noSale.length + b.noCost.length + b.missing.length + b.doubt.length ? '' : '<p class="ok">Todo coincide.</p>'}
    ${part('Ya está en el banco', 'En tus libros figura pendiente.', b.ready.map(p => row(p.x, p.options ? 'Hay más de una posible. ¿Cuál es?' : `${esc(p.f.r.nr || 'Gasto')} · ${esc(p.f.r.name)}`, p.options ? p.options.slice(0, 6).map(r => act('bank-paid', p.x, `${esc(r.nr || r.name)}${r.nr ? ' · ' + esc(r.name) : ''}`, r.id)).join('') : act('bank-paid', p.x, p.f.r.kind === 'expense' ? 'Marcar pagado' : 'Marcar cobrada', p.f.r.id))))}
    ${part('Salió y no está anotado', 'Agregá el gasto con su foto o PDF.', b.noCost.map(x => row(x, '', act('bank-cost', x, 'Agregar gasto') + fine(x))))}
    ${part('Entró y no tiene boleta', a === 'Privado' ? 'Lo privado no lleva boleta.' : 'Puede ser un cobro sin anotar o dinero tuyo.', b.noSale.map(x => row(x, '', (a === 'Privado' ? '' : act('bank-sale', x, 'Hacer boleta')) + fine(x))))}
    ${part('Está en tus libros y no en el banco', 'Revisá la fecha, el importe y si fue en efectivo.', b.missing.map(f => line(f, f.n, '')))}
    ${part('Mismo importe, otro nombre', 'Los uní por fecha e importe. Fijate si son el mismo.', b.doubt.map(p => row(p.x, `En tus libros: ${esc(p.f.r.nr || 'Gasto')} · ${esc(p.f.r.name)}`, fine(p.x))))}
    ${b.payees.length ? `<h2>En qué se fue</h2><div class="list">${b.payees.slice(0, 10).map(p => `<div class="bank row between"><span>${esc(p.who)}<small>${n(p.times, 'vez', 'veces')}</small></span><b>${euro(p.n)}</b></div>`).join('')}</div>` : ''}
    ${b.set.length ? `<details><summary>Marcados como «está bien así» (${b.set.length})</summary><div class="list">${b.set.map(x => row(x, '', act('bank-ok', x, 'Volver a revisar'))).join('')}</div></details>` : ''}
    <h2>Cargar otro extracto</h2>${load}`
}
function journalView(a) {
  const j = Core.journal(rows(), a, month)
  return `${a === 'Privado' ? `<div class="total"><span>Gastos privados</span><span class="num">${euro(j.out)}</span></div><p class="soft">Van aparte de los dos negocios.</p>` : `<div class="box nums"><div><small>Servicios</small><b>${euro(j.service)}</b></div><div><small>Productos</small><b>${euro(j.product)}</b></div><div><small>Gastos</small><b>${euro(j.out)}</b></div></div>
    <div class="total"><span>Ganancia</span><span class="num">${euro(j.profit)}</span></div><p class="soft">Cuenta el dinero que ya entró o salió. No descuenta impuestos.</p>`}
    ${j.list.length ? `<div class="list">${j.list.map(f => line(f, f.n, f.m === 'Bar' ? ' · Caja' : ' · Banco')).join('')}</div>` : '<p class="soft">No hay movimientos este mes.</p>'}
    <p></p><div class="row"><button class="grow" data-act="book" data-v="Journal">PDF</button><button class="grow" data-act="csv" data-v="Journal">CSV</button></div>`
}
function closeView(a) {
  const c = Core.closing(rows(), a, month, data.settings.cash[a] || 0), toPrint = rows().filter(r => r.a === a && Core.when(r).startsWith(month) && printable(r) && !r.printed), own = toPrint.filter(r => r.kind === 'sale')
  const book = (name, list, info) => `<div class="box"><h2>${name}</h2><p>${list.length ? `${list.length} ${list.length === 1 ? 'movimiento' : 'movimientos'}` : 'Keine Buchungen'}<br><small>${info}</small></p><div class="row"><button class="grow" data-act="book" data-v="${name}">PDF</button><button class="grow" data-act="csv" data-v="${name}">CSV</button></div></div>`
  const diary = Core.journal(rows(), a, month)
  return `${packBox()}
    ${a === 'Privado' ? book('Journal', diary.list, `Gastos privados: ${euro(diary.out)}`) : `${c.negative ? '<div class="note">La caja queda en negativo. Falta un ingreso o el saldo inicial en Ajustes.</div>' : ''}
    ${book('Kasse', c.kasse, `Empieza con ${euro(c.opening)} y termina con ${euro(c.end)}`)}${book('Bank', c.bank, `${data.settings.sender[a]?.bank ? esc(data.settings.sender[a].bank) + '. ' : ''}Ordenado por fecha de pago. Se compara con el extracto en la pestaña Banco.`)}`}
    ${toPrint.length ? `<details><summary>Imprimir por separado</summary>${own.length ? `<button class="main wide" data-act="print-all">Boletas pendientes (${own.length})</button><p></p>` : ''}<div class="list">${toPrint.map(rowButton).join('')}</div></details>` : ''}
    ${c.owed.length ? `<h2>Falta pagar</h2><div class="list">${c.owed.map(rowButton).join('')}</div>` : ''}
    ${c.noReceipt.length ? `<h2>Gastos sin comprobante</h2><div class="list">${c.noReceipt.map(rowButton).join('')}</div>` : ''}
    ${c.open.length ? `<h2>Falta cobrar</h2><div class="list">${c.open.map(rowButton).join('')}</div>` : ''}`
}

/* ---------- Ajustes ---------- */
function driveBox() {
  if (linked()) return `<div class="box"><h2>Conectado con el Drive</h2>${cloudLine()}<p>Este aparato y los demás trabajan con los mismos datos. En el Drive quedan las boletas, los comprobantes y la planilla del año.${isTest() ? ' Lo de prueba va aparte, con el nombre TEST.' : ''}</p>
    <button class="main wide" data-act="link-copy">Copiar el enlace para otro aparato</button><p class="soft">Abrilo en la Mac, en Windows o en otro teléfono y entrá con tu misma clave. Sirve una sola vez, durante 15 minutos.</p>
    <button class="wide" data-act="drive-now">Actualizar ahora</button><details><summary>Aparatos conectados</summary><p class="soft">Si perdés un teléfono, quitalo desde acá.</p><div id="devices"><button class="wide" data-act="devices">Ver la lista</button></div></details><details><summary>Más opciones</summary><p class="soft">Si la app pide un código nuevo: copialo, pegalo en el mismo proyecto de script.google.com en lugar del anterior y guardá. Después tocá Implementar, Gestionar implementaciones, el lápiz, Versión nueva, Implementar. La dirección no cambia.</p><button class="wide" data-act="drive-code">Copiar de nuevo el código de Google</button><p></p><button class="wide" data-act="drive-off">Desconectar este aparato</button></details></div>`
  return `<details><summary>Conectar con el Drive</summary><p class="soft">Se hace una sola vez y desde un solo aparato. Después sumás los otros con un enlace.</p>
    <p>1. Copiá el código. Lleva una clave tuya: no lo compartas.</p><button class="wide" data-act="drive-code">Copiar el código</button>
    <p>2. Abrí script.google.com con tu cuenta, tocá "Nuevo proyecto", borrá lo que hay, pegá el código y guardá.</p>
    <p>3. Tocá Implementar, Nueva implementación, tipo "Aplicación web". Ejecutar como: Yo. Quién tiene acceso: Cualquier usuario. Google te pide permiso para tu Drive, tus planillas y para conectarse con Gemini.</p>
    <p>4. Copiá la dirección de la aplicación web y pegala acá.</p>
    <form data-form="drive"><label>Dirección que termina en /exec<input name="url" type="url" required autocapitalize="off" spellcheck="false" value="${esc(link?.url)}"></label><button class="main wide">Conectar</button></form></details>`
}
function geminiBox(g) {
  const on = !!via()
  return `<details><summary>Asistente Gemini${on ? ' · conectado' : ''}</summary>${on ? `<p>${g.key ? 'La clave está en este aparato, cifrada. Al conectar el Drive pasa a tu Google y se borra de acá.' : 'La clave está en tu Google, no en los aparatos. Tope: 300 pedidos por día.'}</p>` : '<p>1. Entrá en aistudio.google.com/apikey con tu cuenta y creá una clave.</p><p>2. Ahí mismo tocá "Set up billing": en Europa hace falta una cuenta con pago.</p><p>3. Pegá la clave acá.</p>'}
    <p class="soft">A Google le llegan tu voz o lo que escribas, tus listas de precios y la boleta que estás armando. Si le preguntás por tus libros, también las líneas que encuentre, con nombres e importes. No le llegan tu IBAN, tu Steuernummer ni los comprobantes.</p>
    <form data-form="gemini" autocomplete="off"><label>Clave${on ? ' (hay una guardada; pegá otra para cambiarla)' : ''}<input type="password" name="key" autocomplete="off" autocapitalize="off" spellcheck="false"></label><label>Modelo<input name="model" autocapitalize="off" spellcheck="false" value="${esc(g?.model || Gemini.MODEL)}"></label><button class="wide">${on ? 'Guardar' : 'Conectar Gemini'}</button></form>${on ? '<p></p><button class="danger wide" data-act="gemini-off">Quitar la clave</button>' : ''}</details>`
}
function settingsView() {
  const s = data.settings, y = today().slice(0, 4), S = k => s.sender[k]
  const who = k => `<details><summary>Datos de ${label(k)} para la boleta</summary><label>Nombre y dirección<textarea name="address-${k}" maxlength="240">${esc(S(k).address)}</textarea></label><label>Steuernummer<input name="tax-${k}" value="${esc(S(k).tax)}"></label><label>Banco<input name="bank-${k}" value="${esc(S(k).bank)}"></label><label>IBAN<input name="iban-${k}" value="${esc(S(k).iban)}"></label><label>Logo${S(k).logo ? ' (ya hay uno; elegí otro para cambiarlo)' : ''}<input type="file" name="logo-${k}" accept="image/*"></label>
    <label>Primer número de ${y} en esta app<input name="start-${k}" inputmode="numeric" pattern="[0-9]{1,4}" value="${esc(s.start[`${Core.AREAS[k]}-${y}`] || 1)}"></label><label>Efectivo en caja al empezar €<input name="cash-${k}" inputmode="decimal" value="${Core.plain(s.cash[k] || 0)}"></label></details>`
  return `<h1>Ajustes</h1>
    <div class="box"><h2>Copia de seguridad</h2><p class="soft">${s.lastBackup ? 'Última: ' + new Date(s.lastBackup).toLocaleString('es') : 'Todavía no hiciste ninguna.'} Va cifrada con tu clave e incluye los comprobantes.</p><button class="main wide" data-act="backup">Guardar copia</button><p></p><button class="wide" data-act="restore-screen">Abrir una copia</button></div>
    ${readOnly ? '' : `<form data-form="settings">${who('Friseur')}${who('DJ')}
    <details><summary>Datos de Privado</summary><label>Banco<input name="bank-Privado" value="${esc(s.sender.Privado?.bank)}"></label></details>
    <details><summary>Servicios y precios</summary><p class="soft">Un servicio por línea: código ; nombre ; precio ; ayuda. Sin precio, la app lo pregunta. Si en la ayuda ponés 40 / 45 / 50 / 60, se eligen con 1, 2, 3 y 4.</p><textarea name="catalog" rows="15" spellcheck="false">${esc(catalogText())}</textarea></details>
    <details><summary>Productos</summary><p class="soft">Un producto por línea: código ; nombre ; precio.</p><textarea name="products" rows="8" spellcheck="false">${esc(s.products)}</textarea></details>
    <label>Objetivo anual €<input name="target" inputmode="decimal" value="${Core.plain(s.target)}"></label><button class="main wide">Guardar ajustes</button></form>
    <details><summary>Traer boletas y productos de la planilla</summary><form data-form="import"><p class="soft">Elegí el archivo, o copiá las filas de la hoja Friseur, DJ o Configuracion y pegalas acá. Las repetidas se saltean.</p><label>Archivo<input type="file" name="file" accept=".tsv,.txt,text/plain,text/tab-separated-values"></label><label>O pegá las filas<textarea name="text" rows="5"></textarea></label><button class="wide">Traer de la planilla</button></form></details>
    ${driveBox()}
    ${readOnly ? '' : geminiBox(s.gemini)}
    <div class="box"><h2>${s.live ? 'Boletas definitivas' : 'Modo prueba'}</h2>${s.live ? '<p>Las boletas salen con número definitivo.</p>' : `<p>Antes de pasar a boletas definitivas, probá la app y confirmá con el Steuerberater la numeración, el formato y el registro de efectivo (TSE). Las pruebas quedan aparte y no se cuentan.</p><form data-form="live"><label><input type="checkbox" required> Ya lo confirmé con el Steuerberater</label><button class="wide">Pasar a boletas definitivas</button></form>`}</div>`}
    ${linked() ? '' : `<div class="box"><h2>Este aparato</h2><p>${readOnly ? 'Solo consulta. Para ver lo último, abrí una copia nueva del teléfono.' : 'Hace boletas. Tiene que ser el único: si dos aparatos emiten, se repiten números.'}</p><button class="wide" data-act="role">${readOnly ? 'Hacer boletas en este aparato' : 'Usar solo para consulta'}</button></div>`}
    <details><summary>Historial</summary>${data.events.slice(-100).reverse().map(e => `<p class="soft">${new Date(e.at).toLocaleString('es')} · ${esc(e.text)}</p>`).join('')}</details>
    <button class="wide" data-act="history">Descargar el historial de cambios</button><p></p><button class="wide" data-act="lock">Bloquear</button><p class="soft">Versión 0.24</p>`
}

/* ---------- Acciones ---------- */
const acts = {
  lock: () => location.reload(),
  'restore-screen': async () => lockScreen(await Store.open(), 'copy'),
  'join-screen': async () => lockScreen(await Store.open(), 'join'),
  area: b => { area = b.dataset.v; render() },
  detail: b => detail(b.dataset.id),
  'sale-area': b => { sale.a = b.dataset.v; render() },
  method: b => { sale.method = b.dataset.v; render() },
  service: b => { const s = catalog()[b.dataset.i]; addItem({ q: 100, t: s.name, u: s.u, hint: s.hint, tiers: s.tiers }); render() },
  tape: () => record(),
  'chat-new': () => { talk = { lines: [], history: [] }; spending = false; window.speechSynthesis?.cancel(); render() },
  'chat-issue': async () => { if (asking) throw Error('Esperá a que Gemini termine.'); draft(); await acts.issue() },
  'gemini-off': async () => { if (!confirm('¿Quitar la clave de Gemini de la app?')) return; if (data.settings.gemini?.far) await Drive.secret(link, {}); await commit('Gemini desconectado', n => { delete n.settings.gemini }); render() },
  voice: () => listen(),
  'voice-apply': () => { if (ear) ear.stop(); else voiceApply() },
  'voice-lang': b => { localStorage.setItem('voz', b.dataset.v); document.querySelectorAll('[data-act=voice-lang]').forEach(x => x.setAttribute('aria-pressed', x === b)); if (ear) { ear.onend = null; ear.abort(); ear = null; listen() } },
  tier: b => { const i = sale.items[b.dataset.i]; i.ut = unit(i.tiers[b.dataset.k]); render() },
  product: b => { const p = found[b.dataset.i]; addItem({ q: 100, t: p.name, u: p.u, k: 'p' }); render() },
  'product-new': () => { addItem({ q: 100, t: $('product').value.trim(), u: null, k: 'p' }); render() },
  codes: () => { Core.parseCodes(sale.codes, catalog()).forEach(addItem); sale.codes = ''; render() },
  blank: () => { addItem({ q: 100, t: '', u: null }); render() },
  remove: b => { sale.items.splice(b.dataset.i, 1); render() },
  edit: () => { sale.step = 'edit'; render() },
  issue: async () => {
    const d = draft()
    if (!await online()) return keepDraft('Sin internet: quedó como borrador, sin número. Anotala cuando vuelva la señal.')
    let r
    try { r = await numbered(x => `Boleta ${x.nr} · ${euro(total(x))}`, n => Core.issue(n, d)) } catch (e) { if (e.net) return keepDraft('El Drive no respondió: quedó como borrador. Anotala en un momento.'); throw e }
    sale = null; area = r.a; month = Core.when(r).slice(0, 7); book = 'Libro'; go('books')
    // En efectivo no se muestra nada. Una transferencia sí: hace falta la boleta para que el cliente pague.
    if (r.method !== 'Bar') detail(r.id)
    toast(`${r.nr} anotada en el libro.`)
  },
  'draft-save': () => keepDraft('Borrador guardado.'),
  'draft-open': b => {
    const x = drafts().find(d => d.id === b.dataset.id)
    if (started() && sale.id !== x.id && !confirm('Hay otra boleta a medio escribir. ¿Descartarla y abrir este borrador?')) return
    if (sale?.id !== x.id) sale = structuredClone(x)
    sale.step = 'edit'; go('sale')
  },
  'draft-drop': async () => {
    if (!confirm('¿Borrar este borrador? No tiene número, así que no queda hueco.')) return
    const { id, name } = sale
    await commit(`Borrador borrado: ${name.trim() || 'sin nombre'}`, n => Core.dropDraft(n, id)); sale = null; go('home'); toast('Borrador borrado.')
  },
  // En dos toques: el iPhone solo deja compartir justo después de tocar, y armar el PDF puede tardar.
  package: async () => {
    const list = packParts(), title = `Unterlagen ${month.slice(5)}/${month.slice(0, 4)}`
    const r = await Pack.build(list, (isTest() ? 'TEST – Entwurf · ' : '') + title, (n, of) => toast(`Armando el paquete: ${n} de ${of}`))
    pack = { ...r, month, mark: packMark(), name: `${isTest() ? 'TEST-' : ''}Steuerberater-${month}.pdf` }
    render(); toast('Paquete listo. Tocá "Abrir para imprimir o enviar".')
  },
  'package-send': () => give(pack.blob, pack.name, ORDER.flatMap(a => Core.monthly(rows(), a, pack.month).sales)),
  pdf: b => { const r = find(b.dataset.id); return give(Pdf.single(r), r.nr + '.pdf', [r]) },
  sheet: b => { const p = [find(b.dataset.id), find($('pair').value)].sort((x, y) => x.nr.localeCompare(y.nr)); return give(Pdf.sheet(p), p.map(x => x.nr).join('_') + '.pdf', p) },
  receipt: async b => { const r = find(b.dataset.id); await deliver(await receiptFile(r), r.fileName) },
  'book-tab': b => { book = b.dataset.v; render() },
  'review-ok': async b => { const { id } = b.dataset; await commit(r => `${r.nr || r.name}: pago repetido revisado`, n => { const r = n.entries.find(x => x.id === id); delete r.review; return r }); detail(id) },
  'bank-ok': async b => { const id = b.dataset.line; await commit('Banco: movimiento revisado', n => { const x = n.bank.find(x => x.id === id); x.ok = !x.ok }); render() },
  'bank-paid': async b => {
    const { id } = b.dataset, x = data.bank.find(l => l.id === b.dataset.line)
    await commit(r => `${r.nr ? 'Cobro de ' + r.nr : 'Pago a ' + r.name} según el banco · ${euro(Math.abs(x.n))}`, n => { const r = Core.collect(n, id, 'banco|' + x.id, x.d, Math.abs(x.n), today()); r.pay.at(-1).m = 'Überweisung'; return r })
    render(); toast('Guardado con la fecha del banco.')
  },
  'bank-cost': b => {
    const x = data.bank.find(l => l.id === b.dataset.line), known = suppliers().find(p => Core.flat(x.who).includes(Core.flat(p.name)))
    if (spend && (spend.name || spend.c || spend.file) && !confirm('Hay otro gasto a medio cargar. ¿Descartarlo?')) return
    spend = { ...newSpend(), a: x.a, method: 'Überweisung', name: known?.name || x.who, text: known?.text || '', account: known?.account || '', c: Core.plain(-x.n), d: x.d }; go('spend')
  },
  'bank-sale': b => {
    const x = data.bank.find(l => l.id === b.dataset.line)
    if (started() && !confirm('Hay otra boleta a medio escribir. ¿Descartarla?')) return
    sale = { ...newSale(), a: x.a, name: x.who, d: x.d, method: 'Überweisung' }; go('sale'); toast(`Entraron ${euro(x.n)}. Poné qué hiciste.`)
  },
  supplier: b => { supplier = suppliers().find(x => x.id === b.dataset.id) || { a: area }; render(); scrollTo(0, 0) },
  'supplier-close': () => { supplier = null; render() },
  'supplier-remove': async () => { const { id, name } = supplier; if (!confirm(`¿Quitar a ${name} de la lista? Sus gastos quedan.`)) return; await commit(`Proveedor quitado: ${name}`, n => { n.settings.suppliers = n.settings.suppliers.filter(x => x.id !== id) }); supplier = null; render() },
  printed: async b => { const { id } = b.dataset; await commit(r => `${r.nr || r.name}: ${r.printed ? 'impreso' : 'para imprimir'}`, n => { const r = n.entries.find(x => x.id === id); r.printed = r.printed ? '' : today(); return r }); detail(id) },
  'month-bills': () => { const list = ledger(area).filter(r => !r.imported).sort((x, y) => x.nr.localeCompare(y.nr)); return give(Pdf.bills(list), `${isTest() ? 'TEST-' : ''}${area}-${month}-Rechnungen.pdf`, list) },
  'print-all': async () => {
    const a = area, list = rows().filter(r => r.kind === 'sale' && r.a === a && r.issued.startsWith(month) && printable(r) && !r.printed).sort((x, y) => x.nr.localeCompare(y.nr))
    if (!await give(Pdf.bills(list), `${isTest() ? 'TEST-' : ''}${a}-${month}-Rechnungen.pdf`, list) || readOnly) return
    if (!confirm('¿Marcar estas boletas como impresas?')) return
    const ids = new Set(list.map(r => r.id)); await commit(`${list.length} boletas impresas`, n => n.entries.forEach(r => { if (ids.has(r.id)) r.printed = today() })); render()
  },
  'spend-area': b => { spend.a = b.dataset.v; render() },
  'spend-method': b => { spend.method = b.dataset.v; render() },
  book: b => exportBook(b.dataset.v, 'pdf'),
  csv: b => exportBook(b.dataset.v, 'csv'),
  backup: async () => {
    if (!await deliver(await Store.backup(), `Buchhaltung-${today()}.json`)) return
    if (!readOnly) await commit('Copia de seguridad', n => { n.settings.lastBackup = new Date().toISOString() })
    render(); toast('Copia lista. Guardala en Archivos o en Drive.')
  },
  history: () => deliver(new Blob([Core.csv([['Zeitpunkt', 'Vorgang', 'Vorher'], ...data.events.map(e => [e.at, e.text, e.was ? JSON.stringify(e.was) : ''])], [])], { type: 'text/csv' }), `Buchhaltung-Historial-${today()}.csv`),
  // Primero copia, dentro del toque; después guarda la clave.
  'drive-code': async () => {
    const setup = link?.setup || Drive.newKey()
    try { await navigator.clipboard.writeText(Drive.script(setup)) } catch { throw Error('No pude copiar. Tocá otra vez.') }
    if (link?.setup !== setup) await alone(() => keep(data, linked() ? { ...link, setup } : { rev: 0, ...link, key: Drive.newKey(), setup }))
    toast('Código copiado. Pegalo en Apps Script.')
  },
  'link-copy': async () => {
    const code = Drive.newKey()
    try { await navigator.clipboard.writeText('https://djarielsalsa.github.io/Boletas/' + Drive.link({ url: link.url, key: code })) } catch { throw Error('No pude copiar. Tocá otra vez.') }
    toast('Preparando el enlace…')
    await Drive.invite(link, { code }); toast('Enlace copiado. Sirve una sola vez, durante 15 minutos.')
  },
  devices: async () => {
    const { devices } = await Drive.devices(link, {})
    $('devices').innerHTML = devices.map(d => `<div class="row between"><span>${esc(d.name)}${d.me ? ' (este)' : ''}<small class="soft"> desde el ${new Date(d.at).toLocaleDateString('es')}</small></span>${d.me ? '' : `<button class="danger" data-act="device-off" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Quitar</button>`}</div>`).join('<p></p>')
  },
  'device-off': async b => {
    if (!confirm(`¿Quitar ${b.dataset.name}? Ya no va a poder leer ni guardar en el Drive.`)) return
    await Drive.revoke(link, { id: b.dataset.id }); await acts.devices(); toast('Aparato quitado.')
  },
  'drive-now': async () => { await background(); if (tab === 'settings') render(); toast(cloud) },
  'drive-off': async () => {
    if (!confirm('¿Desconectar este aparato? Lo que hay en el Drive queda y los otros aparatos siguen igual. Este queda solo para consulta.')) return
    // También en Google pierde el permiso, salvo que sea el único aparato o no haya señal.
    const gone = await Drive.revoke(link, { me: true }).then(() => true, () => false)
    await Store.setRole('consulta'); await alone(() => keep(data, { ...link, off: true, ...(gone && { key: '' }) })); readOnly = true; render(); toast('Aparato desconectado.')
  },
  role: async () => {
    if (readOnly && !confirm('¿El otro aparato ya no va a hacer boletas? Si los dos emiten, se repiten números.')) return
    await Store.setRole(readOnly ? 'emite' : 'consulta'); readOnly = !readOnly; render()
  }
}
const areaDe = a => ({ DJ: 'DJ/Events', Privado: 'Privat' })[a] || a
const bookTitle = (name, a) => `${name} ${areaDe(a)} ${month.slice(5)}/${month.slice(0, 4)}`
const ORDER = ['Friseur', 'DJ', 'Privado']
function packParts() {
  const all = rows(), sub = isTest() ? 'TEST – Entwurf' : 'Alle Beträge in EUR', parts = [], sections = []
  for (const a of ORDER) {
    const own = a === 'Privado', c = Core.closing(all, a, month, data.settings.cash[a] || 0), j = Core.journal(all, a, month), m = Core.monthly(all, a, month), book = (k, list) => ({ title: bookTitle(k, a), sub, rows: list })
    const books = own ? [] : [book('Kasse', Core.closingRows(c, 'Kasse')), book('Bank', Core.closingRows(c, 'Bank'))]
    parts.push({ blob: Pdf.books([...books, book('Journal', Core.journalRows(j))]) })
    if (m.sales.length) parts.push({ blob: Pdf.bills(m.sales) })
    for (const r of m.costs) if (r.file) parts.push({ r, title: ['Beleg ' + areaDe(a), de(r.d), r.name, r.items[0].t, euro(total(r)), r.ref && 'Nr. ' + r.ref].filter(Boolean).join(' · '), load: () => receiptFile(r) })
    const lines = own ? [`Ausgaben: ${euro(j.out)}`] : [`Kasse: Anfang ${euro(c.opening)}, Ende ${euro(c.end)}`, `Einnahmen: ${euro(j.income)} · Ausgaben: ${euro(j.out)}`, `Rechnungen: ${m.sales.length + m.imported.length}`]
    lines.push(`Ausgabenbelege: ${m.costs.length - m.missing.length} von ${m.costs.length}`)
    if (m.imported.length) lines.push(`Rechnungen als separates PDF (nicht enthalten): ${m.imported.map(r => r.nr).join(', ')}`)
    for (const r of m.missing) lines.push(`Beleg fehlt: ${de(r.d)}, ${r.name}, ${euro(total(r))}`)
    if (c.negative && !own) lines.push('Achtung: Kassenbestand zeitweise negativ.')
    sections.push([areaDe(a), ...lines])
  }
  return [{ blob: Pdf.cover(`Unterlagen ${month.slice(5)}/${month.slice(0, 4)}`, `${sub} · erstellt am ${de(today())}`, sections) }, ...parts]
}
// Cambia solo si cambió algo que entra en el paquete, no por guardar en el Drive.
const packMark = () => JSON.stringify([rows(), data.settings.cash, drafts().length], (k, v) => ['drive', 'inDrive', 'printed'].includes(k) ? undefined : v)
function packBox() {
  const all = rows(), m = ORDER.map(a => Core.monthly(all, a, month)), n = k => Core.sum(m.map(x => x[k].length)), ready = pack && pack.month === month && pack.mark === packMark()
  const warn = [n('missing') && `${n('missing')} ${n('missing') === 1 ? 'gasto no tiene' : 'gastos no tienen'} comprobante`, n('imported') && `${n('imported')} ${n('imported') === 1 ? 'boleta traída' : 'boletas traídas'} de la planilla: su PDF está en Drive y no entra`, drafts().length && `${drafts().length} ${drafts().length === 1 ? 'borrador' : 'borradores'} sin emitir`].filter(Boolean)
  return `<div class="box"><h2>Paquete del mes para el Steuerberater</h2><p><small>Un solo PDF con Friseur, Eventos y Privado: caja, banco, libro diario, ${n('sales')} ${n('sales') === 1 ? 'boleta' : 'boletas'} y ${n('costs')} ${n('costs') === 1 ? 'gasto' : 'gastos'} con sus comprobantes.</small></p>
    ${warn.length ? `<div class="note">Antes de entregarlo: ${warn.join('. ')}.</div>` : ''}
    ${ready ? `<p class="ok">Listo: ${pack.pages} páginas.</p>${pack.failed.length ? `<div class="note">No pude incluir ${pack.failed.map(x => esc(x.r.name)).join(', ')}. Imprimí ese comprobante aparte.</div>` : ''}<button class="main wide" data-act="package-send">Abrir para imprimir o enviar</button>` : '<button class="main wide" data-act="package">Preparar paquete</button>'}</div>`
}
function exportBook(name, type) {
  const a = area, c = Core.closing(rows(), a, month, data.settings.cash[a] || 0), diary = name === 'Journal', list = diary ? Core.journalRows(Core.journal(rows(), a, month)) : Core.closingRows(c, name)
  const file = `${isTest() ? 'TEST-' : ''}${a}-${month}-${name}`
  return deliver(type === 'csv' ? new Blob([Core.csv(list, diary ? [4, 5, 6, 7] : undefined)], { type: 'text/csv' }) : Pdf.book(bookTitle(name, a), isTest() ? 'TEST – Entwurf' : 'Alle Beträge in EUR', list), `${file}.${type}`)
}
let joining = null
const forms = {
  create: async (f, v) => {
    if (v.pass !== v.again) throw Error('Las dos claves no son iguales.')
    const d = fresh(); await Store.create(v.pass, d); await enter(d)
  },
  unlock: async (f, v) => enter(await Store.unlock(v.pass)),
  restore: async (f, v) => {
    const d = await Store.restore(await v.file.text(), v.pass)
    // Una copia abierta en otro aparato empieza como consulta para no repetir números.
    await Store.setRole('consulta'); await Store.keepWork('', null); sale = spend = null; if (d.link) d.link = { url: d.link.url, rev: d.link.rev, base: d.link.base, key: '', off: true }
    // La copia trae la conexión vieja con el Drive: se guarda apagada, para que no mande ni emita nada sin una nueva autorización.
    await enter(d); if (link) await alone(() => keep(data, link)); toast('Copia abierta. Este aparato quedó como solo consulta; se cambia en Ajustes.')
  },
  review: () => { if (readOnly) throw Error('Este aparato es solo de consulta.'); if (sale.codes.trim()) acts.codes(); draft(); sale.step = 'review'; render(); scrollTo(0, 0) },
  collect: async (f, v) => {
    const { id, pay } = f.dataset
    await commit(r => `${r.nr ? 'Cobro de ' + r.nr : 'Pago a ' + r.name} · ${v.c} €`, n => Core.collect(n, id, pay, v.d, Core.money(v.c), today())); detail(id); toast(find(id).nr ? 'Cobro guardado.' : 'Pago guardado.')
  },
  void: async (f, v) => {
    const { id } = f.dataset, reason = v.reason.trim()
    if (!reason) throw Error('Escribí el motivo.')
    if (plainVoid(find(id))) { await commit(`Anulado: ${find(id).nr || find(id).name} · ${reason}`, n => { n.entries.find(r => r.id === id).voided = reason }); return go(tab) }
    if (!await online()) throw Error('Para anular hace falta internet, porque la Stornorechnung lleva número propio.')
    const s = await numbered(r => `Storno ${r.nr} de ${r.stornoOf} · ${reason}`, n => Core.storno(n, id, f.dataset.new, today(), reason)); detail(s.id); toast('Boleta anulada.')
  },
  spend: async () => {
    const s = spend, file = s.file
    const x = { id: s.id, a: s.a, name: s.name.trim(), text: s.text.trim(), c: Core.money(s.c), d: s.d, issued: today(), method: s.method, account: s.account.trim(), ref: s.ref.trim(), unpaid: s.unpaid, test: isTest() }
    if (file) Object.assign(x, { file: s.id, fileName: file.name, fileType: file.type, hash: file.hash })
    const dup = Core.duplicates(data, { ...x, kind: 'expense' })
    if (dup.length && !confirm(`Ya hay un gasto parecido: ${dup[0].name}, ${de(dup[0].d)}, ${euro(total(dup[0]))}. ¿Guardarlo igual?`)) return
    await commit(`Gasto ${x.name} · ${euro(x.c)}`, n => Core.addExpense(n, x), file && { id: s.id, bytes: file.bytes, type: file.type })
    spend = null; spending = false; area = x.a; month = x.d.slice(0, 7); go('home'); toast('Gasto guardado.')
  },
  supplier: async (f, v) => {
    const id = supplier.id || uid(), x = { id, name: v.name.trim(), email: v.email.trim().toLowerCase(), a: v.a, method: v.method, text: v.text.trim(), account: v.account.trim() }
    if (!x.name) throw Error('Falta el nombre.')
    if (suppliers().some(p => p.id !== id && p.name.toLowerCase() === x.name.toLowerCase())) throw Error('Ese proveedor ya está en la lista.')
    await commit(`Proveedor ${x.name}`, n => { n.settings.suppliers = [...(n.settings.suppliers || []).filter(p => p.id !== id), x].sort((p, q) => p.name.localeCompare(q.name)) })
    supplier = null; render(); toast('Proveedor guardado.')
  },
  move: async (f, v) => {
    const x = { id: f.dataset.id, a: f.dataset.a, type: v.type, c: Core.money(v.c), d: v.d, issued: today(), text: v.text.trim(), test: isTest() }
    await commit(`${v.type} · ${euro(x.c)}`, n => Core.addMove(n, x)); month = x.d.slice(0, 7); render(); toast('Movimiento guardado.')
  },
  bank: async (f, v) => {
    if (!v.file?.size || v.file.size > 5e6) throw Error('Elegí el archivo CSV del banco.')
    const r = Bank.read(Bank.decode(await v.file.arrayBuffer())), a = r.area || area, fresh = Bank.add(structuredClone(data), a, r.lines, isTest())
    if (fresh) await commit(`Extracto de ${label(a)}: ${fresh} movimientos`, n => Bank.add(n, a, r.lines, isTest()))
    area = a; month = r.lines.map(x => x.d).sort().at(-1).slice(0, 7); render()
    toast((fresh ? `${fresh} movimientos cargados en ${label(a)}.` : 'Ese extracto ya estaba cargado.') + (r.bad.length ? ` No pude leer ${r.bad.length === 1 ? 'la línea' : 'las líneas'} ${r.bad.slice(0, 5).join(', ')} del archivo.` : ''))
  },
  count: async (f, v) => {
    const a = f.dataset.a, d = today(), counted = Core.money(v.c), expected = Core.closing(rows().map(r => ({ ...r, pay: r.pay.filter(p => p.d <= d) })), a, d.slice(0, 7), data.settings.cash[a] || 0).end
    await commit(`Caja ${a} contada: ${euro(counted)}, según la app ${euro(expected)}`, n => { (n.counts ||= []).push({ id: f.dataset.id, a, d, counted, expected, test: isTest() }) })
    month = d.slice(0, 7); render(); toast(counted === expected ? 'La caja coincide.' : `${counted > expected ? 'Sobran' : 'Faltan'} ${euro(Math.abs(counted - expected))}.`)
  },
  import: async (f, v) => {
    const text = v.file?.size ? await v.file.text() : v.text
    if (!text.trim()) throw Error('Elegí el archivo o pegá las filas.')
    const res = Core.importSheet(structuredClone(data), text, catalog(), isTest(), uid), goods = Core.importProducts(data.settings.products || '', text)
    if (goods.n) await commit(`${goods.n} productos de la planilla`, n => { n.settings.products = goods.text })
    if (goods.n && !res.added) { render(); return toast(`${goods.n} productos cargados con su precio.`) }
    if (!res.added) throw Error(res.repeated ? 'Esas boletas ya estaban cargadas.' : 'No encontré boletas en ese texto. ' + res.bad.slice(0, 3).join(' · '))
    await commit(`Planilla: ${res.added} boletas`, n => Core.importSheet(n, text, catalog(), isTest(), uid))
    go('home'); toast(`${res.added} boletas cargadas.${goods.n ? ` ${goods.n} productos con precio.` : ''}${res.repeated ? ` ${res.repeated} ya estaban.` : ''}${res.bad.length ? ' No pude leer: ' + res.bad.join(' · ') : ''}`)
  },
  // Sin esperar la respuesta acá: mientras Gemini piensa, el resto de la app sigue andando.
  chat: async (f, v) => { const t = v.text.trim(); if (t && !asking) tell([{ text: t.slice(0, 2000) }], t).catch(e => toast(e.message)) },
  gemini: async (f, v) => {
    const g = data.settings.gemini, key = v.key.trim() || g?.key, model = v.model.trim() || Gemini.MODEL, far = linked()
    if (!key && !(far && g?.far)) throw Error('Pegá la clave de AI Studio.')
    await Gemini.check(!far ? Gemini.direct(key, model)() : key ? Drive.secret(link, { secret: key, model }) : Drive.gemini(link, { model }))
    await commit('Gemini conectado', n => { n.settings.gemini = far ? { model, far } : { key, model } }); render(); toast('Gemini conectado. Está en Anotar.')
  },
  drive: async (f, v) => {
    const url = v.url.trim(), once = link?.setup
    if (!once) throw Error('Primero copiá el código con el botón de arriba.')
    const { folders } = await Drive.ping(url, once).catch(e => { if (!e.denied) throw e; return Drive.ping(url, link.key) }), key = link.key
    await Drive.enroll(url, once, key, NAME)
    const there = await Drive.pull({ url, key }, { rev: 0 })
    if (there.rev && !link.rev) throw Error('En el Drive ya hay datos de la app. Para sumar este aparato, bloqueá la app y usá el enlace del otro.')
    // Si en el Drive no hay nada, se sube todo de nuevo desde acá.
    await alone(() => keep(data, there.rev ? { ...link, url, off: false, setup: '' } : { url, key, rev: 0 }))
    await Store.setRole('emite'); readOnly = false
    await sync(); render(); toast(`Conectado con ${folders.join(' y ')}.`); background()
  },
  join: async (f, v) => {
    const { url, key: once } = Drive.unlink(v.link), to = joining?.once === once ? joining.to : { url, key: Drive.newKey() }
    // Si algo falla después (la clave mal escrita, la señal), el segundo intento usa el mismo permiso.
    joining = { once, to }
    await Drive.enroll(url, once, to.key, NAME)
    const got = await Drive.pull(to, { rev: 0 })
    if (!got.rev) throw Error('En el Drive todavía no hay datos de la app. Conectá primero el aparato que ya usás.')
    const d = await Store.adopt(got.box, v.pass, x => ({ ...x, link: { ...to, rev: got.rev, base: x } }))
    await Store.setRole('emite'); await Store.keepWork('', null); sale = spend = null; invite = ''; joining = null; await enter(d); toast('Listo: este aparato quedó conectado.')
  },
  settings: async (f, v) => {
    Core.parseList(v.products); if (!Core.parseList(v.catalog).length) throw Error('La lista de servicios está vacía.')
    const y = today().slice(0, 4), money = Object.fromEntries(['cash-Friseur', 'cash-DJ', 'target'].map(k => [k, Core.money(v[k])]))
    if (!money.target) throw Error('El objetivo anual no puede ser cero.')
    const logo = {}
    for (const k of ['Friseur', 'DJ']) if (v['logo-' + k]?.size) try { logo[k] = 'data:image/jpeg;base64,' + btoa(Array.from(new Uint8Array(await Pack.photo(v['logo-' + k], 800)), c => String.fromCharCode(c)).join('')) } catch { throw Error('No pude leer el logo. Usá una foto JPG o PNG.') }
    await commit('Ajustes cambiados', n => {
      const s = n.settings; s.catalog = v.catalog; s.combos = true; s.products = v.products; s.target = money.target
      for (const k of ['Friseur', 'DJ']) {
        const logoId = logo[k] ? uid() : s.sender[k].logo
        if (logo[k]) (s.logos ||= {})[logoId] = logo[k]
        s.sender[k] = { ...(logoId && { logo: logoId }), address: v['address-' + k].trim(), tax: v['tax-' + k].trim(), bank: v['bank-' + k].trim(), iban: v['iban-' + k].trim() }
        s.start[`${Core.AREAS[k]}-${y}`] = Math.max(1, Number(v['start-' + k])); s.cash[k] = money['cash-' + k]
      }
      s.sender.Privado = { bank: v['bank-Privado'].trim() }
    })
    render(); toast('Ajustes guardados.')
  },
  live: async () => {
    const miss = ['Friseur', 'DJ'].filter(k => !data.settings.sender[k].address || !data.settings.sender[k].tax)
    if (miss.length) throw Error(`Primero completá nombre, dirección y Steuernummer de ${miss.map(label).join(' y ')}.`)
    if (!confirm('Desde ahora cada boleta es definitiva y no se puede borrar. ¿Seguir?')) return
    await commit('Paso a boletas definitivas', n => { n.settings.live = true }); sale = null; render()
  }
}
const changes = {
  aloud: e => { localStorage.setItem('leer', e.checked ? 'si' : 'no'); if (!e.checked) window.speechSynthesis?.cancel() },
  // Escribir 2 en un servicio con varios precios pone el segundo. Sin redibujar, para no perder el toque siguiente.
  tier: e => {
    const i = sale.items[e.dataset.n]
    try { i.ut = e.value = unit(Core.priceOf(e.value, i.tiers)) } catch { return }
    e.closest('.item').querySelectorAll('[data-act=tier]').forEach(b => b.setAttribute('aria-pressed', unit(i.tiers[b.dataset.k]) === i.ut)); totals()
  },
  unpaid: e => { sale.unpaid = e.checked },
  month: e => { if (e.value) { month = e.value; render() } },
  file: async e => {
    const f = e.files[0]
    if (!f) return
    if (!/^(image\/|application\/pdf)/.test(f.type) || f.size > 15e6) { e.value = ''; throw Error('Usá una foto o un PDF de hasta 15 MB.') }
    const bytes = await f.arrayBuffer()
    spend.file = { name: f.name, type: f.type, bytes, hash: await Store.hash(bytes) }; render()
  }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tab],[data-act]')
  if (!b) return
  once(async () => b.dataset.tab ? go(b.dataset.tab) : acts[b.dataset.act](b))
})
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; once(() => forms[f.dataset.form](f, Object.fromEntries(new FormData(f)))) })
document.addEventListener('change', e => { const c = e.target.dataset.change; if (c) once(async () => changes[c](e.target)) })
document.addEventListener('input', e => {
  const { s, g, n, f } = e.target.dataset, v = e.target.value
  if (s) {
    sale[s] = v
    if (s === 'name' && knownAddress()) { const t = document.querySelector('[data-s=addr]'); t.value = sale.addr; if (t.closest('details')) t.closest('details').open = true }
  }
  if (g) {
    spend[g] = g === 'unpaid' ? e.target.checked : v
    const x = g === 'name' && suppliers().find(p => p.name.toLowerCase() === v.trim().toLowerCase())
    if (x) { Object.assign(spend, { name: x.name, a: x.a, method: x.method, account: x.account || spend.account, text: spend.text || x.text })
      // Sin redibujar: así no se pierde el teclado ni el toque en Guardar.
      for (const k of ['text', 'account']) document.querySelector(`[data-g=${k}]`).value = spend[k]
      for (const [act, val] of [['spend-area', spend.a], ['spend-method', spend.method]]) document.querySelectorAll(`[data-act=${act}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === val))
    }
  }
  if (n) { sale.items[n][f] = f === 'k' ? e.target.checked ? 'p' : '' : v; totals() }
})
// Con el micrófono del teclado: al cerrarlo se carga lo dictado, sin tocar "Poner".
document.addEventListener('focusout', e => {
  const box = e.target
  if (box.id !== 'heard' || ear) return
  setTimeout(() => {
    const r = box.isConnected && !ear && document.activeElement !== box && box.value.trim() && understand(box.value.trim())
    if (r && (r.items.length || r.name || r.method || r.unpaid)) once(async () => voiceApply())
  }, 400)
})
document.addEventListener('focusin', e => { if (e.target.id === 'product') showProducts(); else if ($('product-list') && !e.target.closest('#product-list')) $('product-list').hidden = true })
document.addEventListener('input', e => { if (e.target.id === 'product') showProducts(); if (e.target.id === 'heard') voicePreview() })
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'product') { e.preventDefault(); $('product-list').querySelector('button')?.click() } })
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s === 'codes') { e.preventDefault(); once(async () => acts.codes()) } })

for (const e of ['online', 'offline']) addEventListener(e, () => {
  if (e === 'online') background()
  if (!data || busy) return
  if (tab === 'sale' && sale?.step === 'review') render()
  if (e === 'online' && drafts().length) toast('Volvió internet. Hay borradores para anotar en Inicio.')
})
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') background() })
setInterval(() => { if (document.visibilityState === 'visible') background() }, 60000)
// El enlace trae la clave del Drive: se lee y se saca enseguida de la barra de direcciones.
let invite = location.hash.startsWith('#conectar=') ? location.hash : ''
if (invite) history.replaceState(null, '', location.pathname)
Store.open().then(x => lockScreen(x, invite && 'join')).catch(() => { $('lock').innerHTML = '<h1>Buchhaltung</h1><p>No se puede guardar en este navegador. Abrila en una ventana normal, no privada.</p>' })
// La versión nueva se baja sola y espera a que se toque Actualizar, para no cortar algo a medio anotar.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').then(reg => {
  let asked = false
  const show = () => { $('update').hidden = !(reg.waiting && navigator.serviceWorker.controller) }
  const watch = () => reg.installing?.addEventListener('statechange', show)
  const look = () => { if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {}) }
  reg.addEventListener('updatefound', watch); watch(); show()
  $('update').querySelector('button').onclick = () => { asked = true; reg.waiting?.postMessage('actualizar') }
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload() })
  document.addEventListener('visibilitychange', look); setInterval(look, 3600000)
}).catch(() => {})
