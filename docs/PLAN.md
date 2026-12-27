# Buchhaltung: plan y estado

Versión 0.2. Parte del diseño de la mesa de trabajo y de la 0.1.

## Cómo funciona

- El teléfono es el único que hace boletas, así los números no se repiten. La computadora abre una copia y queda como consulta.
- Friseur y DJ van separados: series `FR-AAAA-NNNN` y `DAL-AAAA-NNNN`, caja y banco propios.
- Empieza en modo prueba: boletas `TEST-` con la marca ENTWURF, que después no cuentan.
- Una boleta emitida no se borra. Se anula con una Stornorechnung.

## Etapas

| Etapa | Qué incluye | Estado |
|---|---|---|
| 1. Boletas | Códigos (`fb+kur+fön`), productos, Bar y Überweisung, PDF, hoja doble, cobros parciales, Storno | Programado y probado en navegador |
| 2. Gastos y cierre | Foto o PDF, duplicados, Kasse y Bank en PDF y CSV, objetivo anual | Programado y probado en navegador |
| 3. Teléfono | Publicar, instalar en el iPhone, probar cámara, compartir e imprimir | Falta |
| 4. Planilla y Drive | Pasar boletas a la planilla y guardar los PDF en Drive | Falta |
| 5. Banco | Leer extractos de N26 y DKB y proponer coincidencias | Falta |
| 6. Correos y calendario | Facturas que llegan por mail, citas de solo lectura | Falta |

## Para confirmar con el Steuerberater

- Si registrar cobros en efectivo en la app exige una TSE (KassenSichV).
- Numeración: seguir la serie actual o empezar una nueva en enero.
- Texto del § 19 UStG y formato de la Stornorechnung.
- Formato de Kasse y Bank, y lista de Gegenkonto.
- Cómo conservar los originales (GoBD) y las E-Rechnungen recibidas.

## Límites de la 0.2

- No hay sincronización: hay que guardar una copia cifrada. La app avisa si pasan 7 días.
- Una boleta a medio escribir se pierde si se cierra la app.
- Los PDF y CSV exportados no van cifrados.
- Las letras fuera del alfabeto de Europa occidental (ł, ś) salen sin su signo en el PDF.
