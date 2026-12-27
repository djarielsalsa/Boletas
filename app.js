'use strict'
const $ = id => document.getElementById(id)
const { euro, de, total, paid, left } = Core
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') }
const uid = () => crypto.randomUUID()
const fresh = () => ({ entries: [], events: [], settings: { live: false, start: {}, catalog: Core.CATALOG, products: '', target: Core.TARGET, sender: { Friseur: {}, DJ: {} }, cash: { Friseur: 0, DJ: 0 }, lastBackup: '' } })

let data, area = 'Friseur', tab = 'home', month = today().slice(0, 7), readOnly = false, busy = false
let sale = null, spend = null, timer

const isTest = () => !data.settings.live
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
async function commit(message, change, file) {
  if (readOnly) throw Error('Este aparato es solo de consulta. Las boletas se hacen en el teléfono.')
  const next = structuredClone(data), result = change(next)
  next.events.push({ at: new Date().toISOString(), text: typeof message === 'function' ? message(result) : message })
  await Store.save(next, file)
  data = next
  return result
}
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

/* ---------- Entrada ---------- */
function lockScreen(exists, restoring) {
  $('app').hidden = true; $('lock').hidden = false
  $('lock').innerHTML = `<h1>Buchhaltung</h1>` + (restoring
    ? `<p>${exists ? 'La copia reemplaza todo lo que hay en este aparato.' : 'Elegí la copia y escribí la clave con la que la hiciste.'}</p>
      <form data-form="restore"><label>Archivo de la copia<input type="file" name="file" accept=".json,application/json" required></label>
      <label>Clave de la copia<input type="password" name="pass" required autocomplete="current-password"></label>
      ${exists ? '<label><input type="checkbox" name="sure" required> Entiendo que se reemplaza lo que hay ahora</label>' : ''}
      <button class="main wide">Abrir la copia</button></form><button class="wide" data-act="lock">Volver</button>`
    : exists
      ? `<form data-form="unlock"><label>Clave<input type="password" name="pass" required autocomplete="current-password"></label><button class="main wide">Entrar</button></form>
        <details><summary>Abrir una copia de seguridad</summary><button class="wide" data-act="restore-screen">Elegir copia</button></details>`
      : `<p>Tus boletas y gastos, guardados solo en este aparato y cifrados.</p>
        <form data-form="create"><label>Elegí una clave (10 caracteres o más)<input type="password" name="pass" minlength="10" required autocomplete="new-password"></label>
        <label>Repetila<input type="password" name="again" required autocomplete="new-password"></label>
        <p class="note">Si perdés la clave, los datos no se pueden recuperar. Guardala en Contraseñas del iPhone.</p>
        <button class="main wide">Empezar</button></form><button class="wide" data-act="restore-screen">Ya tengo una copia</button>`)
}
async function enter(d) {
  data = d; readOnly = (await Store.role()) === 'consulta'
  $('lock').hidden = true; $('lock').innerHTML = ''; $('app').hidden = false
  navigator.storage?.persist?.()
  go('home')
}

/* ---------- Pantallas ---------- */
const TABS = { home: 'Inicio', sale: 'Boleta', spend: 'Gasto', close: 'Cierre', settings: 'Ajustes' }
function go(t) { tab = t; render(); scrollTo(0, 0) }
function render() {
  $('banner').textContent = readOnly ? 'Solo consulta · las boletas se hacen en el teléfono' : isTest() ? 'Modo prueba · las boletas salen como ENTWURF' : ''
  $('tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}"${k === tab ? ' aria-current="page"' : ''}>${v}</button>`).join('')
  $('view').innerHTML = { home, sale: saleView, spend: spendView, close: closeView, settings: settingsView }[tab]()
  if (tab === 'sale' && sale?.step === 'edit') totals()
}
const seg = (act, value, options) => `<div class="seg">${options.map(o => `<button type="button" data-act="${act}" data-v="${o}" aria-pressed="${o === value}">${o}</button>`).join('')}</div>`
const monthInput = () => `<label>Mes<input type="month" data-change="month" value="${month}"></label>`

function rowButton(r) {
  const open = left(r), out = r.kind === 'expense'
  return `<button data-act="detail" data-id="${r.id}"><span>${esc(r.name)}<small>${esc(r.nr || 'Gasto')} · ${de(r.d)}${r.canceledBy ? ' · anulada' : open ? ' · falta cobrar' : ''}</small></span><b>${out ? '−' : ''}${euro(total(r))}</b></button>`
}
function home() {
  const all = rows(), mine = all.filter(r => r.a === area), f = Core.flows(mine).filter(x => x.d.startsWith(month))
  const income = Core.sum(f.filter(x => x.r.kind === 'sale').map(x => x.n)), costs = -Core.sum(f.filter(x => x.r.kind === 'expense').map(x => x.n))
  const open = mine.filter(r => r.kind === 'sale' && left(r) > 0), year = month.slice(0, 4), a = Core.annual(all, year), T = data.settings.target
  const level = a >= T ? 'Llegaste al objetivo.' : a >= T * .98 ? 'Estás muy cerca del objetivo.' : a >= T * .92 ? 'Te acercás al objetivo.' : a >= T * .8 ? 'Pasaste el 80 % del objetivo.' : ''
  const last = data.settings.lastBackup, days = last ? Math.floor((Date.now() - Date.parse(last)) / 864e5) : null
  const list = mine.filter(r => r.d.startsWith(month)).sort((x, y) => y.d.localeCompare(x.d) || (y.nr || '').localeCompare(x.nr || ''))
  return `${seg('area', area, ['Friseur', 'DJ', 'Privado'])}${monthInput()}
    ${data.entries.length && !readOnly && (days === null || days >= 7) ? `<div class="note row between"><span class="grow">${days === null ? 'Todavía no hiciste una copia de seguridad.' : `La última copia es de hace ${days} días.`}</span><button data-act="backup">Hacer copia</button></div>` : ''}
    <div class="box nums"><div><small>Cobrado</small><b>${euro(income)}</b></div><div><small>Gastos</small><b>${euro(costs)}</b></div><div><small>Por cobrar</small><b>${euro(Core.sum(open.map(left)))}</b></div></div>
    <div class="box"><div class="row between"><small>Cobrado en ${year}, Friseur y DJ</small><small>objetivo ${euro(T)}</small></div><b>${euro(a)}</b><progress aria-label="Avance del objetivo anual" max="${T}" value="${Math.max(0, a)}"></progress>${level ? `<div class="note">${level} Hablalo con el Steuerberater.</div>` : ''}</div>
    ${open.length ? `<h2>Falta cobrar</h2><div class="list">${open.map(rowButton).join('')}</div>` : ''}
    <h2>Este mes</h2>${list.length ? `<div class="list">${list.map(rowButton).join('')}</div>` : '<p class="soft">No hay movimientos en este mes.</p>'}`
}

/* ---------- Boleta ---------- */
const newSale = () => ({ id: uid(), step: 'edit', a: area === 'DJ' ? 'DJ' : 'Friseur', name: '', addr: '', d: today(), method: 'Bar', items: [], codes: '' })
const catalog = () => Core.parseList(data.settings.catalog)
const products = () => Core.parseList(data.settings.products || '')
const unit = u => u == null ? '' : Core.plain(u).replace(',00', '')
const addItem = i => sale.items.push({ qt: Core.qtyText(i.q), t: i.t, ut: unit(i.u), hint: i.hint || '', known: i.known !== false })

function saleView() {
  if (!sale) sale = newSale()
  if (sale.step === 'review') return reviewView()
  const names = [...new Map(data.entries.filter(r => r.kind === 'sale' && r.a === sale.a).map(r => [r.name.toLowerCase(), r.name])).values()]
  return `<h1>Nueva boleta</h1>${seg('sale-area', sale.a, ['Friseur', 'DJ'])}
    <form data-form="review" autocomplete="off">
    <label>Cliente<input data-s="name" value="${esc(sale.name)}" list="clients" maxlength="80"></label><datalist id="clients">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    ${sale.a === 'DJ' ? `<label>Dirección del cliente<textarea data-s="addr" maxlength="200">${esc(sale.addr)}</textarea></label>` : `<details${sale.addr ? ' open' : ''}><summary>Agregar dirección</summary><textarea data-s="addr" aria-label="Dirección del cliente" maxlength="200">${esc(sale.addr)}</textarea></details>`}
    <label>Fecha del servicio<input type="date" data-s="d" value="${sale.d}" max="${today()}"></label>
    ${sale.a === 'Friseur' ? `<h2>Servicios</h2><div class="chips">${catalog().map((s, i) => `<button type="button" data-act="service" data-i="${i}">${esc(s.code)}</button>`).join('')}</div>
    <div class="row"><input class="grow" aria-label="Escribir códigos" placeholder="fb+kur+fön" data-s="codes" value="${esc(sale.codes)}" autocapitalize="off" autocorrect="off" spellcheck="false"><button type="button" data-act="codes">Agregar</button></div>
    ${products().length ? `<label>Producto<select data-change="product"><option value="">Elegir producto…</option>${products().map((p, i) => `<option value="${i}">${esc(p.name)}${p.u == null ? '' : ' · ' + euro(p.u)}</option>`).join('')}</select></label>` : ''}` : '<h2>Detalle</h2>'}
    <div id="items">${sale.items.map(itemRow).join('')}</div>
    <button type="button" class="wide" data-act="blank">Agregar otro renglón</button>
    <div class="total"><span>Total</span><span id="sum" class="num"></span></div>
    ${seg('method', sale.method, ['Bar', 'Überweisung'])}
    <button class="main wide">Revisar boleta</button></form>`
}
const itemRow = (i, n) => `<div class="item"><label class="desc">Descripción<input data-n="${n}" data-f="t" maxlength="60" value="${esc(i.t)}"></label><label>Cant.<input data-n="${n}" data-f="qt" inputmode="decimal" value="${esc(i.qt)}"></label><label>Precio €<input data-n="${n}" data-f="ut" inputmode="decimal" value="${esc(i.ut)}"></label><button type="button" data-act="remove" data-i="${n}" aria-label="Quitar ${esc(i.t || 'renglón')}">✕</button>${i.hint ? `<small>Precio: ${esc(i.hint)}</small>` : ''}${i.known ? '' : '<small class="bad">Código que no conozco. Sale tal como está escrito.</small>'}</div>`
function totals() {
  let c = 0
  for (const i of sale.items) try { c += Core.lineTotal({ q: Core.quantity(i.qt), u: Core.money(i.ut) }) } catch {}
  $('sum').textContent = euro(c)
}
function draft() {
  const items = sale.items.filter(i => i.t.trim() || i.ut.trim()).map(i => {
    if (!i.ut.trim()) throw Error(`Falta el precio de "${i.t}".`)
    return { q: Core.quantity(i.qt), t: i.t.trim(), u: Core.money(i.ut) }
  })
  const r = { id: sale.id, a: sale.a, name: sale.name.trim(), addr: sale.addr.trim(), d: sale.d, issued: today(), method: sale.method, items, test: isTest(), from: { ...data.settings.sender[sale.a] } }
  if (sale.codes.trim()) throw Error('Quedaron códigos sin agregar. Tocá "Agregar".')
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
    <p class="soft">${r.method === 'Bar' ? `Queda cobrada en efectivo el ${de(r.d)}.` : 'Queda por cobrar hasta que entre la transferencia.'} Número: ${esc(Core.nextNumber(data, r.a, r.issued.slice(0, 4), r.test))}</p>
    <button class="main wide" data-act="issue">Emitir boleta</button><p></p><button class="wide" data-act="edit">Corregir</button>`
}

/* ---------- Detalle ---------- */
function detail(id) {
  const r = find(id), out = r.kind === 'expense', sales = rows().filter(x => x.kind === 'sale' && x.id !== id).sort((a, b) => b.issued.localeCompare(a.issued) || b.nr.localeCompare(a.nr)).slice(0, 40)
  $('view').innerHTML = `<button data-tab="${tab}">Volver</button><h1>${out ? 'Gasto' : r.stornoOf ? 'Anulación' : 'Boleta'}</h1>${paper(r)}
    ${r.canceledBy ? `<div class="note">Anulada con ${esc(r.canceledBy)}.</div>` : ''}${r.stornoOf ? `<div class="note">Anula la boleta ${esc(r.stornoOf)}.</div>` : ''}
    ${out ? '' : `<p>${r.pay.map(p => `${p.c < 0 ? 'Devuelto' : 'Cobrado'} el ${de(p.d)}: ${euro(Math.abs(p.c))}`).join('<br>') || (r.canceledBy || r.stornoOf ? 'Sin movimiento de dinero.' : 'Sin cobros.')}</p>
      <button class="main wide" data-act="pdf" data-id="${id}">PDF de la boleta</button>
      ${left(r) > 0 && !readOnly ? `<h2>Cobro</h2><form data-form="collect" data-id="${id}" data-pay="${uid()}"><div class="row"><label class="grow">Entró el<input type="date" name="d" required min="${r.d}" max="${today()}" value="${today()}"></label><label class="grow">Importe €<input name="c" inputmode="decimal" required value="${Core.plain(left(r))}"></label></div><button class="wide">Marcar como cobrada</button></form>` : ''}
      ${sales.length ? `<h2>Imprimir dos en una hoja</h2><div class="row"><select class="grow" id="pair" aria-label="Segunda boleta">${sales.map(s => `<option value="${s.id}">${esc(s.nr)} · ${esc(s.name)}</option>`).join('')}</select><button data-act="sheet" data-id="${id}">Hoja doble</button></div>` : ''}`}
    ${r.file ? `<button class="wide" data-act="receipt" data-id="${id}">Ver comprobante</button>` : out ? '<p class="bad">Falta el comprobante.</p>' : ''}
    ${readOnly || r.canceledBy || r.stornoOf ? '' : `<details><summary>Anular</summary><p class="soft">${out ? 'El gasto deja de contar, pero queda en el historial.' : 'La boleta se conserva y se crea una Stornorechnung con número propio.'}</p><form data-form="void" data-id="${id}" data-new="${uid()}"><label>Motivo${out ? '' : ' (en alemán, sale en el PDF)'}<input name="reason" required maxlength="60"></label><button class="danger wide">Anular</button></form></details>`}`
  scrollTo(0, 0)
}

/* ---------- Gasto ---------- */
const newSpend = () => ({ id: uid(), a: area, method: 'Bar', name: '', text: '', c: '', d: today(), account: '', ref: '', file: null })
function spendView() {
  if (!spend) spend = newSpend()
  const s = spend, field = (k, l, x = '') => `<label>${l}<input data-g="${k}" value="${esc(s[k])}" maxlength="80" ${x}></label>`
  return `<h1>Nuevo gasto</h1>${seg('spend-area', s.a, ['Friseur', 'DJ', 'Privado'])}
    <form data-form="spend" autocomplete="off"><label>Foto o PDF del comprobante<input type="file" data-change="file" accept="image/*,application/pdf"></label>${s.file ? `<p class="ok">Listo: ${esc(s.file.name)}</p>` : ''}
    ${field('name', 'Proveedor')}${field('c', 'Importe €', 'inputmode="decimal"')}${field('text', 'Qué compraste (en alemán)')}<label>Fecha de pago<input type="date" data-g="d" value="${s.d}" max="${today()}"></label>
    <p class="soft">¿Cómo lo pagaste? Überweisung incluye tarjeta y débito.</p>${seg('spend-method', s.method, ['Bar', 'Überweisung'])}
    <details><summary>Datos para la contadora</summary>${field('ref', 'Número de factura')}${field('account', 'Gegenkonto')}</details>
    <button class="main wide">Guardar gasto</button></form>`
}

/* ---------- Cierre ---------- */
function closeView() {
  const a = area === 'Privado' ? 'Friseur' : area, c = Core.closing(rows(), a, month, data.settings.cash[a] || 0)
  const book = (name, list, info) => `<div class="box"><h2>${name}</h2><p>${list.length ? `${list.length} ${list.length === 1 ? 'movimiento' : 'movimientos'}` : 'Keine Buchungen'}<br><small>${info}</small></p><div class="row"><button class="grow" data-act="book" data-v="${name}">PDF</button><button class="grow" data-act="csv" data-v="${name}">CSV</button></div></div>`
  return `<h1>Cierre del mes</h1>${seg('area', a, ['Friseur', 'DJ'])}${monthInput()}
    ${c.negative ? '<div class="note">La caja queda en negativo. Falta un ingreso o el saldo inicial en Ajustes.</div>' : ''}
    ${book('Kasse', c.kasse, `Empieza con ${euro(c.opening)} y termina con ${euro(c.end)}`)}${book('Bank', c.bank, 'Ordenado por fecha de pago. Todavía no se compara con el extracto.')}
    ${c.noReceipt.length ? `<h2>Gastos sin comprobante</h2><div class="list">${c.noReceipt.map(rowButton).join('')}</div>` : ''}
    ${c.open.length ? `<h2>Falta cobrar</h2><div class="list">${c.open.map(rowButton).join('')}</div>` : ''}`
}

/* ---------- Ajustes ---------- */
function settingsView() {
  const s = data.settings, y = today().slice(0, 4), S = k => s.sender[k]
  const who = k => `<details><summary>Datos de ${k} para la boleta</summary><label>Nombre y dirección<textarea name="address-${k}" maxlength="240">${esc(S(k).address)}</textarea></label><label>Steuernummer<input name="tax-${k}" value="${esc(S(k).tax)}"></label><label>Banco<input name="bank-${k}" value="${esc(S(k).bank)}"></label><label>IBAN<input name="iban-${k}" value="${esc(S(k).iban)}"></label>
    <label>Primer número de ${y} en esta app<input name="start-${k}" inputmode="numeric" pattern="[0-9]{1,4}" value="${esc(s.start[`${Core.AREAS[k]}-${y}`] || 1)}"></label><label>Efectivo en caja al empezar €<input name="cash-${k}" inputmode="decimal" value="${Core.plain(s.cash[k] || 0)}"></label></details>`
  return `<h1>Ajustes</h1>
    <div class="box"><h2>Copia de seguridad</h2><p class="soft">${s.lastBackup ? 'Última: ' + new Date(s.lastBackup).toLocaleString('es') : 'Todavía no hiciste ninguna.'} Va cifrada con tu clave e incluye los comprobantes.</p><button class="main wide" data-act="backup">Guardar copia</button><p></p><button class="wide" data-act="restore-screen">Abrir una copia</button></div>
    ${readOnly ? '' : `<form data-form="settings">${who('Friseur')}${who('DJ')}
    <details><summary>Servicios y precios</summary><p class="soft">Un servicio por línea: código ; nombre ; precio ; ayuda. Sin precio, la app lo pregunta.</p><textarea name="catalog" rows="15" spellcheck="false">${esc(s.catalog)}</textarea></details>
    <details><summary>Productos</summary><p class="soft">Un producto por línea: código ; nombre ; precio.</p><textarea name="products" rows="8" spellcheck="false">${esc(s.products)}</textarea></details>
    <label>Objetivo anual €<input name="target" inputmode="decimal" value="${Core.plain(s.target)}"></label><button class="main wide">Guardar ajustes</button></form>
    <div class="box"><h2>${s.live ? 'Boletas definitivas' : 'Modo prueba'}</h2>${s.live ? '<p>Las boletas salen con número definitivo.</p>' : `<p>Antes de pasar a boletas definitivas, probá la app y confirmá con el Steuerberater la numeración, el formato y el registro de efectivo (TSE). Las pruebas quedan aparte y no se cuentan.</p><form data-form="live"><label><input type="checkbox" required> Ya lo confirmé con el Steuerberater</label><button class="wide">Pasar a boletas definitivas</button></form>`}</div>`}
    <div class="box"><h2>Este aparato</h2><p>${readOnly ? 'Solo consulta. Para ver lo último, abrí una copia nueva del teléfono.' : 'Hace boletas. Tiene que ser el único: si dos aparatos emiten, se repiten números.'}</p><button class="wide" data-act="role">${readOnly ? 'Hacer boletas en este aparato' : 'Usar solo para consulta'}</button></div>
    <details><summary>Historial</summary>${data.events.slice(-100).reverse().map(e => `<p class="soft">${new Date(e.at).toLocaleString('es')} · ${esc(e.text)}</p>`).join('')}</details>
    <button class="wide" data-act="lock">Bloquear</button><p class="soft">Versión 0.2</p>`
}

/* ---------- Acciones ---------- */
const acts = {
  lock: () => location.reload(),
  'restore-screen': async () => lockScreen(await Store.open(), true),
  area: b => { area = b.dataset.v; render() },
  detail: b => detail(b.dataset.id),
  'sale-area': b => { sale.a = b.dataset.v; render() },
  method: b => { sale.method = b.dataset.v; render() },
  service: b => { const s = catalog()[b.dataset.i]; addItem({ q: 100, t: s.name, u: s.u, hint: s.hint }); render() },
  codes: () => { Core.parseCodes(sale.codes, catalog()).forEach(addItem); sale.codes = ''; render() },
  blank: () => { addItem({ q: 100, t: '', u: null }); render() },
  remove: b => { sale.items.splice(b.dataset.i, 1); render() },
  edit: () => { sale.step = 'edit'; render() },
  issue: async () => {
    const d = draft()
    const r = await commit(x => `Boleta ${x.nr} · ${euro(total(x))}`, n => Core.issue(n, d))
    sale = null; area = r.a; month = r.d.slice(0, 7); tab = 'home'; render(); detail(r.id); toast(`Boleta ${r.nr} guardada.`)
  },
  pdf: b => { const r = find(b.dataset.id); return deliver(Pdf.single(r), r.nr + '.pdf') },
  sheet: b => { const p = [find(b.dataset.id), find($('pair').value)].sort((x, y) => x.nr.localeCompare(y.nr)); return deliver(Pdf.sheet(p), p.map(x => x.nr).join('_') + '.pdf') },
  receipt: async b => { const r = find(b.dataset.id); await deliver(await Store.file(r.file), r.fileName) },
  'spend-area': b => { spend.a = b.dataset.v; render() },
  'spend-method': b => { spend.method = b.dataset.v; render() },
  book: b => exportBook(b.dataset.v, 'pdf'),
  csv: b => exportBook(b.dataset.v, 'csv'),
  backup: async () => {
    if (!await deliver(await Store.backup(), `Buchhaltung-${today()}.json`)) return
    if (!readOnly) await commit('Copia de seguridad', n => { n.settings.lastBackup = new Date().toISOString() })
    render(); toast('Copia lista. Guardala en Archivos o en Drive.')
  },
  role: async () => {
    if (readOnly && !confirm('¿El otro aparato ya no va a hacer boletas? Si los dos emiten, se repiten números.')) return
    await Store.setRole(readOnly ? 'emite' : 'consulta'); readOnly = !readOnly; render()
  }
}
function exportBook(name, type) {
  const a = area === 'Privado' ? 'Friseur' : area, c = Core.closing(rows(), a, month, data.settings.cash[a] || 0), list = Core.closingRows(c, name)
  const file = `${isTest() ? 'TEST-' : ''}${a}-${month}-${name}`, [y, m] = month.split('-')
  return deliver(type === 'csv' ? new Blob([Core.csv(list)], { type: 'text/csv' }) : Pdf.book(`${name} ${a} ${m}/${y}`, isTest() ? 'TEST – Entwurf' : 'Alle Beträge in EUR', list), `${file}.${type}`)
}
const forms = {
  create: async (f, v) => {
    if (v.pass !== v.again) throw Error('Las dos claves no son iguales.')
    const d = fresh(); await Store.create(v.pass, d); await enter(d)
  },
  unlock: async (f, v) => enter(await Store.unlock(v.pass)),
  restore: async (f, v) => {
    const d = await Store.restore(await v.file.text(), v.pass)
    // Una copia abierta en otro aparato empieza como consulta para no repetir números.
    await Store.setRole('consulta'); sale = spend = null; await enter(d); toast('Copia abierta. Este aparato quedó como solo consulta; se cambia en Ajustes.')
  },
  review: () => { if (readOnly) throw Error('Este aparato es solo de consulta.'); draft(); sale.step = 'review'; render(); scrollTo(0, 0) },
  collect: async (f, v) => {
    const { id, pay } = f.dataset
    await commit(r => `Cobro de ${r.nr} · ${v.c} €`, n => Core.collect(n, id, pay, v.d, Core.money(v.c), today())); detail(id); toast('Cobro guardado.')
  },
  void: async (f, v) => {
    const { id } = f.dataset, reason = v.reason.trim()
    if (!reason) throw Error('Escribí el motivo.')
    if (find(id).kind === 'expense') { await commit(`Gasto anulado: ${find(id).name} · ${reason}`, n => { n.entries.find(r => r.id === id).voided = reason }); return go(tab) }
    const s = await commit(r => `Storno ${r.nr} de ${r.stornoOf} · ${reason}`, n => Core.storno(n, id, f.dataset.new, today(), reason)); detail(s.id); toast('Boleta anulada.')
  },
  spend: async () => {
    const s = spend, file = s.file
    const x = { id: s.id, a: s.a, name: s.name.trim(), text: s.text.trim(), c: Core.money(s.c), d: s.d, issued: today(), method: s.method, account: s.account.trim(), ref: s.ref.trim(), test: isTest() }
    if (file) Object.assign(x, { file: s.id, fileName: file.name, hash: file.hash })
    const dup = Core.duplicates(data, { ...x, kind: 'expense' })
    if (dup.length && !confirm(`Ya hay un gasto parecido: ${dup[0].name}, ${de(dup[0].d)}, ${euro(total(dup[0]))}. ¿Guardarlo igual?`)) return
    await commit(`Gasto ${x.name} · ${euro(x.c)}`, n => Core.addExpense(n, x), file && { id: s.id, bytes: file.bytes, type: file.type })
    spend = null; area = x.a; month = x.d.slice(0, 7); go('home'); toast('Gasto guardado.')
  },
  settings: async (f, v) => {
    Core.parseList(v.products); if (!Core.parseList(v.catalog).length) throw Error('La lista de servicios está vacía.')
    const y = today().slice(0, 4), money = Object.fromEntries(['cash-Friseur', 'cash-DJ', 'target'].map(k => [k, Core.money(v[k])]))
    if (!money.target) throw Error('El objetivo anual no puede ser cero.')
    await commit('Ajustes cambiados', n => {
      const s = n.settings; s.catalog = v.catalog; s.products = v.products; s.target = money.target
      for (const k of ['Friseur', 'DJ']) {
        s.sender[k] = { address: v['address-' + k].trim(), tax: v['tax-' + k].trim(), bank: v['bank-' + k].trim(), iban: v['iban-' + k].trim() }
        s.start[`${Core.AREAS[k]}-${y}`] = Math.max(1, Number(v['start-' + k])); s.cash[k] = money['cash-' + k]
      }
    })
    render(); toast('Ajustes guardados.')
  },
  live: async () => {
    const miss = ['Friseur', 'DJ'].filter(k => !data.settings.sender[k].address || !data.settings.sender[k].tax)
    if (miss.length) throw Error(`Primero completá nombre, dirección y Steuernummer de ${miss.join(' y ')}.`)
    if (!confirm('Desde ahora cada boleta es definitiva y no se puede borrar. ¿Seguir?')) return
    await commit('Paso a boletas definitivas', n => { n.settings.live = true }); sale = null; render()
  }
}
const changes = {
  month: e => { if (e.value) { month = e.value; render() } },
  product: e => { if (e.value !== '') { const p = products()[e.value]; addItem({ q: 100, t: p.name, u: p.u }); render() } },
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
    // Cliente conocido: recupera su dirección si todavía no hay una.
    if (s === 'name' && !sale.addr) {
      const old = data.entries.findLast(r => r.kind === 'sale' && r.a === sale.a && r.addr && r.name.toLowerCase() === v.trim().toLowerCase())
      if (old) { sale.addr = old.addr; const t = document.querySelector('[data-s=addr]'); t.value = old.addr; if (t.closest('details')) t.closest('details').open = true }
    }
  }
  if (g) spend[g] = v
  if (n) { sale.items[n][f] = v; totals() }
})
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s === 'codes') { e.preventDefault(); once(async () => acts.codes()) } })

Store.open().then(x => lockScreen(x)).catch(() => { $('lock').innerHTML = '<h1>Buchhaltung</h1><p>No se puede guardar en este navegador. Abrila en una ventana normal, no privada.</p>' })
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js')
