# P09-02 · Arquitectura Solr – FastAPI – Angular

Este documento describe la arquitectura del sistema de búsqueda y recuperación en español, la responsabilidad de cada archivo del backend y cómo ejecutarlo tanto en **Windows** como en **Linux**.

---

## 1. Diagrama de Arquitectura

```mermaid
flowchart LR
    A["Frontend Angular<br/>(Puerto 4200)"] -->|"/api/v1/search<br/>/api/v1/suggest<br/>/api/v1/spellcheck<br/>/api/v1/documents/pdf"| B["Backend FastAPI<br/>(Puerto 8000)"]
    B -->|"JSON limpio + Snippets + Facetas"| A

    B -->|"/solr/ri/select (eDisMax + Facetas + HL)<br/>/solr/ri/sugerencias<br/>/solr/ri/ortografia<br/>/solr/ri/update"| C["Apache Solr 10<br/>Core: ri (Puerto 8983)"]
    C -->|"Documentos + Scores + Highlighting"| B
```

---

## 2. Responsabilidad de cada archivo (`proyecto-final-solr/backend/`)

| Archivo | Qué hace exactamente |
| :--- | :--- |
| **`config.py`** | Centraliza la configuración del servidor usando variables de entorno (`.env`): URL de Solr, nombre del core (`ri`), timeout, pesos de relevancia `eDisMax` (`titulo^4 contenido^1`), tamaño fijo de página (`10`), límite de PDF (`10 MB`) y permisos CORS para Angular. |
| **`schemas.py`** | Define los modelos Pydantic (moldes de datos) que validan todas las respuestas de la API según el contrato `P00-04` (`SearchResponse`, `SuggestResponse`, `SpellcheckResponse`, `RelatedResponse`, `PdfUploadResponse` y `ErrorResponse`). |
| **`solr_client.py`** | Es el cliente HTTP asíncrono (`httpx`) que se comunica con Apache Solr. Construye las consultas `eDisMax`, sanea operadores booleanos (`AND`, `OR`, `NOT`), aplica filtros de facetas (`fq`), extrae *snippets*, combina sugerencias de `terminos_es` y `titulos_es`, consulta ortografía, busca relacionados (*MoreLikeThis*) y delega la importación al indexador protegido de PDF. |
| **`main.py`** | Expone la API REST en FastAPI bajo `/api/v1`, configura CORS, centraliza el manejo uniforme de errores (`400`, `404`, `409`, `415`, `422`, `503`) y conecta las rutas con `SolrClient` y con el extractor de PDF (`pdf_importacion`). |
| **`test_backend.py`** | Usa `pytest` y `TestClient` con dobles de prueba. Las pruebas de importación ejecutan el indexador y simulan el transporte a Solr. |
| **`requirements.txt`** | Lista las dependencias necesarias (`fastapi`, `uvicorn`, `httpx`, `pydantic-settings`, `python-multipart`, `pypdf`, `pytest`). |

---

## 3. Ejecución Local

> **Requisito previo:** Tener encendido **Apache Solr 10** con el core `ri` configurado e indexado. El destino predeterminado es `http://localhost:8983/solr`. Para una instancia aislada con el sistema completo, sigue la [guía de instalación en Windows](../docs/instalacion_windows.md).

La importación HTTP de PDF requiere `RI_SOLR_LAB=1`, `SOLR_CORE=ri` y que `SOLR_BASE_URL` y `RI_SOLR_URL` coincidan. En modo laboratorio, FastAPI exige también para las lecturas una URL HTTP con `localhost` o `127.0.0.1`, un puerto explícito distinto de `8983` y la ruta base `/solr`. El destino predeterminado `http://localhost:8983/solr` se rechaza con `503 SOLR_UNAVAILABLE` en ambas rutas de importación HTTP. `RI_SOLR_URL` y `RI_SOLR_LAB` se leen del entorno del proceso. La importación requiere el esquema del proyecto, los 60 documentos MDN aprobados y el registro de actualizaciones de Solr. El importador compartido usa un timeout de 20 segundos por petición a Solr.

Ambas rutas, `POST /api/v1/documents/pdf` y `POST /api/v1/documents/upload-pdf`,
mantienen HTTP 201 y los campos `status: "indexed"` y `document` en respuestas
exitosas. El campo booleano `created` indica si la solicitud creó un registro.
Es `false` si el PDF idéntico ya existía, incluso si la solicitud tuvo que
confirmar un alta pendiente. Un conflicto sigue devolviendo HTTP 409 con
`PDF_ID_CONFLICT`.

### En Windows (PowerShell)
```powershell
cd proyecto-final-solr\backend

# 1. Crear entorno virtual e instalar dependencias (solo la primera vez)
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Levantar el servidor FastAPI
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000
```

### En Linux (Bash)
```bash
cd proyecto-final-solr/backend

# 1. Crear entorno virtual e instalar dependencias (solo la primera vez)
uv venv .venv
uv pip install --python .venv/bin/python -r requirements.txt

# 2. Levantar el servidor FastAPI
.venv/bin/uvicorn main:app --reload --port 8000
```

Una vez encendido:
* **Documentación interactiva (Swagger):** `http://127.0.0.1:8000/docs`
* **Verificación de salud:** `GET http://127.0.0.1:8000/api/v1/health`

---

## 4. Ejecución de Pruebas Automatizadas

### En Windows (PowerShell)
```powershell
cd proyecto-final-solr\backend
.\.venv\Scripts\pytest.exe -v
```

### En Linux (Bash)
```bash
cd proyecto-final-solr/backend
.venv/bin/pytest -v
```
