# feat: P09-01 · Configuración efectiva de Solr para `ri`

Configset autónomo para Solr **10.0.0** (Lucene **10.3.2**), exportado el
28 de noviembre de 2026 del core standalone `ri` de Joseph. Para instalarlo y
reconstruir el índice, sigue la [guía P03-11](../docs/P03-11_regenerar_analizadores_e_indice.md).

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

`SHA256SUMS` enumera los 47 archivos exportados, uno por línea. El directorio
`conf/` es el único contenido que necesita Solr para arrancar con esta
configuración. Se excluyen la configuración del servidor, credenciales,
`core.properties`, datos Lucene, logs y diccionarios generados. El paquete
reproduce la configuración del core con la imagen indicada y sus valores de
entorno por defecto.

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
