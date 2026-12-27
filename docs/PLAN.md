# Buchhaltung: plan y estado

Versión 0.24. La clave de Gemini queda en Google y no en los aparatos. Correcciones de las revisiones de ChatGPT y Gemini. Extracto del banco: se carga el CSV y se compara con los libros. Gemini como asistente dentro de la app. El Drive es la base: iPhone, Mac y Windows trabajan con los mismos datos. Cada boleta se guarda sola en el Drive, por área, año y mes. Boletas de Friseur y Eventos con los diseños propios. El libro es la entrada y la boleta sale de cada línea. Suma la voz, los combos de mujer 1 a 4 y el de hombre a la 0.6. Objetivo: probar con diciembre de 2026 y empezar en enero de 2027.

## Cómo funciona

- Se anota una sola vez en el libro, por voz o tocando. Cada línea recibe su número FR o DAL, como en la planilla, y su boleta se puede hacer en ese momento, después o todas juntas a fin de mes.
- El Drive es la base. Cada aparato conectado (iPhone, Mac, Windows) tiene una copia completa, trabaja sin internet y se pone al día solo: al abrir, después de cada cambio, al volver la señal y cada minuto.
- La misma app web se instala en los tres. Un aparato nuevo entra con un enlace y la clave de siempre.
- Los números se confirman en el Drive antes de darlos: se acepta un cambio solo si parte de la última versión de los datos, así dos aparatos no repiten número. Sin señal queda borrador.
- Si dos aparatos cambian cosas distintas sin señal, se junta todo. Si cambian el mismo dato, queda el del último que se conecta.
- En "Buchhaltung App" del Drive quedan los datos cifrados con una copia por día (60 días), los comprobantes por área, año y mes, y la planilla `Buchhaltung AAAA`, que la app escribe entera cada vez. La planilla propia de Ari no se toca.
- Un aparato sin conectar funciona como antes: uno solo hace boletas y los demás consultan.
- El número se asigna solo con internet, al emitir. Sin señal queda un borrador sin número, que no cuenta en caja ni libros. Anular también necesita internet, porque la Stornorechnung lleva número.
- Friseur y Eventos (DJ y clases de baile) van separados: series `FR-AAAA-NNNN` y `DAL-AAAA-NNNN`, caja y banco propios. Privado es una tercera área: solo gastos, sin boletas ni caja.
- Al cobrar en efectivo no se muestra ni se genera nada para el cliente. La boleta queda guardada y su PDF se puede sacar cuando haga falta.
- A fin de mes sale un solo PDF para imprimir: portada con lo que falta, y por área Kasse, Bank, Journal, boletas y gastos con sus comprobantes.
- Al crear un PDF de boletas, cada una se guarda en su propio archivo en el Drive, en la carpeta del área, el año y el mes de su fecha. Lo hace un programa de Apps Script en la cuenta de Ari (el código está en `lib/drive.js`): solo agrega, nunca reemplaza ni borra. Sin señal queda pendiente y la app reintenta. Las de prueba van a `TEST (se puede borrar)`.
- Asistente (`lib/gemini.js`): Ari habla o escribe y Gemini arma la boleta en pantalla, pregunta lo que falta, prepara gastos y contesta sobre los libros. Las cuentas las hace la app. Gemini no puede anotar, cobrar ni anular: eso lo confirma Ari con un botón. Con el Drive conectado, la clave de Gemini vive en Script Properties y las consultas pasan por Apps Script, con tope de 300 pedidos por día; sin Drive, va cifrada con los datos y la llamada sale del aparato.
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
| 5b. Drive como base | Varios aparatos, números sin repetir, planilla del año, comprobantes | Programado y probado con un Drive simulado |
| 5c. Asistente | Gemini por voz o texto | Programado y probado con un Gemini simulado |
| 6. Banco | Leer los extractos de las tres áreas y proponer coincidencias | Programado (0.22): CSV de N26, DKB y Commerzbank; falta probar con extractos reales y leer PDF |
| 7. Correos y calendario | Traer las facturas de los proveedores cargados, citas de solo lectura | Falta |

## Para confirmar con el Steuerberater

- Si registrar cobros en efectivo en la app la convierte en un sistema con función de caja. En ese caso harían falta una TSE y ofrecer un comprobante en cada cobro (§ 146a AO); con una offene Ladenkasse no hay obligación de comprobante, según el [BMF](https://www.bundesfinanzministerium.de/Content/DE/FAQ/FAQ-steuergerechtigkeit-belegpflicht.html). Resolver antes de usarla en serio.
- Numeración: seguir la serie actual o empezar una nueva en enero.
- Texto del § 19 UStG y formato de la Stornorechnung.
- Formato de Kasse y Bank, y lista de Gegenkonto.
- Cómo conservar los originales (GoBD) y las E-Rechnungen recibidas.

## Límites de la 0.24

- La dirección de Apps Script se puede abrir desde cualquier lado; sin la clave de un aparato anotado no hace nada. Cada aparato tiene la suya y se puede quitar desde otro. El enlace para sumar uno sirve una vez, durante 15 minutos. Quitar un aparato no borra la copia cifrada que ya tiene.
- La app comparte origen con las demás páginas de la misma cuenta de GitHub Pages. Falta un dominio propio.
- El historial guarda qué había antes en cada cambio, pero no está sellado: no alcanza por sí solo para la GoBD.
- Todavía no se probó con el Drive real ni con aparatos reales. La planilla y los comprobantes quedan legibles en el Drive; los datos de la app, cifrados.
- Lo que está a medio anotar se guarda cifrado solo en ese aparato y se recupera al entrar. La app se bloquea a los 5 minutos sin uso.
- Un PDF dañado o con contraseña no entra en el paquete: queda una hoja que lo avisa.
- La voz la pasa a texto el navegador o el teclado del iPhone, no la app: según el aparato, el audio puede ir a Apple o a Google. En la app instalada en el iPhone se dicta con el micrófono del teclado, porque ahí el navegador no deja escuchar directamente.
- A Google le llega lo que se le dice a Gemini, las listas de precios, la boleta en curso y, si se le pregunta por los libros, las líneas que encuentra (nombres e importes). No le llegan IBAN, Steuernummer ni comprobantes.
- Los PDF y CSV exportados no van cifrados.
- Las letras fuera del alfabeto de Europa occidental (ł, ś) salen sin su signo en el PDF.
