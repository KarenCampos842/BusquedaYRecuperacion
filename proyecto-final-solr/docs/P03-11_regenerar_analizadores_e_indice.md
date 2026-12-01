# docs: P03-11 · Regenerar analizadores e índice de Solr

Esta guía reconstruye el core `ri` del laboratorio con los 60 documentos MDN
aprobados y los dos PDF de muestra (P08-02). Ejecuta cada bloque manualmente
en la misma sesión de PowerShell desde `proyecto-final-solr/`. Producción
(`solr-ri`) sigue en 8983. El laboratorio existente
(`solr-ri-lab-7b65718c`) usa el puerto 8984, el [configset exportado](../configuracion_solr/README.md)
y un volumen propio. Mantén un solo escritor en el laboratorio.

`RI_SOLR_URL` conserva por defecto `http://localhost:8983/solr`.
Para el laboratorio, configura también `RI_SOLR_LAB=1`. En ese modo el
cliente solo acepta `http://127.0.0.1:8984/solr` o
`http://localhost:8984/solr`, incluso para lecturas. Si la URL vuelve a 8983,
el cliente se detiene. Para los destinos alternativos no usa proxy ni sigue
redirecciones. Los comandos manuales de lectura de producción usan una URL
separada. El configurador de esquema y los cargadores se ejecutan por ruta,
y el importador y su verificador de PDF se ejecutan con `python -m`.

## 1. Preparar el laboratorio

- Docker con el motor iniciado y acceso a la imagen `solr:10.0.0` (Lucene
  10.3.2). La imagen incluye Java.
- Python 3.14.0 y `pypdf` 6.21.4 son las versiones verificadas localmente.
  Instala también `beautifulsoup4==4.15.0` desde `crawler/requirements.txt`.
  El cargador importa validadores del crawler que cargan esa biblioteca,
  aunque use el corpus aprobado sin volver a rastrear. No se necesita
  OCR, FastAPI ni Angular.

```powershell
$ErrorActionPreference = 'Stop'
if (-not (Test-Path .venv/Scripts/python.exe)) {
    py -3.14 -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'No se creó el entorno Python' }
}
$py = '.\.venv\Scripts\python.exe'
& $py -m pip install -r crawler/requirements.txt -r pdf_importacion/requirements.txt 'pypdf==6.21.4'
if ($LASTEXITCODE -ne 0) { throw 'No se instalaron las dependencias' }

$paquete = (Resolve-Path configuracion_solr).Path
Get-Content -LiteralPath (Join-Path $paquete 'SHA256SUMS') | ForEach-Object {
    $hash, $ruta = $_ -split '  ', 2
    $real = (Get-FileHash -LiteralPath (Join-Path $paquete $ruta) -Algorithm SHA256 -ErrorAction Stop).Hash
    if ($real -ne $hash) { throw "SHA-256 distinto para $ruta" }
}

$lab = 'solr-ri-lab-7b65718c'
$contenedores = docker --context desktop-linux inspect solr-ri $lab
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron inspeccionar ambos contenedores' }
$prodInfo, $labInfo = $contenedores | Out-String | ConvertFrom-Json
if (-not $prodInfo.State.Running -or -not $labInfo.State.Running -or
    $prodInfo.NetworkSettings.Ports.'8983/tcp'.HostPort -notcontains '8983' -or
    $labInfo.NetworkSettings.Ports.'8983/tcp'.HostPort -notcontains '8984') {
    throw 'La asignación de puertos o el estado de los contenedores no coincide'
}
$prodDatos = @($prodInfo.Mounts | Where-Object Destination -eq '/var/solr')
$labDatos = @($labInfo.Mounts | Where-Object Destination -eq '/var/solr')
if ($prodDatos.Count -ne 1 -or $labDatos.Count -ne 1 -or
    $prodDatos[0].Source -eq $labDatos[0].Source) {
    throw 'No se pudo confirmar que los volúmenes de datos sean independientes'
}

$env:RI_SOLR_URL = 'http://127.0.0.1:8984/solr'
$env:RI_SOLR_LAB = '1'
$produccion = 'http://127.0.0.1:8983/solr/ri'
$evidencia = Join-Path $env:TEMP ('ri-lab-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $evidencia | Out-Null
Start-Transcript -Path (Join-Path $evidencia 'ejecucion.txt')

function Confirmar-DestinoLab {
    if ($env:RI_SOLR_LAB -ne '1' -or
        $env:RI_SOLR_URL -cnotin @('http://127.0.0.1:8984/solr','http://localhost:8984/solr')) {
        throw 'Destino de laboratorio inválido'
    }
}
function Consultar-Lab([string]$ruta) {
    Confirmar-DestinoLab
    Invoke-RestMethod "$env:RI_SOLR_URL/$ruta" -MaximumRedirection 0
}
function Guardar-Lab([string]$ruta, [string]$archivo) {
    $r = Consultar-Lab $ruta
    $r | ConvertTo-Json -Depth 80 | Set-Content -Encoding UTF8 (Join-Path $evidencia $archivo)
    $r
}
$prodAntes = (Invoke-RestMethod "$produccion/select?q=*%3A*&rows=0" -MaximumRedirection 0).response.numFound
if ($prodAntes -ne 62) { throw 'El recuento inicial de producción no coincide' }
```

En una instalación limpia, el comando de arranque es
`solr:10.0.0 solr-precreate ri /proyecto-config` con `configuracion_solr/`
montado en `/proyecto-config` y un volumen dedicado en `/var/solr`.
El laboratorio existente ya se preparó así. Al arrancar, Solr carga el
esquema, los recursos gestionados y el overlay desde la copia de `conf/`.

```powershell
$estado = Consultar-Lab 'admin/cores?action=STATUS&core=ri&indexInfo=false'
if (-not $estado.status.ri -or @($estado.initFailures.PSObject.Properties).Count) {
    throw 'Revisar el arranque de ri y los logs del laboratorio'
}
$cantidad = (Consultar-Lab 'ri/select?q=*%3A*&rows=0').response.numFound
if ($cantidad -ne 0) { throw 'La reconstrucción requiere un core vacío' }
& $py -X utf8 indexacion/configurar_esquema.py
if ($LASTEXITCODE -ne 0) { throw 'Falló la revisión del esquema' }
$copias = Guardar-Lab 'ri/schema/copyfields' 'copyfields.json'
$overlay = Guardar-Lab 'ri/config/overlay' 'overlay.json'
$stop = Guardar-Lab 'ri/schema/analysis/stopwords/es_proyecto' 'stopwords.json'
$sin = Guardar-Lab 'ri/schema/analysis/synonyms/es_proyecto' 'sinonimos.json'
$null = Guardar-Lab 'ri/analysis/field?analysis.fieldname=contenido&analysis.fieldvalue=Los%20M%C3%89TODOS%20y%20JavaScript&analysis.query=relleno' 'analisis.json'
if (@($copias.copyFields).Count -ne 3 -or @($stop.wordSet.managedList).Count -ne 147 -or
    @($sin.synonymMappings.managedMap.PSObject.Properties).Count -ne 65 -or
    -not $overlay.overlay.requestHandler.'/sugerencias' -or
    -not $overlay.overlay.requestHandler.'/ortografia') { throw 'La configuración del laboratorio difiere' }
```

El configurador de esquema sin `--aplicar` sirve de diagnóstico. Revisa que
`titulo` y `contenido` usen `text_es_proyecto`, que estén las tres copias del
[paquete P09-01](../configuracion_solr/README.md), los dos recursos gestionados
`es_proyecto`, y los handlers `/sugerencias` y `/ortografia`. Si falta algo,
detén la carga y compara archivos y logs.

El cliente HTTP de `analisis_es/solr_cliente.py` también atiende a
`indexacion/` y `validar_espanol_final.py`. El importador y el verificador PDF
tenían URLs fijas propias y ahora usan el mismo destino. Docker solo se usa
para crear cores experimentales en el flujo local de siempre. Para este
laboratorio, el nombre del contenedor se usa únicamente al consultar
Docker desde PowerShell. No ejecutes los scripts docentes con URL fija:
`kit/01_instalacion/scripts/verificar_solr.py`, los de `configuracion/`,
`vectores/` y `evaluacion/` en `kit/02_recuperacion_informacion/`, ni
los de `kit/03_recuperacion_web/solr/`.

Los originales editables están en `analisis_es/recursos/`:
`stopwords_es.txt`, `synonyms_es.txt` y `protwords_es.txt`. Para ensayar un
cambio intencional en una copia de laboratorio, revisa el plan de
`analisis_es/aplicar_en_ri.py`; con `--aplicar` sincroniza palabras vacías y
sinónimos, actualiza `text_es_proyecto` y recarga el core. Preserva
`text_es_ri` del kit como control. `indexacion/configurar_esquema.py` define
los campos y facetas y `analisis_es/configurar_sugerencias_ortografia.py
--core ri` revisa P05. El configset ya incorpora sus resultados. Los scripts
experimentales del kit y el configurador de sugerencias sin `--core ri`
usan flujos de prueba distintos de esta reconstrucción.

## 2. Cargar primero MDN y después PDF

Conserva juntos `corpus_solr.json`, `metadatos_crawler.json` y
`reporte_transformacion.json` del directorio de transformación aprobado.
El cargador verifica el hash del corpus y valida sus metadatos. En modo
laboratorio exige un core vacío durante el diagnóstico y justo antes de
enviar documentos. El piloto de tres documentos queda fuera de esta carga.
Al terminar deben quedar 60 documentos antes de pasar a PDF.

```powershell
$plan = & $py -X utf8 indexacion/indexar_corpus_mdn.py | Out-String
if ($LASTEXITCODE -ne 0) { throw 'Falló la simulación MDN' }
$plan | Set-Content -Encoding UTF8 (Join-Path $evidencia 'plan-mdn.json')
$planMDN = $plan | ConvertFrom-Json
if ($planMDN.estado -ne 'prueba_lista' -or $planMDN.bloqueos) { throw 'Revisar el plan MDN' }
if ((Read-Host "Revisa la configuración y escribe $lab para cargar MDN") -cne $lab) { throw 'Carga cancelada' }
Confirmar-DestinoLab
& $py -X utf8 indexacion/indexar_corpus_mdn.py --aplicar --confirmar 'INDEXAR 60 DOCUMENTOS EN ri'
if ($LASTEXITCODE -ne 0 -or (Consultar-Lab 'ri/select?q=*%3A*&rows=0').response.numFound -ne 60) {
    throw 'No se confirmó la carga de 60 MDN'
}
```

El importador extrae y transforma cada PDF a siete campos. El ID se deriva
del SHA-256 del PDF y los títulos y categorías se toman del manifiesto de
muestras. La simulación debe indicar `crear` en la primera carga. El
resultado `omitir` indica que ya existe un PDF equivalente.

```powershell
$muestras = Get-Content -Raw -Encoding UTF8 pdf_importacion/muestras/manifiesto_p07_01.json | ConvertFrom-Json
foreach ($m in $muestras) {
    $pdf = Join-Path 'pdf_importacion/muestras' $m.archivo
    if ((Get-FileHash -LiteralPath $pdf).Hash -ne $m.sha256_pdf) { throw "Cambió la muestra $pdf" }
    $sim = & $py -X utf8 -m pdf_importacion.indexar_pdf_solr $pdf --titulo $m.titulo --categoria $m.categoria | Out-String
    if ($LASTEXITCODE -ne 0) { throw "Falló la simulación de $pdf" }
    $sim
    if (($sim | ConvertFrom-Json).accion -ne 'crear') { throw "Revisar la simulación de $pdf" }
}
if ((Read-Host "Revisa las simulaciones y escribe $lab para cargar los PDF") -cne $lab) { throw 'Carga cancelada' }
foreach ($m in $muestras) {
    $pdf = Join-Path 'pdf_importacion/muestras' $m.archivo
    Confirmar-DestinoLab
    & $py -X utf8 -m pdf_importacion.indexar_pdf_solr $pdf --titulo $m.titulo --categoria $m.categoria --aplicar --confirmar 'INDEXAR PDF EN ri'
    if ($LASTEXITCODE -ne 0) { throw "Falló la carga de $pdf. Inspeccionar antes de reintentar." }
}
```

## 3. Construir diccionarios y comprobar

Con los 62 documentos confirmados, consulta el Suggester y registra su
respuesta antes y después de la construcción manual. El overlay define
`buildOnCommit=true`, por lo que los diccionarios pueden estar disponibles
antes de construirlos manualmente. La construcción tiene efectos de escritura
aunque la petición sea GET. `DirectSolrSpellChecker` lee
`contenido_ortografia` del índice y no requiere diccionario separado.

```powershell
& $py -X utf8 -m pdf_importacion.verificar_integracion --salida (Join-Path $evidencia 'corpus')
if ($LASTEXITCODE -ne 0) { throw 'Falló la verificación de los 62 documentos, facetas o PDF' }
& $py -X utf8 analisis_es/validar_espanol_final.py --core ri
if ($LASTEXITCODE -ne 0) { throw 'Falló la validación lingüística' }

# Escritura únicamente en 8984. Consultar-Lab valida ambos ajustes del destino.
$null = Guardar-Lab 'ri/sugerencias?suggest.q=prom' 'terminos-prom-antes.json'
$null = Guardar-Lab 'ri/sugerencias?suggest.buildAll=true' 'construccion.json'
$css = Guardar-Lab 'ri/sugerencias?suggest.q=css' 'titulos-css.json'
$prom = Guardar-Lab 'ri/sugerencias?suggest.q=prom' 'terminos-prom.json'
$spell = Guardar-Lab 'ri/ortografia?q=func%C3%ADon&spellcheck.q=func%C3%ADon' 'spellcheck.json'
$css.suggest.titulos_es.css
$prom.suggest.terminos_es.prom
$spell.spellcheck | ConvertTo-Json -Depth 15
$alternativas = @($spell.spellcheck.suggestions | Where-Object {
    $_.PSObject.Properties['suggestion']
} | ForEach-Object { $_.suggestion } | ForEach-Object { $_.word })
if ($prom.suggest.terminos_es.prom.numFound -lt 1) {
    $null = Guardar-Lab 'ri/terms?terms.fl=contenido_vocabulario&terms.prefix=prom' 'terminos-indexados-prom.json'
    $null = Guardar-Lab 'ri/select?q=contenido_vocabulario%3Aprom*&fl=id%2Ctitulo%2Ctipo_fuente&rows=62' 'documentos-prom.json'
}
docker --context desktop-linux logs $lab 2>&1 | Out-File -Encoding UTF8 (Join-Path $evidencia 'docker.log')
$prodDespues = (Invoke-RestMethod "$produccion/select?q=*%3A*&rows=0" -MaximumRedirection 0).response.numFound
$labDespues = (Consultar-Lab 'ri/select?q=*%3A*&rows=0').response.numFound
$comparacion = [pscustomobject]@{
    produccionAntes = $prodAntes
    produccionDespues = $prodDespues
    laboratorioDespues = $labDespues
    titulosCss = $css.suggest.titulos_es.css.numFound
    terminosProm = $prom.suggest.terminos_es.prom.numFound
    spellcheckFuncion = $spell.spellcheck.correctlySpelled -eq $false -and $alternativas -contains 'función'
}
$comparacion | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $evidencia 'comparacion.json')
$comparacion
"Evidencias: $evidencia"
Stop-Transcript
if ($prodAntes -ne 62 -or $prodDespues -ne 62 -or $labDespues -ne 62 -or
    $comparacion.titulosCss -lt 1 -or $comparacion.terminosProm -lt 1 -or
    -not $comparacion.spellcheckFuncion) { throw 'La verificación no está completa. Consulta las evidencias.' }
```

- Recuento y facetas: 62 documentos (60 `web`, 2 `pdf`; JavaScript 20,
  HTML 21, CSS 21). Cada consulta exclusiva del manifiesto PDF debe
  recuperar su propio ID y las dos simulaciones deben indicar `omitir`.
- Español: el ejemplo elimina «los» e «y», reduce «métodos» a `metod`,
  conserva `javascript` y expande «relleno» a `padding` y `rellen` en consulta.
  Revisa también los IDs que registra `validar_espanol_final.py`.
- P05: `titulos_es` debe responder a `css`, `terminos_es` a `prom`, y
  SpellCheck debe sugerir «función». Si el diccionario de términos está
  vacío tras generarlo, revisa el resultado de la construcción, los logs
  del laboratorio y los términos de `contenido_vocabulario` antes de dar
  P05 por verificado. Conserva el contenedor y las evidencias. Para salir del
  modo laboratorio, cierra esta sesión de PowerShell.

Los scripts docentes de `kit/` que contienen URLs fijas y
`analisis_es/capturar_solr_final.py` quedan fuera del flujo de laboratorio.
Ejecuta el validador lingüístico sin `--evidencia-final`. La creación de cores
experimentales vía Docker se reserva para el destino predeterminado.

## Resultados del 28 de noviembre de 2026

La reconstrucción independiente se completó con éxito. El laboratorio
`solr-ri-lab-7b65718c` (8984) arrancó desde `configuracion_solr/conf/` y cargó
60 MDN (20 JavaScript, 20 HTML y 20 CSS), un PDF HTML y un PDF CSS.
`pdf_importacion.verificar_integracion` finalizó con resultado **OK**. Las
facetas finales del laboratorio fueron JavaScript 20, HTML 21 y CSS 21,
con 60 documentos `web` y 2 `pdf`. SpellCheck sugirió «función» para «funcíon».

| Comprobación | Producción `solr-ri` (8983) | Laboratorio (8984) |
|---|---:|---:|
| Documentos totales | 62 | 62 |
| `titulos_es`, prefijo `css` | 5 | 5 |
| `terminos_es`, prefijo `prom` | 0 | 4 |
| Documentos para `contenido_vocabulario:prom*` | 3 | 3 |

En el laboratorio, `terminos_es` devolvió `promedio`, `promesa`, `promesas`
y `prompt` tanto antes como después de la construcción manual. La diferencia
con producción queda como incidencia abierta del estado o funcionamiento
efectivo del diccionario. La causa exacta sigue sin demostrarse y los
resultados no permiten concluir que `suggest.buildAll=true` la resolverá.
Durante la prueba se mantuvieron intactos el esquema y los documentos de
producción. [Evidencias P08-02](../indexacion/evidencias/p08-02/laboratorio_20261128_140652/).

## Cuándo reconstruir

| Cambio | Operación |
|---|---|
| Solo sinónimos de consulta o cadena de consulta | Actualizar y recargar la configuración. Verificar tokens e IDs sin reindexar. |
| Palabras vacías compartidas, términos protegidos o tokenización, plegado y stemming de índice | Reconstruir los 62 documentos, incluidos ambos PDF. Generar ambos diccionarios después de cargar. |
| Agregar o cambiar `copyField`, campos derivados o propiedades de indexación como `docValues` | Reconstruir los documentos afectados. Para los campos de este proyecto, usar un core nuevo y cargar MDN y PDF en orden. |
| Solo handler, opciones de consulta de SpellCheck o diccionario derivado ausente | Recargar la configuración cuando corresponda. Si cambió la configuración de construcción del Suggester o el diccionario está vacío, regenerarlo con el índice existente. |

Tras reiniciar, revisa sugerencias. `buildOnStartup=false` y
`terminos_es` carece de `storeDir` configurado, por lo que puede necesitar
otra construcción aunque el índice esté intacto. El cargador MDN rechaza
el core con 62 documentos y un PDF idéntico importado de nuevo se omite.
Para regenerar el análisis de todo el corpus, repite la guía con un
volumen nuevo y valida antes de cualquier cambio de servicio.

## Archivos para el ZIP

Conservar las rutas relativas desde `proyecto-final-solr/`:

- Esta guía, `configuracion_solr/` completo (el inventario exacto de `conf/`
  está en `SHA256SUMS`) y `docs/P00-03_contrato_solr_v1.2.md`.
- `analisis_es/` con módulos Python, CSV de validación y `recursos/`;
  `indexacion/` con módulos Python y README. Para reproducir el control
  desde el script, incluir el [configurador base del kit](../kit/02_recuperacion_informacion/configuracion/configurar_esquema.py).
- `crawler/{requirements.txt,transformar_corpus_mdn.py,limpiar_corpus_mdn.py,mdn_piloto.py}` y el directorio
  `data/mdn/transformacion/transformacion_20261126T061527349966Z_68284317199543fbb7b8f960224db1d0/`,
  con los tres JSON de carga indicados arriba y el informe de reproducibilidad.
- `pdf_importacion/` con módulos Python, requisitos, README, `muestras/` y
  `evidencias/p07-03/{html,css}.json`, que el verificador compara con la
  transformación actual.

El ZIP de reconstrucción prescinde de volúmenes Docker, índices, entornos
virtuales, credenciales y salidas temporales de los verificadores.
