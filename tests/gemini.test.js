const test = require('node:test'), eq = require('node:assert/strict')
const G = require('../lib/gemini.js')
const context = () => ({ today: 'x', services: 's', products: '', sale: 'vacía' }), reply = (...parts) => ({ candidates: [{ content: { role: 'model', parts } }] })
function fake(...answers) { const seen = []; globalThis.fetch = async (url, o) => { seen.push({ url, h: o.headers, b: JSON.parse(o.body) }); const a = answers.shift(); return { ok: !a.status, status: a.status || 200, json: async () => a } }; return seen }
test('Gemini: usa la herramienta y devuelve sus firmas y el id tal cual', async () => {
  const call = { functionCall: { id: 'c1', name: 'poner_boleta', args: { area: 'Friseur' } }, thoughtSignature: 'firma' }, seen = fake(reply({ text: 'pienso', thought: true }, call), reply({ text: 'Son 45 €.' })), did = []
  const r = await G.ask({ via: G.direct('k', 'm'), history: [], parts: [{ text: 'hola' }], context, run: (n, a) => { did.push(n, a.area); return { total: '45' } } })
  eq.equal(r.text, 'Son 45 €.'); eq.deepEqual(did, ['poner_boleta', 'Friseur']); eq.equal(r.history.length, 4); eq.ok(!seen[0].url.includes('k=')); eq.equal(seen[0].h['x-goog-api-key'], 'k')
  eq.deepEqual(seen[1].b.contents[1].parts[1], call); eq.deepEqual(seen[1].b.contents[2].parts[0].functionResponse, { id: 'c1', name: 'poner_boleta', response: { total: '45' } })
})
test('Gemini: un error de la app vuelve como respuesta, y uno de Google no toca la conversación', async () => {
  const seen = fake(reply({ functionCall: { name: 'x', args: {} } }), reply({ text: 'ok' })); await G.ask({ via: G.direct('k', 'm'), history: [], parts: [{ text: 'a' }], context, run: () => { throw Error('falta') } })
  eq.deepEqual(seen[1].b.contents[2].parts[0].functionResponse.response, { error: 'falta' })
  const history = [], go = () => G.ask({ via: G.direct('k', 'm'), history, parts: [{ text: 'a' }], context, run: () => ({}) })
  fake({ status: 400, error: { details: [{ reason: 'API_KEY_INVALID' }] } }); await eq.rejects(go, /no acepta esa clave/); fake({ status: 429 }); await eq.rejects(go, /límite/); fake({ candidates: [{}] }); await eq.rejects(go, /no contestó/)
  fake(...Array(6).fill(reply({ functionCall: { name: 'x' } }))); await eq.rejects(go, /enredó/); eq.equal(history.length, 0)
})
test('Gemini: recorta la charla sin partir pedidos y no reenvía el audio viejo', async () => {
  let history = []; const seen = fake(...Array(40).fill(0).map((_, i) => i % 2 ? reply({ text: 'ok' }) : reply({ functionCall: { id: 'i', name: 'x', args: {} } })))
  for (let i = 0; i < 20; i++) history = (await G.ask({ via: G.direct('k', 'm'), history, parts: [{ inlineData: { data: 'a' + i } }], context, run: () => ({}) })).history
  const last = seen.at(-1).b.contents; eq.equal(last[0].role, 'user'); eq.ok(!last[0].parts[0].functionResponse); eq.equal(last.filter(m => m.parts[0].inlineData).length, 2); eq.equal(last.filter(m => m.role === 'user' && !m.parts[0].functionResponse).length, 12)
})
test('WAV: encabezado y tamaño', () => { const w = G.wav(new Float32Array([0, 1, -1]), 16000); eq.equal(w.length, 50); eq.equal(Buffer.from(w.subarray(0, 4)).toString(), 'RIFF'); eq.equal(new DataView(w.buffer).getInt16(46, true), 32767) })
