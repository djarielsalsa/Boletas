'use strict'
// Paquete del mes: junta en un solo PDF los libros, las boletas y los gastos con sus comprobantes.
const Pack = (() => {
  const A4 = [595.28, 841.89], EDGE = 28, TOP = 46, FOOT = 30, SIDE = 2000
  const plain = s => Pdf.safe(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')

  // Foto a JPEG derecho y de tamaño razonable: el iPhone guarda la rotación aparte y pesa varios MB.
  async function photo(blob, side = SIDE) {
    const url = URL.createObjectURL(blob), img = new Image()
    try {
      img.src = url; await img.decode()
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
      const out = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .82))
      c.width = c.height = 0
      if (!out) throw Error('sin imagen')
      return out.arrayBuffer()
    } finally { URL.revokeObjectURL(url) }
  }

  // parts: { blob } ya armado, o { title, load } para un comprobante. Devuelve los que no se pudieron incluir.
  async function build(parts, foot, tell = () => {}) {
    const { PDFDocument, StandardFonts, rgb, degrees } = PDFLib
    const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), failed = []
    const fit = (s, f, size, w) => { s = plain(s); if (f.widthOfTextAtSize(s, size) <= w) return s; while (s && f.widthOfTextAtSize(s + '…', size) > w) s = s.slice(0, -1); return s + '…' }
    const page = title => {
      const p = doc.addPage(A4)
      p.drawText(fit(title, bold, 10, A4[0] - 2 * EDGE), { x: EDGE, y: A4[1] - 32, size: 10, font: bold })
      return p
    }
    const room = { w: A4[0] - 2 * EDGE, h: A4[1] - TOP - FOOT }
    const place = (w, h) => { const k = Math.min(room.w / w, room.h / h, 1.5); return { k, x: EDGE + (room.w - w * k) / 2, y: A4[1] - TOP - h * k } }
    async function receipt({ title, load }) {
      const blob = await load()
      if (blob.type !== 'application/pdf') {
        const img = await doc.embedJpg(await photo(blob)), { k, x, y } = place(img.width, img.height)
        page(title).drawImage(img, { x, y, width: img.width * k, height: img.height * k })
        return
      }
      const src = await PDFDocument.load(await blob.arrayBuffer())
      try { src.getForm().flatten() } catch {}
      const all = src.getPages()
      const embedded = await doc.embedPages(all, all.map(p => { const b = p.getCropBox(); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height } }))
      embedded.forEach((e, i) => {
        // El PDF puede traer la hoja girada: se dibuja derecha.
        const turn = ((all[i].getRotation().angle % 360) + 360) % 360, side = turn % 180 !== 0
        const { k, x, y } = place(side ? e.height : e.width, side ? e.width : e.height), w = e.width * k, h = e.height * k
        const at = { 0: [x, y], 90: [x, y + w], 180: [x + w, y + h], 270: [x + h, y] }[turn]
        page(title + (all.length > 1 ? ` (${i + 1}/${all.length})` : '')).drawPage(e, { x: at[0], y: at[1], width: w, height: h, rotate: degrees(-turn) })
      })
    }
    for (const [i, part] of parts.entries()) {
      tell(i + 1, parts.length)
      if (part.blob) {
        const src = await PDFDocument.load(await part.blob.arrayBuffer())
        for (const p of src.getPages()) {
          // Una boleta suelta es A5: en el paquete ocupa la hoja A4 entera.
          if (p.getHeight() < 700 && p.getWidth() < p.getHeight()) doc.addPage(A4).drawPage(await doc.embedPage(p), { x: 0, y: 0, width: A4[0], height: A4[1] })
          else doc.addPage((await doc.copyPages(src, [src.getPages().indexOf(p)]))[0])
        }
        continue
      }
      const before = doc.getPageCount()
      try { await receipt(part); await doc.flush() } catch {
        while (doc.getPageCount() > before) doc.removePage(doc.getPageCount() - 1)
        failed.push(part)
        page(part.title).drawText('Beleg konnte nicht eingefügt werden. Bitte separat ausdrucken.', { x: EDGE, y: A4[1] - 60, size: 11, font })
      }
    }
    const n = doc.getPageCount()
    doc.getPages().forEach((p, i) => {
      const s = plain(`${foot} · Seite ${i + 1} von ${n}`)
      p.drawText(s, { x: (p.getWidth() - font.widthOfTextAtSize(s, 7.5)) / 2, y: 12, size: 7.5, font, color: rgb(.4, .4, .4) })
    })
    return { blob: new Blob([await doc.save()], { type: 'application/pdf' }), pages: n, failed }
  }
  return { build, photo }
})()
