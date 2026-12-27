// Junta todo en un solo archivo para probar en la computadora: node build.mjs
import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs'
let h = read('index.html', 'utf8')
h = h.replace(/<link rel="(manifest|apple-touch-icon|icon)".*\n/g, '')
  .replace("script-src 'self'; style-src 'self'", "script-src 'unsafe-inline'; style-src 'unsafe-inline'")
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>${read('styles.css', 'utf8')}</style>`)
  .replace(/<script src="(.+?)"><\/script>/g, (_, f) => `<script>${read(f, 'utf8').replaceAll('</script', '<\\/script')}</script>`)
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Buchhaltung_0.22.html', h)
