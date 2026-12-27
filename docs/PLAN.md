# Buchhaltung: plan y estado

Versión 0.13. Cada boleta se guarda sola en el Drive, por área, año y mes. Boletas de Friseur y Eventos con los diseños propios. El libro es la entrada y la boleta sale de cada línea. Suma la voz, los combos de mujer 1 a 4 y el de hombre a la 0.6. Objetivo: probar con diciembre de 2026 y empezar en enero de 2027.

## Cómo funciona

- Se anota una sola vez en el libro, por voz o tocando. Cada línea recibe su número FR o DAL, como en la planilla, y su boleta se puede hacer en ese momento, después o todas juntas a fin de mes.
- El teléfono es el único que hace boletas, así los números no se repiten. La computadora abre una copia y queda como consulta.
- El número se asigna solo con internet, al emitir. Sin señal queda un borrador sin número, que no cuenta en caja ni libros. Anular también necesita internet, porque la Stornorechnung lleva número.
- Friseur y Eventos (DJ y clases de baile) van separados: series `FR-AAAA-NNNN` y `DAL-AAAA-NNNN`, caja y banco propios. Privado es una tercera área: solo gastos, sin boletas ni caja.
- Al cobrar en efectivo no se muestra ni se genera nada para el cliente. La boleta queda guardada y su PDF se puede sacar cuando haga falta.
- A fin de mes sale un solo PDF para imprimir: portada con lo que falta, y por área Kasse, Bank, Journal, boletas y gastos con sus comprobantes.
- Al crear un PDF de boletas, cada una se guarda en su propio archivo en el Drive, en la carpeta del área, el año y el mes de su fecha. Lo hace un programa de Apps Script en la cuenta de Ari (el código está en `lib/drive.js`): solo agrega, nunca reemplaza ni borra. Sin señal queda pendiente y la app reintenta. Las de prueba van a `TEST (se puede borrar)`.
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
| 3c. Paquete del mes | Un PDF con libros, boletas y comprobantes (fotos y PDF) | Programado y probado en navegador |
| 4. Teléfono | Publicar, instalar en el iPhone, probar cámara, compartir e imprimir | Falta |
| 5a. Boletas en Drive | PDF por área, año y mes con Apps Script | Programado y probado con un Drive simulado |
| 5b. Numeración y copia | Servicio único que asigna los números, planilla nueva como copia, comprobantes de gastos en Drive | Falta |
| 6. Banco | Leer los extractos de las tres áreas y proponer coincidencias | Falta |
| 7. Correos y calendario | Traer las facturas de los proveedores cargados, citas de solo lectura | Falta |

## Para confirmar con el Steuerberater

- Si registrar cobros en efectivo en la app la convierte en un sistema con función de caja. En ese caso harían falta una TSE y ofrecer un comprobante en cada cobro (§ 146a AO); con una offene Ladenkasse no hay obligación de comprobante, según el [BMF](https://www.bundesfinanzministerium.de/Content/DE/FAQ/FAQ-steuergerechtigkeit-belegpflicht.html). Resolver antes de usarla en serio.
- Numeración: seguir la serie actual o empezar una nueva en enero.
- Texto del § 19 UStG y formato de la Stornorechnung.
- Formato de Kasse y Bank, y lista de Gegenkonto.
- Cómo conservar los originales (GoBD) y las E-Rechnungen recibidas.

## Límites de la 0.13

- El número todavía lo calcula el teléfono: la app comprueba que haya internet, pero no hay un servicio que lo asigne. Por eso sigue valiendo un solo aparato que emite.
- La dirección de Apps Script se puede abrir desde cualquier lado; sin la clave que genera la app no hace nada. La clave va cifrada en la app y dentro de la copia de seguridad.
- No hay sincronización: hay que guardar una copia cifrada. La app avisa si pasan 7 días.
- Una boleta a medio escribir se pierde si se cierra la app sin tocar "Guardar como borrador".
- Un PDF dañado o con contraseña no entra en el paquete: queda una hoja que lo avisa.
- La voz la pasa a texto el navegador o el teclado del iPhone, no la app: según el aparato, el audio puede ir a Apple o a Google. En la app instalada en el iPhone se dicta con el micrófono del teclado, porque ahí el navegador no deja escuchar directamente.
- Los PDF y CSV exportados no van cifrados.
- Las letras fuera del alfabeto de Europa occidental (ł, ś) salen sin su signo en el PDF.
