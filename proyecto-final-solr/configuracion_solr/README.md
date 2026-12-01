# feat: P09-01 · Configuración efectiva de Solr para `ri`

Configset autónomo para Solr **10.0.0** (Lucene **10.3.2**), exportado el
28 de noviembre de 2026 del core standalone `ri` de Joseph. Para instalarlo y
reconstruir el índice en un contenedor nuevo, sigue la [guía de instalación en Windows](../docs/instalacion_windows.md).

| En `conf/` | Contenido |
|---|---|
| `solrconfig.xml` | Configuración base de Solr, incluidos `/select`, `/analysis/field` y el corrector base `/spell`. |
| `managed-schema.xml` | Esquema completo con clave `id`, 27 campos explícitos, 69 dinámicos, 73 tipos y tres reglas de copia sin truncado. |
| `configoverlay.json` | Capa efectiva de Config API con `sugerencias_es`, `ortografia_es`, `/sugerencias` y `/ortografia`. |
| `_schema_analysis_stopwords_es_proyecto.json`, `_schema_analysis_synonyms_es_proyecto.json` | Recursos gestionados en formato de disco: 147 palabras vacías y 65 claves en el mapa de sinónimos. Los términos protegidos están en el patrón del esquema. |
| `stopwords.txt`, `synonyms.txt`, `protwords.txt`, `lang/` | Tres listas base y los 39 archivos de idioma del configset activo, incluido el diccionario japonés que aparece en el inventario. |

Las copias son `titulo → titulo_sugerencia`, `contenido → contenido_ortografia`
y `contenido → contenido_vocabulario`. Las facetas `categoria` y `tipo_fuente`
usan `docValues` y se solicitan en `/select`. Los diccionarios `titulos_es` y
`terminos_es` se construyen a partir de los campos auxiliares. `contenido_es`,
con `DirectSolrSpellChecker`, consulta los términos indexados directamente.

## Procedencia y comprobación

- CoreAdmin `STATUS` identificó `solrconfig.xml` y `managed-schema.xml`.
  Se enumeraron `/admin/file` y `/admin/file?file=lang/` y se descargaron los
  47 archivos con GET, conservando sus bytes. Se repitieron el inventario y la
  descarga y se comprobaron las 41 referencias a archivos del esquema.
- Schema API confirmó campos, tipos, clave y `copyField`. Los validadores de
  MDN/P05 no detectaron incompatibilidades. `text_es_proyecto`, los tres tipos
  auxiliares, las palabras vacías y el mapa de sinónimos coinciden con los scripts.
- Config API confirmó que los cuatro objetos del overlay están activos y
  coinciden con los scripts. `/config/params` devolvió `znodeVersion=-1`,
  por lo que no hay un `params.json` efectivo que exportar.

`SHA256SUMS` enumera los 47 archivos del configset, uno por línea. El directorio
`conf/` es el único contenido que necesita Solr para arrancar con esta
configuración. Se excluyen la configuración del servidor, credenciales,
`core.properties`, datos Lucene, logs y diccionarios generados. El paquete
reproduce la configuración del core con la imagen indicada y sus valores de
entorno por defecto.

## Disponibilidad de los diccionarios

El autocompletado efectivo se configura en `conf/configoverlay.json`. Ambos
diccionarios usan `buildOnStartup=true` para reconstruirse desde el índice
persistido al arrancar o recargar el core. `buildOnCommit=true` los actualiza
al abrirse un buscador nuevo tras un commit, incluido el commit con
`waitSearcher=true` del importador PDF. El trabajo de construcción añade
tiempo al arranque, la recarga y la publicación del nuevo buscador.

`titulos_es` mantiene su índice Lucene en el `indexPath` relativo
`suggester_titulos_es`. `terminos_es` guarda su FST en el `storeDir` relativo
`suggester_terminos_es`. Ambas rutas se resuelven dentro del directorio de
datos del core. `storeDir` permite cargar una copia guardada y
`buildOnStartup=true` reconstruye a partir del índice incluso si la copia
falta o está desactualizada. En Docker, el índice principal y los diccionarios
sobreviven a la recreación del contenedor si se conserva el volumen dedicado
montado en `/var/solr` y el directorio efectivo de datos del core está dentro
del volumen.

## Validar el autocompletado en el laboratorio

La validación sin red se ejecuta desde `proyecto-final-solr/` con
`py -B -m unittest discover -s analisis_es -v`. Comprueba el overlay, su
equivalencia con el configurador, los parámetros de ambos diccionarios, el
handler y el manifiesto.

Para una validación operativa posterior, usa únicamente el core `ri` del
laboratorio en `http://127.0.0.1:8984/solr`. El procedimiento de abajo incluye
una actualización de configuración, una recarga y un reinicio del laboratorio.

1. Con `docker inspect`, verifica que el contenedor del laboratorio publica
   `8983/tcp` en el puerto anfitrión `8984` y que su volumen de
   `/var/solr` es distinto del principal. Con CoreAdmin `STATUS` en 8984,
   verifica que el `dataDir` de `ri` queda bajo ese montaje. Registra el
   recuento total y por `tipo_fuente` (63, con 60 web y 3 PDF según el estado
   inicial indicado). Guarda una copia del overlay efectivo.
2. Para un core nuevo, `solr-precreate ri /proyecto-config` toma el configset
   de un montaje de solo lectura de `configuracion_solr/`. Para el core
   existente, `solr-precreate` conserva el `conf/` que ya está en su volumen.
   Desde `proyecto-final-solr/`, aplica solo el componente versionado mediante
   la Config API del laboratorio y comprueba en `GET /solr/ri/config/overlay`
   que ambos diccionarios tienen los valores del paquete.

   ```powershell
   $solrLab = 'http://127.0.0.1:8984/solr'
   $overlay = Get-Content -Raw -Encoding UTF8 configuracion_solr/conf/configoverlay.json | ConvertFrom-Json
   $cambio = @{ 'update-searchcomponent' = $overlay.searchComponent.sugerencias_es } | ConvertTo-Json -Depth 20
   Invoke-RestMethod -Method Post -Uri "$solrLab/ri/config" -ContentType 'application/json' -Body $cambio -MaximumRedirection 0
   ```

3. Consulta `GET /solr/ri/sugerencias?suggest.q=prom&suggest.count=20` y
   `GET /solr/ri/sugerencias?suggest.q=css`. Verifica que en
   `suggest.terminos_es.prom.suggestions` figuren `promedio`, `promesa`,
   `promesas` y `prompt`, y que `suggest.titulos_es.css.numFound` sea
   mayor que cero. Usa las mismas dos consultas en todas las etapas, sin
   parámetros `suggest.build*` ni `suggest.reload*`.
4. Ejecuta CoreAdmin `RELOAD` con `core=ri` solo en 8984 y repite las
   consultas cuando el core esté disponible. Reinicia solo el contenedor
   de laboratorio verificado en el paso 1 sin quitar su volumen. Espera
   a que `ri` responda en 8984 y repite las consultas. Comprueba los
   recuentos, las dos rutas de diccionario bajo `dataDir` y los logs del
   laboratorio para detectar errores de construcción. Si el buscador aún
   está abriendo, repite las lecturas durante un intervalo acotado.
5. Para validar la actualización por commit, utiliza una importación de PDF
   prevista en el laboratorio o una copia desechable del laboratorio en la
   que esté autorizada la carga. Antes, elige un prefijo distintivo del
   título y un término nuevo del texto. Comprueba que estén ausentes en
   `titulos_es` y `terminos_es`, respectivamente. Tras importar y confirmar
   el documento, verifica que ambos aparecen sin construcción manual ni
   reinicio. Configura el importador con `RI_SOLR_LAB=1` y
   `RI_SOLR_URL=http://127.0.0.1:8984/solr`.

[Guía de Suggester de Solr 10.0](https://solr.apache.org/guide/solr/10_0/query-guide/suggester.html)
· [Solr en Docker](https://solr.apache.org/guide/solr/10_0/deployment-guide/solr-in-docker.html)

## Validación del 28 de noviembre de 2026

El laboratorio independiente `solr-ri-lab-7b65718c` (8984) arrancó desde
`configuracion_solr/conf/` y reprodujo el índice de 62 documentos: 60 MDN y
dos PDF (uno HTML y otro CSS). `pdf_importacion.verificar_integracion`
finalizó con resultado **OK**. El laboratorio quedó con 20 documentos de
JavaScript, 21 de HTML y 21 de CSS, y con 60 de origen `web` y 2 de origen
`pdf`. SpellCheck sugirió «función» para «funcíon». El contenedor de
producción `solr-ri` (8983) conservó sus 62 documentos y su esquema.

En ambos entornos, `titulos_es` devolvió cinco sugerencias para `css` y
`contenido_vocabulario:prom*` encontró tres documentos. Para `prom`,
`terminos_es` devolvió cero sugerencias en producción y cuatro en el
laboratorio: `promedio`, `promesa`, `promesas` y `prompt`. Las cuatro
estaban disponibles antes de la construcción manual y siguieron
disponibles después. La reproducción del configset y del corpus quedó
verificada. La causa de la diferencia en `terminos_es` sigue abierta y
`suggest.buildAll=true` no está acreditado como solución.
[Evidencias P08-02](../indexacion/evidencias/p08-02/laboratorio_20261128_140652/).

Para actualizar el paquete en otra entrega, compara primero esquema, overlay,
recursos gestionados e inventario de archivos con la versión guardada. Informa
las diferencias antes de aplicar correcciones. Si la exportación está
autorizada, revisa los recursos nuevos y regenera el manifiesto desde los
archivos exportados. Conserva separados los originales editables bajo
`analisis_es/recursos/` y su representación de disco en este paquete.

Referencias oficiales: [Configsets Solr 10.0](https://solr.apache.org/guide/solr/10_0/configuration-guide/config-sets.html)
y [uso de un configset con Docker](https://solr.apache.org/guide/solr/10_1/deployment-guide/solr-in-docker.html).
