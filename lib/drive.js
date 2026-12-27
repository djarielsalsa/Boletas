'use strict'
// El Drive de Ari es la base. La app habla con un programa de Apps Script que vive en esa cuenta y que guarda:
// los datos cifrados que comparten los aparatos, las boletas y comprobantes en sus carpetas, y la planilla del año.
// No toca ningún archivo que no haya creado él. Si cambia, subir VERSION: la app pide instalarlo de nuevo.
const Drive = (() => {
  const URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/
  const VERSION = 4
  const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), x => x.toString(16).padStart(2, '0')).join('')

  // Este código corre en Google, no en el teléfono.
  /* eslint-disable no-undef */
  function server() {
    const AREAS = {
      FR: { root: /^\d\d\.\s*Friseur Rechnung$/i, find: 'Friseur Rechnung', month: (m, y, name) => m + '.' + name + ' ' + y },
      DAL: { root: /^\d\d\.\s*Dj Rechnung$/i, find: 'Dj Rechnung', month: (m, y) => 'DJ ' + m + '.' + y }
    }
    const MONTHS = ['JANUAR', 'FEBRUAR', 'MÄRZ', 'APRIL', 'MAI', 'JUNI', 'JULI', 'AUGUST', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DEZEMBER']
    const folders = it => { const out = []; while (it.hasNext()) out.push(it.next()); return out }
    const child = (parent, name) => folders(parent.getFolders()).find(f => f.getName().trim() === name) || parent.createFolder(name)

    // La carpeta principal se busca por su nombre una vez y después se recuerda, aunque le cambien el nombre.
    function root(code) {
      const memory = PropertiesService.getScriptProperties(), known = memory.getProperty(code)
      if (known) try { const f = DriveApp.getFolderById(known); if (!f.isTrashed()) return f } catch (e) {}
      const found = folders(DriveApp.searchFolders('title contains "' + AREAS[code].find + '" and trashed = false')).filter(f => AREAS[code].root.test(f.getName().trim()))
      if (found.length !== 1) throw Error((found.length ? 'Hay más de una carpeta' : 'No encontré la carpeta') + ' "' + AREAS[code].find + '" en el Drive.')
      memory.setProperty(code, found[0].getId())
      return found[0]
    }
    // Usa la carpeta del año y del mes si ya existe. Si no, la crea con el mismo estilo de nombre que las anteriores.
    function target(code, year, month, test) {
      const base = test ? child(root(code), 'TEST (se puede borrar)') : root(code)
      const years = folders(base.getFolders()).filter(f => new RegExp('^' + code + '-\\d{4}').test(f.getName())).sort((a, b) => a.getName() < b.getName() ? 1 : -1)
      const inYear = years.find(f => f.getName().indexOf(code + '-' + year) === 0) || base.createFolder(years.length ? years[0].getName().trim().replace(/\d{4}/, year) : code + '-' + year)
      const is = code === 'FR' ? new RegExp('^' + month + '\\D') : new RegExp('^DJ\\s*' + month + '\\.' + year)
      return folders(inYear.getFolders()).find(f => is.test(f.getName().trim())) || inYear.createFolder(AREAS[code].month(month, year, MONTHS[month - 1]))
    }
    // Todo lo de la app, menos las boletas, vive en una carpeta propia.
    function home() {
      const memory = PropertiesService.getScriptProperties(), known = memory.getProperty('APP')
      if (known) try { const f = DriveApp.getFolderById(known); if (!f.isTrashed()) return f } catch (e) {}
      const f = DriveApp.createFolder('Buchhaltung App')
      memory.setProperty('APP', f.getId())
      return f
    }
    const first = (folder, name) => { const it = folder.getFilesByName(name); return it.hasNext() ? it.next() : null }
    const DATA = 'datos-cifrados.json'
    // Los datos llevan un número de versión. Solo se acepta un cambio hecho sobre la última: así dos aparatos no se pisan ni repiten números.
    function pull(q) {
      const f = first(home(), DATA)
      if (!f) return { rev: 0 }
      const d = JSON.parse(f.getBlob().getDataAsString())
      return d.rev === q.rev ? { rev: d.rev } : { rev: d.rev, box: d.box }
    }
    function push(q) {
      if (typeof q.box !== 'string' || q.box.length < 50) throw Error('Los datos llegaron incompletos.')
      const app = home(), f = first(app, DATA), old = f ? f.getBlob().getDataAsString() : '', rev = f ? JSON.parse(old).rev : 0
      if (rev !== q.rev) return { conflict: true, rev: rev }
      const text = JSON.stringify({ rev: rev + 1, box: q.box })
      if (!f) { app.createFile(DATA, text, 'application/json'); return { rev: 1 } }
      // Una copia por día, de cómo estaba antes del primer cambio. Se guardan 60 días.
      const day = t => 'datos-' + Utilities.formatDate(t, 'Europe/Berlin', 'yyyy-MM-dd') + '.json', copies = child(app, 'Copias'), now = new Date()
      if (!first(copies, day(now))) {
        copies.createFile(day(now), old, 'application/json')
        const limit = day(new Date(now.getTime() - 60 * 864e5))
        folders(copies.getFiles()).forEach(c => { if (/^datos-\d{4}-\d\d-\d\d\.json$/.test(c.getName()) && c.getName() < limit) c.setTrashed(true) })
      }
      f.setContent(text)
      return { rev: rev + 1 }
    }
    // La planilla del año se escribe entera cada vez. La de Ari no se toca.
    function sheet(q) {
      if (!/^\d{4}$/.test(q.year) || !Array.isArray(q.tabs)) throw Error('La planilla llegó incompleta.')
      const memory = PropertiesService.getScriptProperties(), name = 'Buchhaltung ' + q.year + (q.test ? ' TEST' : ''), at = JSON.parse(memory.getProperty(name) || '{}')
      if (at.rev > q.rev) return {}
      let book = null
      if (at.id) try { if (!DriveApp.getFileById(at.id).isTrashed()) book = SpreadsheetApp.openById(at.id) } catch (e) {}
      if (!book) {
        book = SpreadsheetApp.create(name); book.setSpreadsheetLocale('de_DE'); book.setSpreadsheetTimeZone('Europe/Berlin')
        DriveApp.getFileById(book.getId()).moveTo(home()); book.getSheets()[0].setName(q.tabs[0].name)
        memory.setProperty(name, JSON.stringify({ id: book.getId(), rev: 0 }))
      }
      q.tabs.forEach(t => {
        const s = book.getSheetByName(t.name) || book.insertSheet(t.name), w = t.rows[0].length, dates = {}
        const rows = t.rows.map((r, i) => r.map((v, k) => {
          const d = i && /^(\d{4})-(\d\d)-(\d\d)$/.exec(v)
          if (d) { dates[k + 1] = 1; return new Date(d[1], d[2] - 1, d[3], 12) }
          return typeof v === 'string' && /^\s*[=+@\-']/.test(v) ? "'" + v : v
        }))
        if (s.getMaxRows() < rows.length) s.insertRowsAfter(s.getMaxRows(), rows.length - s.getMaxRows())
        s.clearContents()
        s.getRange(1, 1, rows.length, w).setValues(rows)
        s.getRange(1, 1, 1, w).setFontWeight('bold'); s.setFrozenRows(1)
        s.getRange(1, 1).setNote('La escribe la app. Lo que se cambie a mano se pierde.')
        if (rows.length > 1) { t.money.forEach(k => s.getRange(2, k, rows.length - 1, 1).setNumberFormat('#,##0.00')); Object.keys(dates).forEach(k => s.getRange(2, Number(k), rows.length - 1, 1).setNumberFormat('dd.mm.yyyy')) }
      })
      memory.setProperty(name, JSON.stringify({ id: book.getId(), rev: q.rev }))
      return {}
    }
    const TYPES = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/
    function put(q) {
      const day = /^(\d{4})-(0[1-9]|1[0-2])-\d\d$/.exec(q.d)
      if (!day || !TYPES.test(q.type) || ['Friseur', 'DJ', 'Privado'].indexOf(q.a) < 0 || typeof q.body !== 'string' || !q.body || !q.id) throw Error('El comprobante llegó incompleto.')
      const folder = [q.test ? 'Gastos TEST' : 'Gastos', q.a === 'DJ' ? 'Eventos' : q.a, day[1], day[2]].reduce(child, home())
      const name = String(q.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').slice(0, 120), mark = 'Buchhaltung ' + q.id, it = folder.getFilesByName(name)
      while (it.hasNext()) { const f = it.next(); if (f.getDescription() === mark && Utilities.base64Encode(f.getBlob().getBytes()) === q.body) return { file: f.getId() } }
      const f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(q.body), q.type, name)); f.setDescription(mark)
      return { file: f.getId() }
    }
    function get(q) {
      const f = DriveApp.getFileById(q.file)
      if (!q.id || f.getDescription() !== 'Buchhaltung ' + q.id) throw Error('Ese comprobante no es de la app.')
      const b = f.getBlob()
      return { type: b.getContentType(), body: Utilities.base64Encode(b.getBytes()) }
    }
    // Cada aparato tiene su propia clave, que se puede quitar. Acá solo se guarda su huella.
    // La clave del código y la de cada enlace sirven una sola vez, para anotar un aparato.
    const print = k => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(k)))
    const props = () => PropertiesService.getScriptProperties(), devices = () => JSON.parse(props().getProperty('DEVICES') || '{}'), store = d => props().setProperty('DEVICES', JSON.stringify(d))
    const good = k => typeof k === 'string' && /^\w{48}$/.test(k)
    function enroll(q) {
      const all = devices(), now = Date.now(), mine = good(q.mine) && print(q.mine), h = print(q.key), invite = JSON.parse(props().getProperty('INVITE') || '{}')
      if (!mine) throw Error('El pedido llegó incompleto.')
      if (all[mine]) return {}
      if (q.key === KEY && props().getProperty('USED') !== h) props().setProperty('USED', h)
      else if (invite.h === h && now < invite.until) props().setProperty('INVITE', '{}')
      else throw Error('Ese enlace o código ya se usó o venció. Pedí uno nuevo desde un aparato conectado.')
      all[mine] = { name: String(q.name || 'Aparato').slice(0, 30), at: now }; store(all)
      return {}
    }
    const invite = q => { if (!good(q.code)) throw Error('El pedido llegó incompleto.'); props().setProperty('INVITE', JSON.stringify({ h: print(q.code), until: Date.now() + 15 * 60000 })); return {} }
    const list = q => { const all = devices(), me = print(q.key); return { devices: Object.keys(all).map(h => ({ id: h, name: all[h].name, at: all[h].at, me: h === me })) } }
    const revoke = q => { const all = devices(), id = q.me ? print(q.key) : q.id; if (Object.keys(all).length < 2) throw Error('Es el único aparato conectado.'); delete all[id]; store(all); return {} }
    // Gemini se llama desde acá: la clave queda en Google y ningún aparato la recibe. Hay un tope de pedidos por día.
    const LIMIT = 300
    function google(key, model, body) {
      if (!/^[\w.-]{1,80}$/.test(model)) throw Error('Ese modelo no sirve.')
      let r
      try { r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + (body ? ':generateContent' : ''), Object.assign({ method: body ? 'post' : 'get', headers: { 'x-goog-api-key': key }, muteHttpExceptions: true }, body && { contentType: 'application/json', payload: JSON.stringify(body) })) } catch (e) { throw Error('Google no pudo llamar a Gemini. Si es la primera vez, falta aceptar el permiso al implementar el código.') }
      let out = {}
      try { out = JSON.parse(r.getContentText()) } catch (e) {}
      return { status: r.getResponseCode(), out: out }
    }
    function gemini(q) {
      const key = props().getProperty('GEMINI')
      if (!key) throw Error('Falta la clave de Gemini. Pegala en Ajustes.')
      if (!q.body) return google(key, q.model)
      alone(() => {
        const day = Utilities.formatDate(new Date(), 'Europe/Berlin', 'yyyy-MM-dd'), seen = JSON.parse(props().getProperty('ASKED') || '{}'), n = seen.day === day ? seen.n : 0
        if (n >= LIMIT) throw Error('Gemini llegó al tope de hoy. Mañana sigue; mientras tanto podés anotar a mano.')
        props().setProperty('ASKED', JSON.stringify({ day: day, n: n + 1 }))
      })
      return google(key, q.model, q.body)
    }
    // Una clave nueva reemplaza a la anterior solo si Gemini la acepta.
    function secret(q) {
      if (!q.secret) { props().deleteProperty('GEMINI'); return { status: 200, out: {} } }
      const r = google(String(q.secret), q.model)
      if (r.status === 200) { props().setProperty('GEMINI', String(q.secret)); return { status: 200, out: {} } }
      return r
    }
    function alone(work) {
      const lock = LockService.getScriptLock()
      try { lock.waitLock(30000) } catch (e) { throw Error('Está ocupado con otro aparato. Se reintenta solo.') }
      try { return work() } finally { lock.releaseLock() }
    }
    function run(q) {
      if (!q || typeof q.key !== 'string') throw Error('El pedido llegó incompleto.')
      if (q.op === 'enroll') return Object.assign({ ok: true }, enroll(q))
      const setup = q.key === KEY && props().getProperty('USED') !== print(q.key)
      if (!devices()[print(q.key)] && !(setup && q.ping)) throw Error('Este aparato no tiene permiso.')
      if (q.ping) return { ok: true, version: VERSION, folders: [root('FR').getName().trim(), root('DAL').getName().trim()] }
      const op = { pull: pull, push: push, sheet: sheet, put: put, get: get, invite: invite, devices: list, revoke: revoke, gemini: gemini, secret: secret }[q.op]
      if (op) return Object.assign({ ok: true }, op(q))
      const nr = /^(TEST-)?(FR|DAL)-\d{4}-\d{4,6}$/.exec(q.nr), day = /^(\d{4})-(0[1-9]|1[0-2])-\d\d$/.exec(q.issued)
      if (!nr || !day || typeof q.pdf !== 'string' || q.pdf.indexOf('JVBER') !== 0) throw Error('La boleta llegó incompleta.')
      const folder = target(nr[2], day[1], day[2], !!nr[1]), name = q.nr + '.pdf', mark = 'Buchhaltung ' + q.id, old = folder.getFilesByName(name)
      // Nunca reemplaza: si ya está la misma boleta, no hace nada; si es otra con ese número, avisa.
      if (old.hasNext()) return old.next().getDescription() === mark ? { ok: true } : { ok: true, exists: true }
      folder.createFile(Utilities.newBlob(Utilities.base64Decode(q.pdf), 'application/pdf', name)).setDescription(mark)
      return { ok: true }
    }
    return e => {
      let out
      // De a uno, para no pisarse. Esperar a Gemini o bajar un comprobante no frena a los otros aparatos.
      try { const q = JSON.parse(e.postData.contents); out = q && ['gemini', 'secret', 'get'].indexOf(q.op) >= 0 ? run(q) : alone(() => run(q)) } catch (err) { out = { error: String(err.message || err) } }
      return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON)
    }
  }
  /* eslint-enable no-undef */
  const script = key => `// Buchhaltung: guarda la app, las boletas y la planilla en tu Drive. No compartas este código: lleva tu clave.\nconst KEY = '${key}'\nconst VERSION = ${VERSION}\nconst handle = (${server})()\nfunction doPost(e) { return handle(e) }\n`

  async function call(url, body) {
    if (!URL_OK.test(url)) throw Error('Esa dirección no sirve. Tiene que empezar con https://script.google.com/macros/s/ y terminar en /exec.')
    let r
    // Sin encabezados propios: así el navegador no pide un permiso previo que Apps Script no contesta.
    try { r = await fetch(url, { method: 'POST', body: JSON.stringify(body), credentials: 'omit', signal: AbortSignal.timeout(60000) }) } catch { throw Object.assign(Error('El Drive no respondió.'), { net: true }) }
    let out
    try { out = JSON.parse(await r.text()) } catch { throw Error('El Drive contestó algo raro. Revisá que el acceso sea "Cualquier usuario".') }
    if (out.error) throw Object.assign(Error('Drive: ' + out.error), { denied: /no tiene permiso/.test(out.error) })
    if (!out.ok) throw Error('El Drive no confirmó el guardado.')
    return out
  }
  async function ping(url, key) {
    const r = await call(url, { key, ping: true })
    if (r.version !== VERSION) throw Error('El código que pegaste en Google es de una versión anterior. Copialo de nuevo.')
    return r
  }
  const to64 = a => { let s = ''; for (let i = 0; i < a.length; i += 16000) s += String.fromCharCode(...a.subarray(i, i + 16000)); return btoa(s) }
  const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
  const ask = op => ({ url, key }, q) => call(url, { ...q, key, op })
  // Cambia la clave de un solo uso por una propia de este aparato. Repetir el pedido no hace daño.
  const enroll = (url, once, mine, name) => call(url, { key: once, op: 'enroll', mine, name })
  const invite = ask('invite'), devices = ask('devices'), revoke = ask('revoke')
  // Un código anterior en Google no conoce estos pedidos y contesta que la boleta está incompleta.
  const newer = op => (to, q) => ask(op)(to, q).catch(e => { throw /boleta llegó incompleta/.test(e.message) ? Error('Para usar Gemini falta poner el código nuevo en Google: Ajustes, Conectado con el Drive, Más opciones.') : e })
  const gemini = newer('gemini'), secret = newer('secret')
  const pull = ask('pull'), push = ask('push'), sheet = ask('sheet')
  const put = async (to, q, blob) => (await ask('put')(to, { ...q, type: blob.type, body: to64(new Uint8Array(await blob.arrayBuffer())) })).file
  const get = async (to, q) => { const r = await ask('get')(to, q); return { type: r.type, bytes: from64(r.body) } }
  // El enlace para sumar otro aparato: dirección y clave. Los datos igual piden la clave de la app.
  const link = ({ url, key }) => '#conectar=' + btoa(JSON.stringify([url, key])).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  function unlink(text) {
    try {
      const [url, key] = JSON.parse(atob(/#conectar=([\w-]+)/.exec(text)[1].replaceAll('-', '+').replaceAll('_', '/')))
      if (URL_OK.test(url) && /^\w{48}$/.test(key)) return { url, key }
    } catch {}
    throw Error('Ese enlace no sirve. Copialo entero desde Ajustes en el otro aparato.')
  }
  async function save({ url, key }, r, blob) {
    return call(url, { key, id: r.id, nr: r.nr, issued: r.issued, pdf: to64(new Uint8Array(await blob.arrayBuffer())) })
  }
  return { gemini, secret, enroll, invite, devices, revoke, VERSION, newKey, script, ping, save, pull, push, sheet, put, get, link, unlink, valid: u => URL_OK.test(u) }
})()
if (typeof module !== 'undefined') module.exports = Drive
