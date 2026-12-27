'use strict'
const test = require('node:test'), eq = require('node:assert/strict'), C = require('../lib/core.js'), V = require('../lib/voice.js')
const cat = C.parseList(C.CATALOG), prods = C.parseList('AW ; ANGEL WASH ; 32\nMW ; MAXI.WASH 200ML ; 32\nPP ; POWDER.PUFF ; 36')
const say = (t, area) => V.parse(t, cat, prods, ['Ana Muster'], area), rows = t => say(t).items.map(i => [i.q / 100, i.t, i.u])
const W = 'Waschen, Schneiden & Föhnen – '
test('voz: combos, servicios, cantidades y precios', () => {
  eq.deepEqual(rows('Combo dos mujer'), [[1, W + 'mittellang', 4500]])
  eq.deepEqual(rows('combo de hombre y combo de mujer'), [[1, 'Waschen, Herrenschnitt & Styling', 2700], [1, W + 'kurz', 4000]])
  eq.deepEqual(rows('combo 3 mujer color 60 y kur 12,50'), [[1, W + 'lang', 5000], [1, 'Färben', 6000], [1, 'Haarkur (Packung)', 1250]])
  eq.deepEqual(rows('dos cortes de niño y corte de hombre'), [[2, 'Kinderschnitt', 1500], [1, 'Herrenschnitt', 2000]])
  eq.deepEqual(rows('Corte de mujer largo, mechas 120 euros.'), [[1, 'Waschen, Schneiden & Föhnen – lang', 5000], [1, 'Strähnen', 12000]])
  eq.deepEqual(rows('Damenschnitt 4 färben sechzig Euro föhnen'), [[1, 'Waschen, Schneiden & Föhnen – extra lang', 6000], [1, 'Färben', 6000], [1, 'Föhnen', 2500]])
  eq.deepEqual(rows('lavar corte de hombre y styling'), [[1, 'Waschen, Herrenschnitt & Styling', 2700]])
  eq.deepEqual(rows('color'), [[1, 'Färben', null]])
})
test('voz: cliente, pago y productos', () => {
  const r = say('Cliente ana muster, combo 1 mujer y un angel wash, paga en efectivo')
  eq.equal(r.name, 'Ana Muster'); eq.equal(r.method, 'Bar'); eq.deepEqual(r.unknown, []); eq.deepEqual(r.items.map(i => [i.t, i.u, i.k]), [[W + 'kurz', 4000, undefined], ['ANGEL WASH', 3200, 'p']])
  eq.equal(say('combo hombre cliente Pedro transferencia').name, 'Pedro'); eq.equal(say('combo hombre cliente Pedro transferencia').method, 'Überweisung')
  eq.deepEqual(rows('producto pauder puf'), [[1, 'POWDER.PUFF', 3600]]); eq.deepEqual(rows('producto cepillo 8 euros'), [[1, 'cepillo', 800]])
})
test('voz: lo que no entiende lo dice y no lo inventa', () => {
  const r = say('combo 7 mujer y extensiones de pelo'); eq.equal(r.items.length, 0); eq.ok(r.unknown.join(' ').includes('extensiones'))
  eq.deepEqual(say('').items, []); eq.deepEqual(say('hola qué tal').items, [])
})
test('voz: eventos', () => {
  const r = say('Eventos, DJ latino en Musterstadt 300 euros, cliente Club Muster, transferencia')
  eq.equal(r.area, 'DJ'); eq.equal(r.name, 'Club Muster'); eq.equal(r.method, 'Überweisung'); eq.deepEqual(r.items.map(i => [i.t, i.u]), [['DJ latino en Musterstadt', 30000]])
  eq.deepEqual(say('Clase de baile 2 horas por 120', 'DJ').items.map(i => [i.t, i.u]), [['Clase de baile 2 horas', 12000]])
})
test('Kur dicha de cualquier manera, y un número perdido no cambia otro precio', () => {
  const P = C.parseList('RMW ; REPAIR-ME.WASH ; 39,00\nRMR ; REPAIR-ME.RINSE ; 39,00'), go = t => V.parse(t, C.parseList(C.CATALOG), P)
  const r = go('Cliente, Elena Muster, servicio combo 2, kur,  producto, Repair me Wash y efectivo'); eq.deepEqual(r.items.map(i => i.u), [4500, null, 3900]); eq.deepEqual(r.items[1].tiers, [1000, 1500, 2000]); eq.equal(r.method, 'Bar')
  for (const w of ['kur', 'cuba', 'pacum', 'pakung', 'packung', 'máscara', 'mascarilla']) { const x = go(w + ' 15'); eq.equal(x.items[0]?.t, 'Haarkur (Packung)', w); eq.equal(x.items[0].u, 1500) }
  const y = go('combo 1 mujer, blabla 15'); eq.equal(y.items[0].u, 4000); eq.deepEqual(y.unknown, ['blabla 15']); eq.equal(go('combo 1 mujer, blabla 15 euros').items[0].u, 4000)
})
test('productos dichos como shampoo, conditioner o máscara', () => {
  const P = C.parseList('BAW ; BLONDE.ANGEL.WASH 200ML ; 32\nAW ; ANGEL WASH ; 32\nAR ; ANGEL RINSE ; 32\nAM ; ANGEL.MASQUE ; 45\nRMW ; REPAIR-ME.WASH ; 39\nRMR ; REPAIR-ME.RINSE ; 39\nECW ; EVERL.COLOUR WASH ; 39')
  const go = t => V.parse(t, C.parseList(C.CATALOG), P).items.map(i => (i.q > 100 ? i.q / 100 + ' ' : '') + i.t), K = 'Haarkur (Packung)'
  for (const [t, ...want] of [
    ['shampoo repair me', 'REPAIR-ME.WASH'], ['producto, Repair me champú', 'REPAIR-ME.WASH'], ['conditioner de repair me', 'REPAIR-ME.RINSE'], ['máscara repair me', 'REPAIR-ME.RINSE'], ['máscara angel', 'ANGEL.MASQUE'], ['paco angel', 'ANGEL.MASQUE'],
    ['shampoo y conditioner repair me', 'REPAIR-ME.WASH', 'REPAIR-ME.RINSE'], ['repair me shampoo y máscara', 'REPAIR-ME.WASH', 'REPAIR-ME.RINSE'], ['dos shampoo angel', '2 ANGEL WASH'], ['blonde angel shampoo', 'BLONDE.ANGEL.WASH 200ML'], ['shampoo repeir me', 'REPAIR-ME.WASH'], ['everlasting colour shampoo', 'EVERL.COLOUR WASH'],
    ['kua', K], ['máscara 15', K], ['máscara y shampoo repair me', K, 'REPAIR-ME.WASH'], ['kua y shampoo repair me', K, 'REPAIR-ME.WASH'], ['kur, producto, repair me wash y repair me rinse', K, 'REPAIR-ME.WASH', 'REPAIR-ME.RINSE']
  ]) eq.deepEqual(go(t), want, t)
  const r = V.parse('cliente Ana Muster, combo 2, kua 10, shampoo repair me, efectivo', C.parseList(C.CATALOG), P); eq.equal(r.name, 'Ana Muster'); eq.deepEqual(r.items.map(i => i.u), [4500, 1000, 3900]); eq.deepEqual(r.unknown, [])
  eq.equal(C.search(P, 'shampoo repair')[0].name, 'REPAIR-ME.WASH'); eq.equal(C.search(P, 'conditioner angel')[0].name, 'ANGEL RINSE')
})
test('corte en seco y combo Waschen + SCH + Fön', () => {
  const go = t => V.parse(t, C.parseList(C.CATALOG)).items.map(i => [i.t, i.u])
  const T = 'Trockenschnitt', W = 'Waschen, Schneiden & Föhnen'
  for (const [t, ...want] of [
    ['Trockenschnitt', [T, null]], ['corte en seco largo', [T, 3500]], ['corte en seco corto', [T, 3000]], ['SCH 35', [T, 3500]], ['S C H 1', [T, 3000]], ['trocken schnitt extra largo, color 60', [T, 3500], ['Färben', 6000]],
    ['Waschen SCH plus Fun', [W, null]], ['waschen, sch, fön 2', [W + ' – mittellang', 4500]], ['lavado, corte y secado largo', [W + ' – lang', 5000]], ['Waschen Schneiden und Föhnen 40 euros', [W + ' – kurz', 4000]],
    ['corte de mujer melena', [W + ' – mittellang', 4500]], ['corte de mujer en seco largo', [T, 3500]], ['lavado, corte de hombre, peinado', ['Waschen, Herrenschnitt & Styling', 2700]]
  ]) eq.deepEqual(go(t), want, t)
})
test('lo que todavía no se pagó no se da por cobrado', () => {
  for (const t of ['Friseur combo hombre, todavía no pagó', 'cliente Ana, combo hombre, no me pagó todavía', 'combo hombre no ha pagado', 'combo hombre noch nicht bezahlt', 'combo hombre, falta pagar', 'combo hombre, paga después']) {
    const r = V.parse(t, C.parseList(C.CATALOG)); eq.equal(r.unpaid, true, t); eq.deepEqual(r.items.map(i => i.u), [2700], t); eq.equal(r.method, '', t); if (!/^Fri/.test(t)) eq.deepEqual(r.unknown, [], t)
  }
  const r = V.parse('cliente Ana, combo hombre, pagó en efectivo', C.parseList(C.CATALOG)); eq.equal(r.unpaid, false); eq.equal(r.method, 'Bar'); eq.equal(r.name, 'Ana')
})
