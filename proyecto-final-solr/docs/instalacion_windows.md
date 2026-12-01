# Instalar el buscador en Windows

Cada integrante y el profesor necesitan una copia del repositorio que incluya esta guía, Docker Desktop con contenedores Linux, Python 3.14 x64 y Node.js 24.x con npm. El procedimiento usa Solr `10.0.0`, Python `3.14.0` y Node.js `24.11.1` con npm `11.6.2`. La primera instalación descarga la imagen y las dependencias. Los 60 artículos MDN ya están en Git. [Solr en Docker](https://solr.apache.org/guide/solr/10_0/deployment-guide/solr-in-docker.html) · [Compatibilidad de Angular](https://angular.dev/reference/versions)

## 1. Crear un Solr independiente

Abre PowerShell en la raíz de tu copia. Usa un puerto local libre distinto de `8983`. El ejemplo usa `8985`. Si está ocupado, elige otro, como `18985`. El nombre nuevo del contenedor y su volumen se imprimen al crearlos. Guárdalos junto con el puerto para futuras sesiones.

```powershell
Set-Location proyecto-final-solr
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$motor = docker --context desktop-linux info --format '{{.OSType}}'
if ($LASTEXITCODE -ne 0 -or $motor -ne 'linux') { throw 'Inicia Docker Desktop con el motor Linux' }

$puerto = 8985
if ($puerto -eq 8983 -or $puerto -lt 1 -or $puerto -gt 65535) {
    throw 'Elige un puerto local válido distinto de 8983'
}
if (Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue) {
    throw "El puerto $puerto ya está en uso. Elige otro."
}

$config = (Resolve-Path configuracion_solr).Path
Get-Content -LiteralPath (Join-Path $config 'SHA256SUMS') | ForEach-Object {
    $sha, $ruta = $_ -split '  ', 2
    if ((Get-FileHash -LiteralPath (Join-Path $config $ruta) -Algorithm SHA256).Hash -ne $sha) {
        throw "SHA-256 distinto para $ruta"
    }
}

$contenedor = "solr-ri-instalacion-$([guid]::NewGuid().ToString('N'))"
$volumen = "$contenedor-datos"
docker --context desktop-linux run --detach --name $contenedor `
    --publish "127.0.0.1:${puerto}:8983" `
    --mount "type=volume,source=$volumen,target=/var/solr" `
    --mount "type=bind,source=$config,target=/proyecto-config,readonly" `
    solr:10.0.0 solr-precreate ri /proyecto-config
if ($LASTEXITCODE -ne 0) { throw 'Docker no pudo iniciar el nuevo contenedor' }

"Contenedor $contenedor | Volumen $volumen | Puerto $puerto"
docker --context desktop-linux port $contenedor 8983/tcp
docker --context desktop-linux inspect --format '{{range .Mounts}}{{println .Name .Destination .RW}}{{end}}' $contenedor

$env:RI_SOLR_LAB = '1'
$env:RI_SOLR_URL = "http://127.0.0.1:$puerto/solr"
```

Comprueba que Docker muestre el puerto elegido en `127.0.0.1`, el volumen nuevo en `/var/solr` y el montaje de solo lectura en `/proyecto-config`. `solr-precreate` instala el core `ri` con el esquema, los recursos de español y los handlers versionados. [Configset del proyecto](../configuracion_solr/README.md)

Las variables `RI_SOLR_LAB` y `RI_SOLR_URL` se leen del entorno del proceso. En laboratorio la URL debe usar HTTP, `127.0.0.1` o `localhost`, un puerto explícito distinto de `8983` y la ruta base `/solr`. Antes de cargar, verifica que el puerto corresponde a tu contenedor y volumen nuevos. Ejecuta la carga con un solo escritor.

## 2. Instalar Python y comprobar el core

Continúa en la misma terminal. El [archivo de dependencias fijadas](../requirements-windows.lock.txt) incluye FastAPI, el cargador MDN, el importador PDF y las pruebas para Windows x64.

```powershell
py -3.14 -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el entorno Python' }
$python = (Resolve-Path .venv/Scripts/python.exe).Path
& $python -m pip install -r requirements-windows.lock.txt
if ($LASTEXITCODE -ne 0) { throw 'Falló la instalación de Python' }
& $python -m pip check
if ($LASTEXITCODE -ne 0) { throw 'Hay dependencias incompatibles' }

& $python -X utf8 kit/01_instalacion/scripts/verificar_solr.py
if ($LASTEXITCODE -ne 0) { throw "Espera a que arranque Solr o revisa docker --context desktop-linux logs $contenedor" }

function Leer-Json([string]$url) {
    $json = curl.exe --noproxy '*' --fail --silent --show-error --max-time 20 $url
    if ($LASTEXITCODE -ne 0) { throw "Falló GET $url" }
    ($json -join "`n") | ConvertFrom-Json
}

$core = "$env:RI_SOLR_URL/ri"
$recuento = "$core/select?q=*%3A*&rows=0&wt=json"
if ((Leer-Json $recuento).response.numFound -ne 0) { throw 'Se esperaba un core vacío' }
if ((Leer-Json "$core/schema/fields/titulo").field.type -ne 'text_es_proyecto') {
    throw 'Revisa el esquema cargado'
}
$handlers = (Leer-Json "$core/config/overlay").overlay.requestHandler
if (-not $handlers.'/sugerencias' -or -not $handlers.'/ortografia') {
    throw 'Faltan los handlers del proyecto'
}
```

## 3. Cargar el corpus aprobado

El cargador verifica el hash del corpus, sus metadatos y el esquema. En laboratorio exige un core vacío y comprueba los 60 documentos después del commit. Primero ejecuta la simulación en la misma terminal.

```powershell
$plan = & $python -X utf8 indexacion/indexar_corpus_mdn.py
if ($LASTEXITCODE -ne 0) { throw 'Falló la simulación MDN' }
$plan = ($plan -join "`n") | ConvertFrom-Json
if ($plan.estado -ne 'prueba_lista' -or $plan.bloqueos -or $plan.plan.Count -ne 60) {
    throw 'Revisa el plan y sus bloqueos antes de cargar'
}

& $python -X utf8 indexacion/indexar_corpus_mdn.py --aplicar --confirmar 'INDEXAR 60 DOCUMENTOS EN ri'
if ($LASTEXITCODE -ne 0) { throw 'Consulta las evidencias de la carga antes de volver a ejecutarla' }
if ((Leer-Json $recuento).response.numFound -ne 60) { throw 'Se esperaban 60 documentos' }
```

El cargador imprime la ruta de las evidencias bajo `indexacion/evidencias/p02-11/`. En sesiones posteriores puedes arrancar tu contenedor por su nombre con `docker --context desktop-linux start <nombre>` y comprobar el recuento. La carga corresponde al primer arranque sobre un core vacío.

## 4. Ejecutar FastAPI y Angular

Abre otra terminal en `proyecto-final-solr` para FastAPI. Selecciona el puerto de Solr del paso 1. La URL del backend debe coincidir con la del cargador.

```powershell
$puerto = 8985
$env:RI_SOLR_LAB = '1'
$env:RI_SOLR_URL = "http://127.0.0.1:$puerto/solr"
$env:SOLR_BASE_URL = $env:RI_SOLR_URL
$env:SOLR_CORE = 'ri'
.\.venv\Scripts\python.exe -X utf8 -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Abre una tercera terminal en `proyecto-final-solr` para Angular. Su proxy de desarrollo envía `/api` a FastAPI en `127.0.0.1:8000`.

```powershell
Set-Location Sistema_Busqueda
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Falló npm ci' }
npm.cmd start -- --host 127.0.0.1 --port 4200
```

Visita `http://127.0.0.1:4200/` y busca `promesas`. Comprueba que la interfaz indique conexión al backend. Swagger está en `http://127.0.0.1:8000/docs`. La importación de un PDF nuevo desde Angular es opcional y aumenta el recuento total.

## 5. Verificar la instalación

Ejecuta estos comandos en la primera terminal, donde siguen definidos `Leer-Json`, `$core` y `$recuento`.

```powershell
(Leer-Json $recuento).response.numFound
(Leer-Json "$core/select?q=tipo_fuente%3Aweb&rows=0").response.numFound
(Leer-Json "$core/sugerencias?suggest.q=prom&suggest.count=10").suggest.terminos_es.prom.suggestions
(Leer-Json "$core/ortografia?q=func%C3%ADon&json.nl=map").spellcheck | ConvertTo-Json -Depth 8
(Leer-Json "$core/select?q=promesas&defType=edismax&qf=titulo%5E4%20contenido&rows=3&fl=id%2Ctitulo").response

$api = 'http://127.0.0.1:8000/api/v1'
Leer-Json "$api/health"
Leer-Json "$api/suggest?q=prom&limit=5"
Leer-Json "$api/spellcheck?q=func%C3%ADon"
(Leer-Json "$api/search?q=promesas").total
Leer-Json 'http://127.0.0.1:4200/api/v1/health'
```

Antes de importar PDF, los dos recuentos deben dar 60. El autocompletado debe devolver términos como `promesa` y `promesas`, el corrector debe sugerir «función» y la búsqueda debe devolver resultados. Las dos consultas de salud deben indicar `status=ok`, `solr=connected` y `core=ri`.

Para ejecutar la verificación automatizada desde `proyecto-final-solr`:

```powershell
.\.venv\Scripts\python.exe -X utf8 -m pytest -q backend analisis_es indexacion pdf_importacion crawler
Set-Location Sistema_Busqueda
npm.cmd run build
```
