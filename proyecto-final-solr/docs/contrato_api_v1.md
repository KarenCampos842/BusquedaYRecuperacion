# P00-04 · Contrato de API FastAPI – Angular (v1.0)

**Revisión:** Mauricio y Joseph
**URL base:** `/api/v1` (en local: `http://localhost:8000/api/v1`)  
**Formato:** Todo se envía y recibe en `JSON`, excepto la subida de PDF que envía un archivo (`multipart/form-data`).

---

## 1. Resumen de Endpoints

| Para qué sirve   | Método | Ruta                                 | Qué hace                                                                                   |
| :--------------- | :----- | :----------------------------------- | :----------------------------------------------------------------------------------------- |
| **Salud**        | `GET`  | `/api/v1/health`                     | Revisa si FastAPI y Solr (`core ri`) están encendidos.                                     |
| **Buscar**       | `GET`  | `/api/v1/search`                     | Busca documentos, ordena por relevancia, filtra por facetas, pagina y devuelve *snippets*. |
| **Sugerir**      | `GET`  | `/api/v1/suggest`                    | Da sugerencias mientras el usuario escribe en el buscador.                                 |
| **Corregir**     | `GET`  | `/api/v1/spellcheck`                 | Sugiere correcciones si el usuario escribió mal una palabra (*¿Quisiste decir...?*).       |
| **Relacionados** | `GET`  | `/api/v1/documents/{doc_id}/related` | Muestra documentos parecidos al que el usuario está viendo.                                |
| **Importar PDF** | `POST` | `/api/v1/documents/pdf`              | Recibe un archivo `.pdf` para extraer su texto y guardarlo en Solr.                        |

---

## 2. Detalle de cada Endpoint

### 2.1. Salud (`GET /api/v1/health`)
Sirve para comprobar que el backend y Solr están funcionando antes de buscar.

* **Respuesta `200 OK` (todo bien):**
```json
{
  "status": "ok",
  "solr": "connected",
  "core": "ri"
}
```
* **Respuesta `503` (si Solr está apagado):**
```json
{
  "error": {
    "code": "SOLR_UNAVAILABLE",
    "message": "No fue posible conectar con Apache Solr.",
    "details": null
  }
}
```

---

### 2.2. Buscar (`GET /api/v1/search`)
Es el endpoint principal. Busca en `titulo` (con más peso) y `contenido`, acepta operadores booleanos (`AND`, `OR`, `NOT`), aplica filtros y devuelve resultados paginados con *snippets*.

* **Qué se envía en la URL (parámetros):**
  * `q` **(obligatorio):** Lo que escribió el usuario (entre 1 y 200 caracteres).
  * `categoria` *(opcional)*: Filtrar por tema (`JavaScript`, `HTML`, `CSS`, `General`). Si el usuario marca varios, se repite en la URL: `?categoria=JavaScript&categoria=HTML`.
  * `tipo_fuente` *(opcional)*: Filtrar por origen (`web` o `pdf`).
  * `page` *(opcional, por defecto `1`)*: Qué página de resultados quiere ver. *(El tamaño de página está **hardcodeado a 10 resultados** en el backend para que siempre sea fijo).*

* **Estructura (Schema) de la respuesta `200 OK`:**
```typescript
{
  query: string,               // Lo que buscó el usuario
  total: int,                  // Total de documentos encontrados
  page: int,                   // Página actual
  page_size: int,              // Cuántos resultados caben por página
  results: [                   // Lista de resultados (hasta page_size elementos)
    {
      id: string,              // URL en web, o "pdf:<hash>" en PDF
      titulo: string,          // Título del artículo o PDF
      url: string | null,      // Enlace original (null si es PDF local)
      categoria: string,       // "JavaScript", "HTML", "CSS" o "General"
      tipo_fuente: string,     // "web" o "pdf"
      fuente: string,          // Ej. "MDN Web Docs" o "PDF local"
      score: float,            // Puntuación de relevancia
      snippet: string          // Fragmento con <em>...</em> resaltado ("" si no hay)
    }
  ],
  facets: {                    // Conteo dinámico para los filtros laterales
    categoria: [{ value: string, count: int }],
    tipo_fuente: [{ value: string, count: int }] //web o pdf
  }
}
```

* **Ejemplo completo `200 OK`** (`GET /api/v1/search?q=promesas&page=1&page_size=3`):
```json
{
  "query": "promesas",
  "total": 8,
  "page": 1,
  "page_size": 3,  //aqui el ejemplo es con 3
  "results": [
    {
      "id": "https://developer.mozilla.org/es/docs/Web/JavaScript/Guide/Using_promises",
      "titulo": "Usar promesas - JavaScript | MDN",
      "url": "https://developer.mozilla.org/es/docs/Web/JavaScript/Guide/Using_promises",
      "categoria": "JavaScript",
      "tipo_fuente": "web",
      "fuente": "MDN Web Docs",
      "score": 5.42,
      "snippet": "...una <em>promesa</em> es un objeto que representa la terminación o el fracaso de una operación asíncrona..."
    },
    {
      "id": "https://developer.mozilla.org/es/docs/Web/JavaScript/Reference/Global_Objects/Promise",
      "titulo": "Promise - JavaScript | MDN",
      "url": "https://developer.mozilla.org/es/docs/Web/JavaScript/Reference/Global_Objects/Promise",
      "categoria": "JavaScript",
      "tipo_fuente": "web",
      "fuente": "MDN Web Docs",
      "score": 4.91,
      "snippet": "...el objeto <em>Promise</em> permite asociar manejadores con el valor eventual de éxito o fracaso..."
    },
    {
      "id": "pdf:a3f9c1e2b4d0",
      "titulo": "Guia_Asincronia_JS",
      "url": null,
      "categoria": "JavaScript",
      "tipo_fuente": "pdf",
      "fuente": "PDF local",
      "score": 3.75,
      "snippet": "...encadenamiento de <em>promesas</em> y manejo de errores con async/await..."
    }
  ],
  "facets": {
    "categoria": [
      { "value": "JavaScript", "count": 7 },
      { "value": "HTML", "count": 1 }
    ],
    "tipo_fuente": [
      { "value": "web", "count": 7 },
      { "value": "pdf", "count": 1 }
    ]
  }
}
```

---

### 2.3. Sugerir / Autocompletado (`GET /api/v1/suggest`)
Devuelve sugerencias rápidas mientras el usuario va escribiendo.

* **Qué se envía en la URL:**
  * `q` **(obligatorio):** Lo que lleva escrito el usuario (mínimo 3 letras).
  * `limit` *(opcional, por defecto `5`, máximo `8`)*: Cuántas sugerencias devolver.

* **Respuesta `200 OK`:**
```json
{
  "query": "prom",
  "suggestions": [
    "promesas",
    "promesa en javascript",
    "promise.all"
  ]
}
```

---

### 2.4. Corregir (`GET /api/v1/spellcheck`)
Revisa si la palabra tiene errores de dedo y sugiere la forma correcta.

* **Qué se envía en la URL:**
  * `q` **(obligatorio):** La consulta original (mínimo 3 letras).

* **Respuesta `200 OK`:**
```json
{
  "query": "javasript",
  "has_correction": true,
  "suggested_query": "javascript",
  "alternatives": ["javascript"]
}
```

---

### 2.5. Documentos Relacionados (`GET /api/v1/documents/{doc_id}/related`)
Devuelve otros documentos parecidos al que el usuario eligió.

* **Qué se envía en la ruta:**
  * `doc_id` **(obligatorio):** Es el `id` del documento base. Como el `id` puede ser una URL (con `https://` y diagonales `/`), Angular debe codificarlo con `encodeURIComponent(doc.id)` antes de meterlo en la ruta para que no rompa la dirección.
* **Qué se envía en la URL (query):**
  * `limit` *(opcional, por defecto `5`, máximo `10`)*: Cuántos documentos relacionados devolver.

* **Respuesta `200 OK`:**
```json
{
  "source_id": "https://developer.mozilla.org/es/docs/Web/JavaScript/Guide/Using_promises",
  "related": [
    {
      "id": "https://developer.mozilla.org/es/docs/Web/JavaScript/Reference/Global_Objects/Promise",
      "titulo": "Promise - JavaScript | MDN",
      "url": "https://developer.mozilla.org/es/docs/Web/JavaScript/Reference/Global_Objects/Promise",
      "categoria": "JavaScript",
      "tipo_fuente": "web",
      "fuente": "MDN Web Docs",
      "score": 3.45
    }
  ]
}
```

---

### 2.6. Importar PDF (`POST /api/v1/documents/pdf`)
Recibe un archivo `.pdf` desde Angular para extraer su texto e indexarlo en Solr.
`POST /api/v1/documents/upload-pdf` es un alias con el mismo contrato.

* **Qué se envía (como formulario de archivo `multipart/form-data`):**
  * `file` **(obligatorio):** El archivo `.pdf` (máximo 10 MB).
  * `titulo` *(opcional)*: Título personalizado; si no se envía, se usa el nombre del archivo.
  * `categoria` *(opcional, por defecto `"General"`)*: `JavaScript`, `HTML`, `CSS` o `General`.

* **Respuesta `201 Created`** para un alta verificada o una reimportación idéntica. El ID es `pdf:` seguido del SHA-256 completo de los bytes del archivo.
```json
{
  "status": "indexed",
  "document": {
    "id": "pdf:768847d403914513d6ac0ed74bd697e5dc634eef4e2f0bf11a78ef4c2c7af9e1",
    "titulo": "guia formularios html",
    "categoria": "HTML",
    "tipo_fuente": "pdf",
    "fuente": "PDF local"
  }
}
```

---

## 3. Formato Estándar de Errores

Si algo sale mal, FastAPI siempre responde con esta misma estructura para que Angular pueda mostrar un mensaje claro al usuario:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "El parámetro 'q' es obligatorio y debe tener al menos 1 carácter.",
    "details": null
  }
}
```

| Código HTTP | `error.code` | Cuándo ocurre |
| :--- | :--- | :--- |
| `400` | `INVALID_QUERY` | Parámetro inválido o archivo PDF corrupto/vacío. |
| `404` | `NOT_FOUND` | El `doc_id` pedido en `/related` no existe en Solr. |
| `409` | `PDF_ID_CONFLICT` | El ID ya está ocupado y no se puede confirmar una reimportación idéntica. |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | Se intentó subir un archivo que no es `.pdf`. |
| `422` | `VALIDATION_ERROR` | Faltó un dato obligatorio o se envió con formato incorrecto. |
| `503` | `SOLR_UNAVAILABLE` | Apache Solr no responde correctamente o no se pueden verificar las condiciones de seguridad de la importación. |
