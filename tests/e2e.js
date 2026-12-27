// Recorre la app como en el teléfono, con datos ficticios. Uso: node tests/e2e.js [carpeta para capturas]
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), eq = require('node:assert/strict')
const { PDFDocument, degrees } = require('../vendor/pdf-lib.min.js')
const root = path.join(__dirname, '..'), shots = process.argv[2], PASS = 'clave-de-prueba'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
let down = false, bump = false
const server = http.createServer((q, s) => {
  if (down) return q.socket.destroy()
  const f = path.join(root, q.url === '/' ? 'index.html' : decodeURI(q.url.split('?')[0]))
  fs.readFile(f, (e, b) => { s.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain' }); s.end(e ? '' : bump && f.endsWith('sw.js') ? String(b).replace(/buchhaltung-[\d.]+/, 'buchhaltung-99') : b) })
})
const step = m => console.log('ok  ' + m)
;(async () => {
  await new Promise(r => server.listen(0, r))
  const url = `http://localhost:${server.address().port}/`, browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), errors = []
  const phone = async () => { const c = await browser.newContext({ ...devices['iPhone 14'], acceptDownloads: true }); c.setDefaultTimeout(8000); await c.addInitScript(() => { navigator.canShare = () => false; window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.ear1 = this } stop() { this.onend?.() } abort() { this.onend?.() } } }); return c }
  const page = async c => { const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('dialog', d => d.accept()); await p.goto(url); return p }
  const shot = async (p, n) => shots && p.screenshot({ path: path.join(shots, n + '.png'), fullPage: true })
  const save = async (p, act) => { const [d] = await Promise.all([p.waitForEvent('download'), act()]); const f = path.join(shots || fs.mkdtempSync(path.join(require('os').tmpdir(), 'b-')), d.suggestedFilename()); await d.saveAs(f); return f }
  const tab = (p, t) => p.click(`#tabs >> text="${t}"`)
  const text = (p, s) => p.waitForSelector(`text=${s}`)

  const c1 = await phone(), p = await page(c1)
  await p.fill('[name=pass]', PASS); await p.fill('[name=again]', PASS); await p.click('text=Empezar'); await text(p, 'No hay movimientos')
  step('crear archivo cifrado')

  await tab(p, 'Ajustes')
  for (const k of ['Friseur', 'DJ']) {
    await p.click(`text=Datos de ${k === 'DJ' ? 'Eventos' : k} para la boleta`)
    await p.fill(`[name=address-${k}]`, `${k}\nMax Mustermann\nMusterstraße 1\n12345 Musterstadt`); await p.fill(`[name=tax-${k}]`, '00/000/00000'); await p.fill(`[name=bank-${k}]`, 'Musterbank'); await p.fill(`[name=iban-${k}]`, 'DE00 0000 0000 0000 0000 00')
  }
  for (const k of ['Friseur', 'DJ']) await p.setInputFiles(`[name=logo-${k}]`, { name: 'logo.png', mimeType: 'image/png', buffer: await p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 300 } }) }); await p.fill('[name=start-Friseur]', '166')
  await p.click('summary:has-text("Productos")'); await p.fill('[name=products]', 'TP ; Testprodukt 200ML ; 10,00\nHX ; Haarspray extra ; 12,50\nSA ; Argan Shampoo ; 14')
  await p.click('text=Guardar ajustes'); await text(p, 'Ajustes guardados')
  step('ajustes')

  await tab(p, 'Anotar')
  await p.fill('[data-s=name]', 'Erika Müller-Łuć'); await p.fill('[data-s=codes]', 'w+hs+st'); await p.click('[data-act=codes]')
  await p.click('#product'); eq.equal(await p.locator('#product-list button').count(), 3); await p.type('#product', 'champo'); eq.match(await p.locator('#product-list button').first().textContent(), /Argan Shampoo/); await shot(p, '0-productos')
  await p.fill('#product', 'testp'); await p.click('#product-list button:has-text("Testprodukt")'); step('buscador de productos, también con errores al escribir')
  eq.match(await p.textContent('#sum'), /^37,00\s€$/); await shot(p, '1-boleta')
  await p.click('text=Revisar y anotar'); await text(p, 'Anotar en el libro'); await shot(p, '2-revisar')
  await p.evaluate(() => { const b = document.querySelector('[data-act=issue]'); b.click(); b.click() })
  await text(p, 'TEST-FR-' + new Date().getFullYear() + '-0001 anotada')
  eq.equal(await p.locator('[data-act=pdf]').count(), 0); eq.equal(await p.locator('.list button').count(), 1); await text(p, '37,00 €')
  step('27 € + 10 € con doble toque: un solo registro de 37 €, y no muestra nada para el cliente')
  await p.click('.list button'); const f1 = await save(p, () => p.click('[data-act=pdf]')); eq.equal(fs.readFileSync(f1).subarray(0, 4).toString(), '%PDF')
  step('PDF')

  await tab(p, 'Anotar'); await p.fill('[data-s=name]', 'Kunde Zwei'); await p.fill('[data-s=codes]', 'fb+kur+2ks+(sch,fön)+3 tube fb 7.0'); await p.click('[data-act=codes]')
  await p.click('text=Revisar y anotar'); await text(p, 'Falta el precio'); step('avisa si falta un precio')
  const prices = p.locator('[data-f=ut]'); for (const [i, v] of [[0, '80'], [1, '12,50'], [3, '55'], [4, '30']]) await prices.nth(i).fill(v)
  await p.click('[data-act=method][data-v=Überweisung]'); await shot(p, '3-codigos'); await p.click('text=Revisar y anotar'); await p.click('[data-act=issue]'); await text(p, 'Marcar como cobrada')
  await shot(p, '4-detalle'); const f2 = await save(p, () => p.click('text=Hoja doble')); eq.ok(f2.includes('_'))
  step('hoja doble')
  await p.fill('[name=c]', '100'); await p.click('text=Marcar como cobrada'); await text(p, 'Cobro guardado'); eq.equal(await p.inputValue('[name=c]'), '167,50')
  await p.fill('[name=c]', '200'); await p.click('text=Marcar como cobrada'); await text(p, 'no puede superar')
  await p.fill('[name=c]', '167,50'); await p.click('text=Marcar como cobrada'); await p.waitForSelector('text=Marcar como cobrada', { state: 'detached' })
  step('cobro parcial, tope y cobro final')

  await p.click('summary:has-text("Anular")'); await p.fill('[name=reason]', 'Falscher Betrag'); await p.click('button:has-text("Anular")'); await text(p, 'Anula la boleta')
  await save(p, () => p.click('[data-act=pdf]')); step('Storno con número propio')

  await p.click('#tabs >> text="Anotar"'); await p.click('[data-act=sale-area][data-v=DJ]'); await p.fill('[data-s=name]', 'Club Muster'); await p.click('text=Agregar otro renglón')
  await p.fill('[data-f=qt]', '2,5'); await p.fill('[data-f=t]', 'DJ Latino pro Stunde'); await p.fill('[data-f=ut]', '90'); await p.click('text=Revisar y anotar'); await text(p, 'necesitan la dirección')
  await p.fill('[data-s=addr]', 'Musterweg 2\n12345 Musterstadt'); await p.click('text=Revisar y anotar'); await text(p, '225,00 €'); await p.click('[data-act=issue]'); await text(p, 'DAL-'); await p.click('.list button:has-text("Club Muster")'); eq.ok(fs.readFileSync(await save(p, () => p.click('[data-act=pdf]')), 'latin1').includes('/Subtype /Image'))
  step('DJ con horas y dirección obligatoria')

  await tab(p, 'Anotar'); await p.click('[data-act=sale-area][data-v=Friseur]'); eq.equal(await p.locator('[data-act=service]:text-is("sch")').count(), 1); await p.fill('[data-s=codes]', 'w+sch+fön'); await p.click('[data-act=codes]'); const price = p.locator('[data-f=ut]').first()
  for (const [k, v] of [['1', '40'], ['2', '45'], ['3', '50'], ['4', '60'], ['55', '55'], ['7', '7']]) { await price.fill(k); eq.match(await p.textContent('#sum'), new RegExp('^' + v + ',00')); await price.blur(); eq.equal(await price.inputValue(), v) }
  await p.click('[data-act=tier] >> nth=1'); eq.match(await p.textContent('#sum'), /^45,00/); await p.fill('[data-s=codes]', 'waschen +sch lange +Fön'); await p.click('[data-act=codes]'); eq.match(await p.textContent('#sum'), /^95,00/); await shot(p, '0-damenschnitt')
  await p.fill('#product', 'Bürste'); await p.keyboard.press('Enter'); eq.equal(await p.locator('.item').count(), 3); eq.equal(await p.locator('[data-f=k]').last().isChecked(), true)
  for (let i = 0; i < 3; i++) await p.click('[data-act=remove] >> nth=0'); step('combo de mujer: 1, 2, 3 y 4 ponen 40, 45, 50 y 60; otro número es el precio')

  await shot(p, '0-botones'); await p.click('[data-act=service]:text-is("Combo hombre")'); eq.match(await p.textContent('#sum'), /^27,00/); await p.click('[data-act=remove]')
  await p.fill('[data-s=codes]', 'Combo 2, frau'); await p.click('[data-act=codes]'); eq.match(await p.inputValue('[data-f=t]'), /Föhnen – mittellang$/); eq.match(await p.textContent('#sum'), /^45,00/); await p.click('[data-act=remove]')
  await p.fill('[data-s=name]', 'Kundin'); await p.fill('[data-s=codes]', 'combo 4 da frau'); await p.click('text=Revisar y anotar'); await text(p, 'extra lang'); await text(p, '60,00 €'); await shot(p, '0-combo'); await p.click('text=Corregir'); await p.click('[data-act=remove]'); await p.fill('[data-s=name]', '')
  step('combos de dama, también sin tocar Agregar')

  // Voz: en la app instalada se dicta con el teclado; en el navegador escucha la app (acá, un micrófono de mentira).
  await p.evaluate(() => { deaf = true }); await p.click('#mic'); eq.equal(await p.evaluate(() => document.activeElement.id), 'heard'); await p.fill('#heard', 'Cliente Ana Muster, combo 2 mujer, color 60 y un Testprodukt, transferencia'); await text(p, 'Pago: Überweisung'); await shot(p, '0-voz')
  await p.evaluate(() => document.activeElement.blur()); await p.waitForSelector('.item >> nth=2'); eq.equal(await p.locator('.item').count(), 3); eq.equal(await p.inputValue('[data-s=name]'), 'Ana Muster'); eq.match(await p.textContent('#sum'), /^115,00/); await shot(p, '0-voz-puesta'); while (await p.locator('[data-act=remove]').count()) await p.click('[data-act=remove] >> nth=0')
  await p.evaluate(() => { deaf = false }); await p.click('#mic'); await text(p, 'Escuchando'); await p.evaluate(() => { ear1.onresult({ results: [[{ transcript: 'combo de hombre' }], [{ transcript: 'y combo tres mujer' }]] }) }); eq.match(await p.textContent('#understood'), /27,00.*50,00/); await p.click('#mic'); await p.waitForSelector('.item >> nth=1'); eq.match(await p.textContent('#sum'), /^77,00/)
  while (await p.locator('[data-act=remove]').count()) await p.click('[data-act=remove] >> nth=0')
  await p.click('#mic'); await p.evaluate(() => { ear1.onerror({ error: 'service-not-allowed' }); ear1.onend() }); await text(p, 'no me deja escuchar'); await p.fill('[data-s=name]', ''); step('voz: teclado, micrófono del navegador y permiso negado')

  await p.evaluate(() => { deaf = true }); await p.click('#mic'); await p.fill('#heard', 'Cliente, Elena Muster, servicio combo 2, kur, producto, testprodukt y efectivo'); await text(p, 'elegí 10, 15 o 20 €'); await p.evaluate(() => document.activeElement.blur()); await text(p, 'Elegí el precio de Haarkur'); await shot(p, '0-kur')
  eq.deepEqual((await p.locator('.tiers button').allTextContents()).map(t => t.trim()), ['10 €', '15 €', '20 €']); await p.click('.tiers button >> nth=1'); eq.match(await p.textContent('#sum'), /^70,00/); while (await p.locator('[data-act=remove]').count()) await p.click('[data-act=remove] >> nth=0'); await p.fill('[data-s=name]', ''); step('Kur dictada: se elige 10, 15 o 20')
  await tab(p, 'Ajustes'); await p.click('summary:has-text("Traer boletas y productos")'); await p.fill('[data-form=import] [name=text]', 'PRODUKT\tNEU\tNEUES.WASH\t39,00\nPRODUKT\tTP\tTestprodukt 200ML\t10,00'); await p.click('button:has-text("Traer de la planilla")'); await text(p, '2 productos cargados'); await p.click('summary:has-text("Productos")'); eq.match(await p.inputValue('[name=products]'), /Haarspray extra[^]*NEU ; NEUES\.WASH ; 39,00/); step('productos de la planilla con su precio')

  const receipt = Buffer.from('%PDF-1.4 ficticio')
  const expense = async n => {
    await tab(p, 'Gasto'); await p.click('[data-act=spend-area][data-v=Friseur]'); await p.setInputFiles('[type=file]', { name: n, mimeType: 'application/pdf', buffer: receipt }); await text(p, 'Listo:')
    await p.fill('[data-g=name]', 'Lieferant'); await p.fill('[data-g=c]', '4,00'); await p.fill('[data-g=text]', 'Handschuhe')
  }
  await expense('beleg.pdf'); await shot(p, '5-gasto'); await p.click('text=Guardar gasto'); await text(p, 'Gasto guardado')
  await p.click('.list button:has-text("Lieferant")'); eq.deepEqual(fs.readFileSync(await save(p, () => p.click('text=Ver comprobante'))), receipt); step('gasto con comprobante idéntico al original')

  await tab(p, 'Inicio'); await shot(p, '6-inicio'); await tab(p, 'Libros'); await p.click('[data-act=book-tab][data-v=Libro]'); await p.click('[data-act=area][data-v=Friseur]'); await text(p, '3 líneas'); await shot(p, '6-libro'); await save(p, () => p.click('[data-act=month-bills]')); step('libro: una línea por trabajo y boletas del mes desde ahí')
  await p.click('[data-act=book-tab][data-v=Caja]'); await text(p, 'quedan 33,00 €')
  await p.selectOption('[data-form=move] [name=type]', 'Zur Bank'); await p.fill('[data-form=move] [name=c]', '10'); await p.click('text=Guardar movimiento'); await text(p, 'quedan 23,00 €')
  await p.selectOption('[data-form=move] [name=type]', 'Einlage'); await p.fill('[data-form=move] [name=c]', '10'); await p.click('text=Guardar movimiento'); await text(p, 'Movimiento guardado')
  await p.fill('[data-form=count] [name=c]', '30'); await p.click('text=Comparar y guardar'); await text(p, 'Faltan 3,00'); await shot(p, '7-caja'); step('caja: mover efectivo y contar')
  await p.click('[data-act=book-tab][data-v=Diario]'); eq.match(await p.textContent('.total .num'), /^33,00/); await shot(p, '7-diario'); await save(p, () => p.click('[data-act=book][data-v=Journal]')); step('diario: servicios 27, productos 10, gastos 4, ganancia 33')
  await p.click('[data-act=book-tab][data-v=Cierre]'); await text(p, 'termina con 33,00 €'); await p.click('summary:has-text("Imprimir por separado")'); await save(p, () => p.click('[data-act=print-all]')); await text(p, 'boletas impresas').catch(() => {}); await p.waitForSelector('[data-act=print-all]', { state: 'detached' }); await p.click('summary:has-text("Imprimir por separado")'); await text(p, 'Lieferant'); step('imprimir pendientes y marcarlas'); await shot(p, '7-cierre')
  const csv = fs.readFileSync(await save(p, () => p.click('[data-act=csv][data-v=Kasse]')), 'utf8'); eq.match(csv, /"Endbestand";"";"";"";"33,00"/); await save(p, () => p.click('[data-act=book][data-v=Kasse]')); await save(p, () => p.click('[data-act=book][data-v=Bank]')); step('cierre Kasse y Bank')

  await tab(p, 'Gasto'); await p.click('text=Proveedores'); await p.click('text=Agregar proveedor'); await p.fill('[name=name]', 'Haarshop'); await p.fill('[name=email]', 'Rechnung@Muster.de'); await p.selectOption('[name=a]', 'Friseur'); await p.fill('[name=text]', 'Farbe'); await p.click('text=Guardar proveedor'); await text(p, 'rechnung@muster.de'); await shot(p, '8-proveedores')
  await tab(p, 'Gasto'); await p.click('[data-act=spend-area][data-v=DJ]'); await p.fill('[data-g=name]', 'haarshop'); eq.equal(await p.inputValue('[data-g=text]'), 'Farbe'); eq.equal(await p.getAttribute('[data-act=spend-method][data-v=Überweisung]', 'aria-pressed'), 'true')
  await p.fill('[data-g=c]', '50'); await p.check('[data-g=unpaid]'); await p.click('text=Guardar gasto'); await text(p, 'Falta pagar'); await p.click('.list button:has-text("Haarshop")'); await p.click('text=Marcar como pagado'); await text(p, 'Pago guardado'); step('proveedor completa el gasto; pendiente y pagado')
  const q = await page(c1); await q.fill('[name=pass]', 'equivocada-1'); await q.click('text=Entrar'); await text(q, 'La clave no es correcta')
  await q.fill('[name=pass]', PASS); await q.click('text=Entrar'); await text(q, 'Cobrado')
  const issue = async (x, n) => { await tab(x, 'Anotar'); await x.fill('[data-s=name]', n); await x.fill('[data-s=codes]', 'hs'); await x.click('[data-act=codes]'); await x.click('text=Revisar y anotar'); await x.click('[data-act=issue]') }
  await issue(q, 'Ventana B'); await text(q, 'anotada en el libro'); await issue(p, 'Ventana A'); await text(p, 'Otra ventana cambió')
  step('dos ventanas no repiten número'); await q.close()

  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller)
  await c1.setOffline(true); server.closeAllConnections(); await p.reload(); await p.fill('[name=pass]', PASS); await p.click('text=Entrar'); await text(p, 'Este mes'); const before = await p.locator('.list button').count()
  await tab(p, 'Anotar'); await p.fill('[data-s=name]', 'Ohne Netz'); await p.fill('[data-s=codes]', 'hs'); await p.click('[data-act=codes]'); await p.click('text=Revisar y anotar'); await text(p, 'Sin internet no se asigna número'); await shot(p, '10-sin-internet')
  await p.click('[data-act=issue]'); await text(p, 'quedó como borrador'); await text(p, 'Borradores sin número'); await shot(p, '11-borrador'); eq.equal(await p.locator('.list button').count(), before + 1)
  await p.click('.list button:has-text("Erika")'); await p.click('[data-act=pdf]')
  await p.click('summary:has-text("Anular")'); await p.fill('[name=reason]', 'Test'); await p.click('button:has-text("Anular")'); await text(p, 'hace falta internet')
  step('sin internet: reinicia, guarda borrador sin número, muestra PDF ya emitidos y no anula')
  await p.reload(); await p.fill('[name=pass]', PASS); await p.click('text=Entrar'); await text(p, 'Borradores sin número'); step('el borrador sigue al cerrar y abrir')
  await c1.setOffline(false); down = true; await p.click('[data-act=draft-open]'); await p.click('text=Revisar y anotar'); await p.click('[data-act=issue]'); await text(p, 'quedó como borrador'); down = false; eq.match(errors.splice(0).join(), /^Failed to load resource: net::ERR_EMPTY_RESPONSE$/); step('con wifi pero sin respuesta del servidor: sigue como borrador')
  await p.click('[data-act=draft-open]'); eq.equal(await p.inputValue('[data-s=name]'), 'Ohne Netz'); await p.click('text=Revisar y anotar'); await p.evaluate(() => { const b = document.querySelector('[data-act=issue]'); b.click(); b.click() }); await text(p, 'anotada en el libro'); await tab(p, 'Inicio')
  eq.equal(await p.locator('text=Borradores sin número').count(), 0); eq.equal(await p.locator('.list button:has-text("Ohne Netz")').count(), 1); step('vuelve internet: el borrador se emite una sola vez')
  await tab(p, 'Anotar'); await p.fill('[data-s=name]', 'A medias'); await p.click('text=Guardar como borrador'); await text(p, 'Borrador guardado'); await p.click('[data-act=draft-open]'); await p.click('text=Borrar este borrador'); await text(p, 'Borrador borrado'); eq.equal(await p.locator('[data-act=draft-open]').count(), 0); step('borrador incompleto: guardar y borrar')
  eq.equal(await p.isVisible('#update'), false); bump = true; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('#update:not([hidden])'); if (shots) await p.screenshot({ path: path.join(shots, '11-actualizar.png') })
  await p.click('#update button'); await p.fill('[name=pass]', PASS); await p.click('text=Entrar'); await text(p, 'Este mes'); eq.equal(await p.isVisible('#update'), false); eq.deepEqual(await p.evaluate(() => caches.keys()), ['buchhaltung-99']); step('la versión nueva avisa y se instala con un toque, sin perder datos')

  await tab(p, 'Gasto'); await p.click('[data-act=spend-area][data-v=Privado]'); await p.fill('[data-g=name]', 'Privatladen'); await p.fill('[data-g=c]', '12,34'); await p.fill('[data-g=text]', 'Privat'); await p.click('[data-act=spend-method][data-v=Überweisung]'); await p.click('text=Guardar gasto'); await text(p, 'Gasto guardado'); await shot(p, '12-privado')
  await tab(p, 'Libros'); await text(p, 'Gastos privados'); eq.equal(await p.locator('[data-act=book-tab]').count(), 3); eq.match(await p.textContent('.total .num'), /^12,34/); await p.click('[data-act=book-tab][data-v=Cierre]'); await text(p, 'Gastos sin comprobante'); await shot(p, '13-cierre-privado')
  // Comprobantes de verdad: una foto y un PDF de dos hojas, la segunda girada.
  const pic = await p.screenshot({ type: 'jpeg' }), made = await PDFDocument.create(), font = await made.embedFont('Helvetica')
  for (const angle of [0, 90]) { const g = made.addPage([400, 600]); g.drawText('Hoja ' + angle, { x: 40, y: 540, size: 30, font }); g.setRotation(degrees(angle)) }
  const add = async (name, file) => { await tab(p, 'Gasto'); await p.click('[data-act=spend-area][data-v=DJ]'); await p.setInputFiles('[type=file]', file); await text(p, 'Listo:'); await p.fill('[data-g=name]', name); await p.fill('[data-g=c]', '5'); await p.click('text=Guardar gasto'); await text(p, 'Gasto guardado') }
  await add('Fotoladen', { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: pic }); await add('Pdfladen', { name: 'dos.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await made.save()) })
  await tab(p, 'Libros'); await text(p, '2 gastos no tienen comprobante'); await p.click('text=Preparar paquete'); await text(p, 'Listo: 16 páginas'); await text(p, 'No pude incluir Lieferant'); await shot(p, '14-paquete')
  const month = await save(p, () => p.click('[data-act=package-send]')); eq.ok(path.basename(month).includes('Steuerberater')); eq.equal((await PDFDocument.load(fs.readFileSync(month))).getPageCount(), 16)
  step('paquete del mes: portada, libros, boletas y comprobantes; avisa lo que falta o está dañado')
  await p.click('[data-act=area][data-v=Friseur]'); await p.click('[data-act=book-tab][data-v=Diario]'); eq.equal(await p.locator('.list button:has-text("Privatladen")').count(), 0); step('Privado aparte de los negocios y dentro del PDF del mes')

  await tab(p, 'Ajustes'); const copy = await save(p, () => p.click('text=Guardar copia')); eq.ok(!fs.readFileSync(copy, 'utf8').includes('Kunde Zwei'))
  const c2 = await phone(), w = await page(c2); await w.click('text=Ya tengo una copia'); await w.setInputFiles('[name=file]', copy); await w.fill('[name=pass]', 'mala-clave-xx'); await w.click('button:has-text("Abrir la copia")'); await text(w, 'no es correcta')
  await w.fill('[name=pass]', PASS); await w.click('button:has-text("Abrir la copia")'); await text(w, 'Solo consulta'); await text(w, 'Ohne Netz')
  await w.click('.list button:has-text("Lieferant")'); eq.deepEqual(fs.readFileSync(await save(w, () => w.click('text=Ver comprobante'))), receipt)
  await tab(w, 'Anotar'); await w.fill('[data-s=name]', 'x'); await w.click('text=Revisar y anotar'); await text(w, 'solo de consulta'); step('copia restaurada en otro aparato, que queda como consulta')

  await tab(w, 'Inicio'); await tab(p, 'Ajustes'); await p.click('summary:has-text("Traer boletas")'); await p.fill('[name=text]', 'FR-2026-0900\tMuster\tfb+kur\t60.00 €\tShampoo\t30,00 €\t90.00 €\t05.12.2026\t05.12.2026\t\t\tTRUE\tFALSE'); await p.click('button:has-text("Traer de la planilla")'); await text(p, '1 boletas cargadas'); step('traer de la planilla')
  await tab(p, 'Ajustes'); await p.check('[data-form=live] input'); await p.click('button:has-text("Pasar a boletas definitivas")'); await text(p, 'número definitivo'); await issue(p, 'Echt'); await text(p, 'FR-' + new Date().getFullYear() + '-0166 anotada')
  await tab(p, 'Inicio'); eq.equal(await p.locator('.list button').count(), 1); await shot(p, '8-definitivo'); step('definitivas: empiezan en 0166 y no cuentan las pruebas')

  // Asistente: un Gemini de mentira contesta lo que diga el guion.
  const said = [], script = [], part = (...parts) => ({ candidates: [{ content: { role: 'model', parts } }] }), use = (name, args) => part({ functionCall: { id: 'f' + said.length, name, args }, thoughtSignature: 'x' })
  // Extracto del banco: N26 va solo a Friseur aunque esté abierta otra área.
  await tab(p, 'Libros'); await p.click('[data-act=area][data-v=DJ]'); await p.click('[data-act=book-tab][data-v=Banco]'); await text(p, 'La app lee N26')
  const day1 = await p.evaluate(() => new Date().toLocaleDateString('sv')), n26 = `"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)"\n${day1},${day1},"Zoe Neu","","","",Main,33.00\n${day1},${day1},"Temu <b>","","","",Main,-15.00\n${day1},${day1},"Eigenes Konto","","","",Main,-100.00\n`
  const put = () => p.setInputFiles('[data-form=bank] [type=file]', { name: 'n26.csv', mimeType: 'text/csv', buffer: Buffer.from(n26) })
  await put(); await p.click('text=Cargar y comparar'); await text(p, 'movimientos cargados en Friseur'); await text(p, 'Entró y no tiene boleta (1)'); await text(p, 'Salió y no está anotado (2)'); eq.equal(await p.locator('.bank b b').count(), 0)
  await p.click('.bank:has-text("Eigenes") >> text=Está bien así'); await text(p, 'Salió y no está anotado (1)'); await shot(p, '20-banco')
  await p.click('.bank:has-text("Temu") >> text=Agregar gasto'); eq.equal(await p.inputValue('[data-g=c]'), '15,00'); await p.fill('[data-g=text]', 'Material'); await p.click('text=Guardar gasto'); await text(p, 'Gasto guardado')
  await tab(p, 'Libros'); await p.click('[data-act=book-tab][data-v=Banco]'); await text(p, '1 movimiento coincide de 3'); eq.equal(await p.locator('text=Salió y no está anotado').count(), 0)
  await put(); await p.click('text=Cargar y comparar'); await text(p, 'ya estaba cargado'); step('extracto del banco: carga, compara, agrega el gasto que faltaba y no repite')

  await c1.grantPermissions(['microphone']); await c1.route('https://generativelanguage.googleapis.com/**', x => { const q = x.request(), bad = q.headers()['x-goog-api-key'] === 'mala'; if (q.method() === 'POST') said.push(JSON.parse(q.postData())); x.fulfill({ status: bad ? 400 : 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(bad ? { error: { details: [{ reason: 'API_KEY_INVALID' }] } } : q.method() === 'GET' ? {} : script.shift()) }) })
  await tab(p, 'Ajustes'); await p.click('summary:has-text("Asistente Gemini")'); await p.fill('[name=key]', 'mala'); await p.click('text="Conectar Gemini"'); await text(p, 'no acepta esa clave'); eq.match(errors.splice(0).join(), /400/); await p.fill('[name=key]', 'buena'); await p.click('text="Conectar Gemini"'); await text(p, 'Gemini conectado.')
  await tab(p, 'Anotar'); await p.click('text=Hablar con Gemini')
  script.push(use('poner_boleta', { area: 'Friseur', cliente: 'echt', renglones: [{ descripcion: 'Waschen, Schneiden & Föhnen', precio: 2 }, { descripcion: 'Färben' }] }), part({ text: '¿Cuánto fue el color?' }))
  await p.click('#tape'); await text(p, 'Te escucho'); await p.waitForTimeout(900); await p.click('#tape'); await text(p, '¿Cuánto fue el color?'); await text(p, 'falta precio')
  const clip = said[0].contents[0].parts[0].inlineData; eq.equal(clip.mimeType, 'audio/wav'); eq.ok(clip.data.length > 10000); eq.match(said[0].systemInstruction.parts[0].text, /Schneiden & Föhnen; 1 = 40,00, 2 = 45,00/); eq.ok(!JSON.stringify(said).includes('DE00')); eq.ok(!JSON.stringify(said).includes('00/000/00000'))
  eq.deepEqual(said[1].contents[2].parts[0].functionResponse.response.falta, ['precio de Färben', 'confirmar la forma de pago']); await p.click('[data-act=chat-issue]'); await text(p, 'Falta el precio de')
  script.push(use('poner_boleta', { area: 'Friseur', cliente: 'echt', pago: 'Bar', renglones: [{ descripcion: 'Waschen, Schneiden & Föhnen', precio: 45 }, { descripcion: 'Färben', precio: 60 }] }), part({ text: 'Son 105 euros. Tocá Anotar en el libro. <b>x</b>' }))
  await p.fill('[data-form=chat] [name=text]', 'sesenta, efectivo'); await p.click('text="Mandar"'); await text(p, 'Son 105 euros'); eq.equal(await p.locator('.chat b').count(), 0); await text(p, '105,00 €'); await shot(p, '19-gemini')
  script.push(use('consultar', { desde: '2026-01-01', hasta: '2099-12-31', tipo: 'boletas' }), part({ text: 'Cobraste veinte euros.' })); await p.fill('[data-form=chat] [name=text]', '¿cuánto cobré?'); await p.click('text="Mandar"'); await text(p, 'Cobraste veinte'); const seenNow = said.at(-1).contents.at(-1).parts[0].functionResponse.response; eq.match(seenNow.cobrado_en_esas_fechas, /^20,00/); eq.equal(seenNow.boletas, 1)
  script.push(use('poner_gasto', { area: 'Privado', proveedor: 'Rewe', importe: 12.5 }), part({ text: 'Falta la foto.' })); await p.fill('[data-form=chat] [name=text]', 'gasté 12,50 en Rewe'); await p.click('text="Mandar"'); await text(p, 'Falta la foto.'); await p.click('text=Revisar y agregar la foto'); eq.equal(await p.inputValue('[data-g=c]'), '12,50'); await p.fill('[data-g=name]', ''); await p.fill('[data-g=c]', '')
  await tab(p, 'Anotar'); eq.equal(await p.inputValue('[data-s=name]'), 'Echt'); while (await p.locator('[data-act=remove]').count()) await p.click('[data-act=remove] >> nth=0'); await p.fill('[data-s=name]', ''); eq.equal(await p.evaluate(() => rows().length), 2)
  step('Gemini: escucha, arma la boleta, pregunta lo que falta, contesta con las cuentas de la app y no anota solo')

  // El Drive como base: el código real de Apps Script corre contra un Drive de mentira.
  let g = null, fault = false, lose = false
  const URL2 = 'https://script.google.com/macros/s/AKtest/exec', drive = c => c.route('https://script.google.com/**', x => { if (fault) return x.abort(); const out = g.raw(x.request().postData()); if (lose && x.request().postData().includes('"op":"push"')) { lose = false; return x.abort() } x.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: out }) })
  const cloud = async (x, t = /Guardado en el Drive/) => { await tab(x, 'Inicio'); await x.waitForFunction(r => new RegExp(r).test(document.querySelector('[data-cloud]')?.textContent), t.source) }
  const now = async x => { await tab(x, 'Ajustes'); await x.click('text=Actualizar ahora'); await x.waitForFunction(() => /Guardado en el Drive|Sin conexión/.test(document.getElementById('toast').textContent)) }
  await drive(c1); await c1.grantPermissions(['clipboard-read', 'clipboard-write']); await tab(p, 'Ajustes'); await p.click('summary:has-text("Conectar con el Drive")'); await shot(p, '15-drive'); await p.click('text=Copiar el código'); await text(p, 'Código copiado')
  g = require('./fake-drive.js')(await p.evaluate(() => navigator.clipboard.readText()))
  await p.fill('[data-form=drive] [name=url]', 'https://example.com/exec'); await p.click('text="Conectar"'); await text(p, 'Esa dirección no sirve')
  await p.fill('[data-form=drive] [name=url]', URL2); await p.click('text="Conectar"'); await text(p, 'Conectado con 03.Friseur Rechnung'); await cloud(p); await now(p); await shot(p, '16-drive-conectado')
  const year = new Date().getFullYear(), fr = () => g.paths(g.all[0]).map(x => path.basename(x)); eq.ok(!g.app().files.find(f => f.name === 'datos-cifrados.json').bytes.toString().includes('Muster')); eq.equal(g.tab('Buchhaltung ' + year, 'Friseur').length, 2)
  step('Drive: conecta, sube los datos cifrados y escribe la planilla del año')

  await p.click('text=Copiar el enlace'); await text(p, 'Enlace copiado'); const invite = await p.evaluate(() => navigator.clipboard.readText()), hash = invite.slice(invite.indexOf('#'))
  const pc = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }); pc.setDefaultTimeout(8000); await drive(pc)
  const m = await pc.newPage(); m.on('pageerror', e => errors.push(e.message)); m.on('dialog', d => d.accept()); await m.goto(url + hash); await text(m, 'mismos datos'); eq.equal(new URL(m.url()).hash, ''); await shot(m, '17-otro-aparato')
  await m.fill('[name=pass]', 'mala-clave-xx'); await m.click('text="Conectar"'); await text(m, 'La clave no es correcta'); await m.fill('[name=pass]', PASS); await m.click('text="Conectar"'); await text(m, 'quedó conectado'); await cloud(m); eq.equal(await m.locator('.list button:has-text("Echt")').count(), 1)
  eq.equal(await m.locator('text=Solo consulta').count(), 0); await shot(m, '18-computadora'); step('otro aparato: entra con el enlace y la misma clave y ve lo mismo')

  // Al conectar el Drive, la clave de Gemini pasa a Google; el otro aparato habla con Gemini sin tenerla nunca.
  for (const x of [p, m]) eq.deepEqual(await x.evaluate(() => [data.settings.gemini.far, 'key' in data.settings.gemini]), [true, false])
  eq.equal(g.mem.GEMINI, 'buena'); const direct = said.length; g.net.answer = (u, o) => o.headers['x-goog-api-key'] === 'buena' ? { body: part({ text: 'Hola desde Google.' }) } : { status: 400, body: { error: { details: [{ reason: 'API_KEY_INVALID' }] } } }
  await tab(m, 'Anotar'); await m.click('text=Hablar con Gemini'); await m.fill('[data-form=chat] [name=text]', 'hola'); await m.click('text="Mandar"'); await text(m, 'Hola desde Google.'); eq.equal(said.length, direct)
  await tab(m, 'Ajustes'); await m.click('summary:has-text("Asistente Gemini")'); await text(m, 'La clave está en tu Google'); await shot(m, '21-gemini-google'); await m.fill('[name=key]', 'mala'); await m.click('[data-form=gemini] button'); await text(m, 'no acepta esa clave'); eq.equal(g.mem.GEMINI, 'buena'); step('Gemini por Google: la clave sale de los aparatos y el asistente sigue andando')

  await issue(m, 'Desde la Mac'); await text(m, `FR-${year}-0167 anotada`); await issue(p, 'Desde el iPhone'); await text(p, `FR-${year}-0168 anotada`); await now(m)
  await Promise.all([issue(m, 'Juntos A'), issue(p, 'Juntos B')]); await Promise.all([text(m, 'anotada en el libro'), text(p, 'anotada en el libro')]); await now(p); await now(m); await now(p)
  const nrs = async x => { await tab(x, 'Libros'); await x.click('[data-act=book-tab][data-v=Libro]'); return (await x.locator('.list button small:first-of-type').allTextContents()).map(t => t.match(/FR-\d+-\d+/)[0]).sort() }
  const a1 = await nrs(p), a2 = await nrs(m); eq.deepEqual(a1, a2); eq.equal(new Set(a1).size, a1.length); eq.equal(a1.at(-1), `FR-${year}-0170`); step('dos aparatos anotan a la vez y no se repite ningún número')

  lose = true; await issue(p, 'Respuesta perdida'); await text(p, 'quedó como borrador'); await now(p); await tab(p, 'Inicio'); eq.equal(await p.locator('text=Borradores sin número').count(), 0); eq.equal(await p.locator('.list button:has-text("Respuesta perdida")').count(), 1); step('si se pierde la respuesta del Drive, no se duplica ni se pierde')
  errors.splice(0)
  fault = true; const spendIt = async (x, n) => { await tab(x, 'Gasto'); await x.click('[data-act=spend-area][data-v=Friseur]'); await x.setInputFiles('[type=file]', { name: n + '.pdf', mimeType: 'application/pdf', buffer: receipt }); await text(x, 'Listo:'); await x.fill('[data-g=name]', n); await x.fill('[data-g=c]', '4,00'); await x.click('text=Guardar gasto'); await text(x, 'Gasto guardado') }
  await spendIt(p, 'Sin Drive P'); await spendIt(m, 'Sin Drive M'); await cloud(p, /Sin conexión/); fault = false; await now(p); await now(m); await now(p); errors.splice(0)
  await tab(p, 'Inicio'); eq.equal(await p.locator('.list button:has-text("Sin Drive")').count(), 2); await p.click('.list button:has-text("Sin Drive M")'); eq.deepEqual(fs.readFileSync(await save(p, () => p.click('text=Ver comprobante'))), receipt)
  eq.equal(g.paths(g.app()).filter(x => x.startsWith('Gastos/Friseur/')).length, 2); eq.equal(g.tab('Buchhaltung ' + year, 'Ausgaben').length, 4); step('sin señal en los dos: después se junta todo, y el comprobante de uno se abre en el otro')

  await tab(p, 'Libros'); await p.click('[data-act=book-tab][data-v=Libro]'); await save(p, () => p.click('[data-act=month-bills]')); await now(p); eq.equal(fr().length, a1.length + 1); eq.ok(fr().includes(`FR-${year}-0170.pdf`))
  await m.reload(); await m.fill('[name=pass]', PASS); await m.click('text=Entrar'); await cloud(m); await tab(m, 'Libros'); await m.click('[data-act=book-tab][data-v=Libro]'); await save(m, () => m.click('[data-act=month-bills]')); await now(m); eq.equal(fr().length, a1.length + 1); step('cada boleta llega al Drive una sola vez, la haga quien la haga')

  // Lo que encontró la revisión de ChatGPT.
  const enter = async x => { await x.fill('[name=pass]', PASS); await x.click('text=Entrar'); await text(x, 'Este mes') }
  await tab(p, 'Anotar'); await p.click('[data-act=sale-area][data-v=Friseur]'); await p.fill('[data-s=name]', 'Doble Cobro'); await p.fill('[data-s=codes]', 'hs'); await p.click('[data-act=codes]'); await p.click('[data-act=method][data-v=Überweisung]'); await p.click('text=Revisar y anotar'); await p.click('[data-act=issue]'); await text(p, 'anotada en el libro'); await now(p); await now(m)
  fault = true; for (const x of [p, m]) { await tab(x, 'Inicio'); await x.click('.list button:has-text("Doble Cobro") >> nth=0'); await x.click('text=Marcar como cobrada'); await text(x, 'Cobro guardado') }
  await cloud(p, /Sin conexión/); fault = false; await now(p); await now(m); await now(p); errors.splice(0)
  for (const x of [p, m]) eq.equal(await x.evaluate(() => { const r = rows().find(r => r.name === 'Doble Cobro'); return [paid(r), left(r), r.review.length].join() }), '2000,0,1')
  await tab(p, 'Inicio'); await text(p, 'Pagos para revisar'); await p.click('.list button:has-text("Doble Cobro") >> nth=0'); await p.click('text=Entendido'); await p.waitForFunction(() => !rows().some(r => r.review)); step('el mismo cobro en dos aparatos se cuenta una vez')

  await tab(p, 'Ajustes'); const joined = await save(p, () => p.click('text=Guardar copia')); await now(p); const rev = await p.evaluate(() => link.rev), c4 = await phone(); await drive(c4); const k = await page(c4)
  await k.click('text=Ya tengo una copia'); await k.setInputFiles('[name=file]', joined); await k.fill('[name=pass]', PASS); await k.click('button:has-text("Abrir la copia")'); await text(k, 'Solo consulta')
  for (const again of [false, true]) { if (again) { await k.reload(); await enter(k) } eq.deepEqual(await k.evaluate(() => [readOnly, linked(), link.key]), [true, false, '']); await tab(k, 'Anotar'); await k.fill('[data-s=name]', 'x'); await k.click('text=Revisar y anotar'); await text(k, 'solo de consulta') }
  await now(p); eq.equal(await p.evaluate(() => link.rev), rev); step('una copia conectada al Drive se abre solo para consulta y no manda nada'); await c4.close()

  await tab(p, 'Anotar'); await p.fill('[data-s=name]', 'Interrumpida'); await p.evaluate(() => { document.getElementById('voice').hidden = false }); await p.fill('#heard', 'combo hombre, todavía no pagó'); await text(p, 'Todavía no pagó'); await p.click('text="Poner"'); eq.equal(await p.isChecked('[data-change=unpaid]'), true)
  await tab(p, 'Gasto'); await p.fill('[data-g=name]', 'Ticket'); await p.setInputFiles('[type=file]', { name: 't.pdf', mimeType: 'application/pdf', buffer: receipt }); await text(p, 'Listo:'); await p.evaluate(() => { touched = 0; return idle() }).catch(() => {}); await p.waitForSelector('[name=pass]')
  await enter(p); await shot(p, '21-seguir'); await p.click('text=Seguir con el gasto de Ticket'); await text(p, 'Listo: t.pdf'); eq.equal(await p.evaluate(() => spend.file.bytes.byteLength), receipt.length); await p.fill('[data-g=c]', '3'); await p.click('text=Guardar gasto'); await text(p, 'Gasto guardado')
  await p.click('text=Seguir con la boleta de Interrumpida'); const cash = () => p.evaluate(() => Core.closing(rows(), 'Friseur', today().slice(0, 7), 0).end), was = await cash(); await p.click('text=Revisar y anotar'); await text(p, 'No entra en la caja'); await p.click('[data-act=issue]'); await text(p, 'anotada en el libro'); eq.equal(await cash(), was)
  await p.waitForTimeout(1000); await p.reload(); await enter(p); eq.equal(await p.locator('text=Seguir con').count(), 0); step('se bloquea sola, recupera la boleta y la foto, y lo que no se pagó no entra en la caja')

  await tab(p, 'Ajustes'); await p.click('text=Aparatos conectados'); await p.click('text=Ver la lista'); await text(p, '(este)'); await shot(p, '22-aparatos'); eq.equal(await p.locator('[data-act=device-off]').count(), 1); await p.click('[data-act=device-off]'); await text(p, 'Aparato quitado'); await m.evaluate(() => background()); await cloud(m, /no tiene permiso/); await issue(m, 'Sin permiso'); await text(m, 'no tiene permiso'); await now(p); errors.splice(0)
  step('un aparato quitado ya no lee, guarda ni anota')

  if (fs.existsSync(path.join(root, 'dist/Buchhaltung_0.24.html'))) {
    const c3 = await browser.newContext({ viewport: { width: 1280, height: 800 } }), s = await c3.newPage(); s.on('pageerror', e => errors.push(e.message)); s.on('console', m => m.type() === 'error' && errors.push(m.text()))
    await s.goto('file://' + path.join(root, 'dist/Buchhaltung_0.24.html')); await s.fill('[name=pass]', PASS); await s.fill('[name=again]', PASS); await s.click('text=Empezar'); await issue(s, 'Datei'); await text(s, 'anotada en el libro'); await s.click('.list button:has-text("Datei")'); await save(s, () => s.click('[data-act=pdf]')); await shot(s, '9-computadora'); step('archivo único en la computadora')
  }
  eq.deepEqual(errors, []); step('sin errores en la consola')
  await browser.close(); server.close()
})().catch(e => { console.error(e); process.exit(1) })
