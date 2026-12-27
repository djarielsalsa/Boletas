# Boletas · Buchhaltung

App para hacer boletas de peluquería y DJ, guardar gastos y preparar el cierre del mes. Funciona sin internet.

**Este repositorio es público. No subas clientes, boletas, IBAN, Steuernummer ni copias de seguridad.** Esos datos se cargan en la app y quedan cifrados en el aparato.

- Plan y estado: [docs/PLAN.md](docs/PLAN.md)
- Probar en la computadora: `npm run build` y abrir `dist/Buchhaltung_0.3.html`
- Servidor local: `npm start` y abrir `http://localhost:8080`
- Pruebas: `npm test` (la parte del navegador necesita Playwright)

Al publicar una versión nueva, cambiá `VERSION` en `sw.js`; si no, los teléfonos siguen con la anterior.
