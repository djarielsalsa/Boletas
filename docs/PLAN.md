# Buchhaltung: plan y estado

Versión 0.4. Suma borradores sin número y el área Privado a la 0.3. Objetivo: probar con diciembre de 2026 y empezar en enero de 2027.

## Cómo funciona

- El teléfono es el único que hace boletas, así los números no se repiten. La computadora abre una copia y queda como consulta.
- El número se asigna solo con internet, al emitir. Sin señal queda un borrador sin número, que no cuenta en caja ni libros. Anular también necesita internet, porque la Stornorechnung lleva número.
- Friseur y Eventos (DJ y clases de baile) van separados: series `FR-AAAA-NNNN` y `DAL-AAAA-NNNN`, caja y banco propios. Privado es una tercera área: solo gastos, sin boletas ni caja.
- El cierre junta las tres áreas en un PDF del mes para el Steuerberater.
- Empieza en modo prueba: boletas `TEST-` con la marca ENTWURF, que después no cuentan.
- Una boleta emitida no se borra. Se anula con una Stornorechnung.
- La ganancia es dinero cobrado menos dinero pagado. Mover dinero entre caja, banco y bolsillo no la cambia.

## Etapas

| Etapa | Qué incluye | Estado |
|---|---|---|
| 1. Boletas | Códigos (`fb+kur+fön`), productos, Bar y Überweisung, PDF, hoja doble, cobros parciales, Storno | Programado y probado en navegador |
| 2. Gastos y cierre | Foto o PDF, duplicados, Kasse y Bank en PDF y CSV, objetivo anual | Programado y probado en navegador |
| 3. Libros | Caja con Einlage, Entnahme y pasos al banco, conteo de caja, proveedores, libro diario con ganancia, gastos sin pagar, lista para imprimir, traer boletas de la planilla | Programado y probado en navegador |
| 3b. Borradores y Privado | Número solo con internet, borradores, área Privado, PDF del mes | Programado y probado en navegador |
| 4. Teléfono | Publicar, instalar en el iPhone, probar cámara, compartir e imprimir | Falta |
| 5. Numeración y Drive | Servicio único que asigna los números, planilla nueva como copia, PDF y comprobantes en Drive | Falta |
| 6. Banco | Leer los extractos de las tres áreas y proponer coincidencias | Falta |
| 7. Correos y calendario | Traer las facturas de los proveedores cargados, citas de solo lectura | Falta |

## Para confirmar con el Steuerberater

- Si registrar cobros en efectivo en la app exige una TSE (KassenSichV).
- Numeración: seguir la serie actual o empezar una nueva en enero.
- Texto del § 19 UStG y formato de la Stornorechnung.
- Formato de Kasse y Bank, y lista de Gegenkonto.
- Cómo conservar los originales (GoBD) y las E-Rechnungen recibidas.

## Límites de la 0.4

- El número todavía lo calcula el teléfono: la app comprueba que haya internet, pero no hay un servicio que lo asigne. Por eso sigue valiendo un solo aparato que emite.
- No hay sincronización: hay que guardar una copia cifrada. La app avisa si pasan 7 días.
- Una boleta a medio escribir se pierde si se cierra la app sin tocar "Guardar como borrador".
- Los PDF y CSV exportados no van cifrados.
- Las letras fuera del alfabeto de Europa occidental (ł, ś) salen sin su signo en el PDF.
