'use strict'
// Archivo cifrado en el aparato (AES-GCM, clave derivada con PBKDF2). Los comprobantes van aparte.
const Store = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder(), sub = crypto.subtle
  const random = n => crypto.getRandomValues(new Uint8Array(n))
  const to64 = a => { let s = ''; for (let i = 0; i < a.length; i += 16000) s += String.fromCharCode(...a.subarray(i, i + 16000)); return btoa(s) }
  const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
  let db, key, salt, version = ''

  const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const get = (store, id) => ask(db.transaction(store).objectStore(store).get(id))

  async function open() {
    const r = indexedDB.open('Buchhaltung', 1)
    r.onupgradeneeded = () => ['vault', 'files', 'device'].forEach(s => r.result.createObjectStore(s))
    db = await ask(r)
    db.onversionchange = () => db.close()
    return !!(await get('vault', 'main'))
  }
  const derive = async (pass, s) => sub.deriveKey({ name: 'PBKDF2', salt: s, iterations: 600000, hash: 'SHA-256' },
    await sub.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  async function seal(k, bytes) {
    const iv = random(12)
    return { iv: to64(iv), body: new Uint8Array(await sub.encrypt({ name: 'AES-GCM', iv }, k, bytes)) }
  }
  const unseal = (k, box) => sub.decrypt({ name: 'AES-GCM', iv: from64(box.iv) }, k, box.body)
  const check = d => {
    if (!d || !Array.isArray(d.entries) || !Array.isArray(d.events) || !d.settings) throw Error('Datos incompatibles.')
    return d
  }

  // Todo o nada: datos y comprobante en la misma transacción. Si otra ventana guardó antes, se rechaza.
  function write(box, files, { force, clear } = {}) {
    return new Promise((ok, no) => {
      let clash = false
      const t = db.transaction(['vault', 'files'], 'readwrite', { durability: 'strict' }), v = t.objectStore('vault'), f = t.objectStore('files')
      const r = v.get('main')
      r.onsuccess = () => {
        if (!force && (r.result?.iv || '') !== version) { clash = true; return t.abort() }
        if (clear) f.clear()
        v.put(box, 'main')
        for (const [id, b] of files) f.put(b, id)
      }
      t.oncomplete = () => { version = box.iv; ok() }
      t.onabort = () => no(Error(clash ? 'Otra ventana cambió los datos. No se guardó nada: cerrá y volvé a abrir la app.' : 'No se guardó. Puede faltar espacio en el aparato.'))
    })
  }
  async function save(data, file) {
    const box = { ...(await seal(key, enc.encode(JSON.stringify(data)))), salt: to64(salt) }
    const files = file ? [[file.id, { ...(await seal(key, file.bytes)), type: file.type }]] : []
    await write(box, files)
  }
  async function create(pass, data) {
    salt = random(16); key = await derive(pass, salt); version = ''
    await save(data)
  }
  async function unlock(pass) {
    const box = await get('vault', 'main'), s = from64(box.salt), k = await derive(pass, s)
    let d
    try { d = check(JSON.parse(dec.decode(await unseal(k, box)))) } catch { throw Error('La clave no es correcta.') }
    salt = s; key = k; version = box.iv
    return d
  }
  async function file(id) {
    const b = await get('files', id)
    if (!b) throw Error('Falta el comprobante en este aparato.')
    return new Blob([await unseal(key, b)], { type: b.type })
  }
  async function backup() {
    const t = db.transaction(['vault', 'files']), f = t.objectStore('files')
    const [box, ids, all] = await Promise.all([ask(t.objectStore('vault').get('main')), ask(f.getAllKeys()), ask(f.getAll())])
    const files = Object.fromEntries(all.map((b, i) => [ids[i], { ...b, body: to64(b.body) }]))
    return new Blob([JSON.stringify({ app: 'Buchhaltung', format: 2, ...box, body: to64(box.body), files })], { type: 'application/json' })
  }
  // Descifra y comprueba la copia entera antes de tocar lo guardado.
  async function restore(text, pass) {
    let b
    try { b = JSON.parse(text) } catch { throw Error('El archivo no es una copia de Buchhaltung.') }
    if (b.app !== 'Buchhaltung' || b.format !== 2) throw Error('El archivo no es una copia compatible.')
    const s = from64(b.salt), k = await derive(pass, s), box = { iv: b.iv, salt: b.salt, body: from64(b.body) }
    let d
    try { d = check(JSON.parse(dec.decode(await unseal(k, box)))) } catch { throw Error('La clave de la copia no es correcta, o el archivo está dañado.') }
    const files = Object.entries(b.files).map(([id, f]) => [id, { ...f, body: from64(f.body) }])
    try { for (const [, f] of files) await unseal(k, f) } catch { throw Error('Un comprobante de la copia está dañado. No se cambió nada.') }
    await write(box, files, { force: true, clear: true })
    salt = s; key = k
    return d
  }
  // Lo que viaja al Drive: los datos cifrados con la misma clave, en un solo texto.
  const pack = async data => { const b = await seal(key, enc.encode(JSON.stringify(data))); return JSON.stringify({ iv: b.iv, salt: to64(salt), body: to64(b.body) }) }
  const parcel = text => { const b = JSON.parse(text); return { iv: b.iv, salt: b.salt, body: from64(b.body) } }
  async function unpack(text) {
    const box = parcel(text)
    if (box.salt !== to64(salt)) throw Error('Los datos del Drive son de otra app o de otra clave.')
    return check(JSON.parse(dec.decode(await unseal(key, box))))
  }
  // Primer ingreso de un aparato nuevo: abre lo del Drive con la clave y recién entonces reemplaza lo local.
  async function adopt(text, pass, finish) {
    const box = parcel(text), s = from64(box.salt), k = await derive(pass, s)
    let d
    try { d = check(JSON.parse(dec.decode(await unseal(k, box)))) } catch { throw Error('La clave no es correcta. Es la misma que usás en el otro aparato.') }
    d = finish(d)
    await write({ ...(await seal(k, enc.encode(JSON.stringify(d)))), salt: box.salt }, [], { force: true, clear: true })
    salt = s; key = k
    return d
  }
  const hasFile = async id => !!(await get('files', id))
  const putFile = async (id, bytes, type) => { const b = { ...(await seal(key, bytes)), type }; await ask(db.transaction('files', 'readwrite').objectStore('files').put(b, id)) }
  // Lo que está a medio anotar, cifrado y solo en este aparato. Se recupera al volver a entrar.
  const device = (mode, f) => ask(f(db.transaction('device', mode).objectStore('device')))
  async function keepWork(text, file) {
    const box = text ? await seal(key, enc.encode(text)) : null, body = file && { ...(await seal(key, file.bytes)), hash: file.hash }
    await device('readwrite', s => { if (file === null) s.delete('workfile'); if (body) s.put(body, 'workfile'); return box ? s.put(box, 'work') : s.delete('work') })
  }
  async function work() {
    try {
      const box = await device('readonly', s => s.get('work')), out = box && JSON.parse(dec.decode(await unseal(key, box))), f = out?.spend?.file && await device('readonly', s => s.get('workfile'))
      if (out?.spend?.file) out.spend.file = f && f.hash === out.spend.file.hash ? { ...out.spend.file, bytes: await unseal(key, f) } : null
      return out || null
    } catch { return null }
  }
  const role = () => get('device', 'role')
  const setRole = r => ask(db.transaction('device', 'readwrite').objectStore('device').put(r, 'role'))
  const hash = async bytes => Array.from(new Uint8Array(await sub.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('')

  return { keepWork, work, pack, unpack, adopt, hasFile, putFile, open, create, unlock, save, file, backup, restore, role, setRole, hash }
})()
