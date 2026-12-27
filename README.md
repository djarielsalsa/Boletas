# Boletas · Buchhaltung

App para hacer boletas de peluquería y eventos (DJ y clases de baile), guardar gastos de los negocios y privados, y preparar el cierre del mes. Sin internet abre y guarda borradores; el número de boleta se asigna solo con internet. Varios aparatos trabajan con los mismos datos a través del Drive.

**Este repositorio es público. No subas clientes, boletas, IBAN, Steuernummer ni copias de seguridad.** Esos datos se cargan en la app y quedan en el aparato, cifrados, y en el Drive de quien la usa.

- Plan y estado: [docs/PLAN.md](docs/PLAN.md)
- Probar en la computadora: `npm run build` y abrir `dist/Buchhaltung_0.20.html`
- Servidor local: `npm start` y abrir `http://localhost:8080`
- Pruebas: `npm test` (la parte del navegador necesita Playwright)

Al publicar una versión nueva, cambiá `VERSION` en `sw.js`; si no, los teléfonos siguen con la anterior.
