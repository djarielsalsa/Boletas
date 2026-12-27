'use strict'
// Guarda cada boleta en el Drive de Ari. La app manda el PDF a un programa de Apps Script que vive en esa cuenta
// y solo sabe hacer una cosa: ponerlo en la carpeta del área, el año y el mes. No lee ni borra nada.
const Drive = (() => {
  const URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/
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
    function run(q) {
      if (!q || q.key !== KEY) throw Error('La clave no coincide. Copiá el código de nuevo desde la app.')
      if (q.ping) return { ok: true, folders: [root('FR').getName().trim(), root('DAL').getName().trim()] }
      const nr = /^(TEST-)?(FR|DAL)-\d{4}-\d{4,6}$/.exec(q.nr), day = /^(\d{4})-(0[1-9]|1[0-2])-\d\d$/.exec(q.issued)
      if (!nr || !day || typeof q.pdf !== 'string' || q.pdf.indexOf('JVBER') !== 0) throw Error('La boleta llegó incompleta.')
      const folder = target(nr[2], day[1], day[2], !!nr[1]), name = q.nr + '.pdf', mark = 'Buchhaltung ' + q.id, old = folder.getFilesByName(name)
      // Nunca reemplaza: si ya está la misma boleta, no hace nada; si es otra con ese número, avisa.
      if (old.hasNext()) return old.next().getDescription() === mark ? { ok: true } : { ok: true, exists: true }
      folder.createFile(Utilities.newBlob(Utilities.base64Decode(q.pdf), 'application/pdf', name)).setDescription(mark)
      return { ok: true }
    }
    return e => {
      const lock = LockService.getScriptLock()
      let out
      try { lock.waitLock(30000); out = run(JSON.parse(e.postData.contents)) } catch (err) { out = { error: String(err.message || err) } } finally { lock.releaseLock() }
      return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON)
    }
  }
  /* eslint-enable no-undef */
  const script = key => `// Buchhaltung: guarda las boletas en tu Drive. No compartas este código: lleva tu clave.\nconst KEY = '${key}'\nconst handle = (${server})()\nfunction doPost(e) { return handle(e) }\n`

  async function call(url, body) {
    if (!URL_OK.test(url)) throw Error('Esa dirección no sirve. Tiene que empezar con https://script.google.com/macros/s/ y terminar en /exec.')
    let r
    // Sin encabezados propios: así el navegador no pide un permiso previo que Apps Script no contesta.
    try { r = await fetch(url, { method: 'POST', body: JSON.stringify(body), credentials: 'omit', signal: AbortSignal.timeout(60000) }) } catch { throw Object.assign(Error('El Drive no respondió.'), { net: true }) }
    let out
    try { out = JSON.parse(await r.text()) } catch { throw Error('El Drive contestó algo raro. Revisá que el acceso sea "Cualquier usuario".') }
    if (out.error) throw Error('Drive: ' + out.error)
    if (!out.ok) throw Error('El Drive no confirmó el guardado.')
    return out
  }
  const ping = (url, key) => call(url, { key, ping: true })
  async function save({ url, key }, r, blob) {
    const a = new Uint8Array(await blob.arrayBuffer())
    let s = ''
    for (let i = 0; i < a.length; i += 16000) s += String.fromCharCode(...a.subarray(i, i + 16000))
    return call(url, { key, id: r.id, nr: r.nr, issued: r.issued, pdf: btoa(s) })
  }
  return { newKey, script, ping, save, valid: u => URL_OK.test(u) }
})()
if (typeof module !== 'undefined') module.exports = Drive
