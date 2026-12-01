"""Aplicación FastAPI para el sistema de búsqueda y recuperación en español."""
from __future__ import annotations

from pathlib import Path
import sys
import tempfile
from typing import Annotated

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

# Agrega la carpeta raiz del proyecto al path para poder importar pdf_importacion
ROOT_PROYECTO = Path(__file__).resolve().parents[1]
if str(ROOT_PROYECTO) not in sys.path:
    sys.path.insert(0, str(ROOT_PROYECTO))

# Importa el conversor de PDF (noqa evita alerta del linter por importar despues de sys.path)
from pdf_importacion.documento_solr import ErrorDocumentoPDF, convertir_pdf_a_documento  # noqa: E402
from pdf_importacion.indexar_pdf_solr import ConflictoPDF  # noqa: E402

from config import settings  # noqa: E402
from schemas import (  # noqa: E402
    ErrorDetail,
    ErrorResponse,
    HealthResponse,
    PdfUploadDocument,
    PdfUploadResponse,
    RelatedResponse,
    SearchResponse,
    SpellcheckResponse,
    SuggestResponse,
)
from solr_client import DocumentNotFoundError, SolrClient, SolrUnavailableError  # noqa: E402


app = FastAPI(
    title=settings.app_title,
    version=settings.app_version,
)

# Permite que Angular en localhost:4200 haga peticiones a esta API
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Devuelve una instancia nueva del cliente Solr para cada peticion
def get_solr_client() -> SolrClient:
    return SolrClient()


# --- Manejadores globales de error según contrato P00-04 ---


@app.exception_handler(SolrUnavailableError)
async def handle_solr_unavailable(_: Request, exc: SolrUnavailableError) -> JSONResponse:
    body = ErrorResponse(
        error=ErrorDetail(
            code="SOLR_UNAVAILABLE",
            message="No fue posible conectar con Apache Solr.",
            details=str(exc),
        )
    )
    return JSONResponse(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content=body.model_dump())


@app.exception_handler(DocumentNotFoundError)
async def handle_doc_not_found(_: Request, exc: DocumentNotFoundError) -> JSONResponse:
    body = ErrorResponse(
        error=ErrorDetail(
            code="NOT_FOUND",
            message=str(exc),
            details=None,
        )
    )
    return JSONResponse(status_code=status.HTTP_404_NOT_FOUND, content=body.model_dump())


@app.exception_handler(RequestValidationError)
async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    body = ErrorResponse(
        error=ErrorDetail(
            code="VALIDATION_ERROR",
            message="Faltó un dato obligatorio o se envió con formato incorrecto.",
            details=jsonable_encoder(exc.errors(), custom_encoder={ValueError: str}),
        )
    )
    return JSONResponse(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, content=body.model_dump())


@app.exception_handler(HTTPException)
async def handle_http_exception(_: Request, exc: HTTPException) -> JSONResponse:
    if isinstance(exc.detail, dict) and "code" in exc.detail:
        detail = ErrorDetail(**exc.detail)
    else:
        detail = ErrorDetail(code="INVALID_QUERY", message=str(exc.detail), details=None)
    return JSONResponse(status_code=exc.status_code, content=ErrorResponse(error=detail).model_dump())


# --- Endpoints /api/v1 ---


# Endpoint de salud: comprueba que FastAPI y Solr estan conectados
@app.get("/api/v1/health", response_model=HealthResponse, tags=["Salud"])
async def health_check(solr: Annotated[SolrClient, Depends(get_solr_client)]) -> HealthResponse:
    return await solr.health()


# Endpoint principal de busqueda: valida q y delega la consulta a Solr
@app.get("/api/v1/search", response_model=SearchResponse, tags=["Búsqueda"])
async def search_documents(
    solr: Annotated[SolrClient, Depends(get_solr_client)],
    q: Annotated[str, Query(min_length=1, max_length=200, description="Consulta del usuario")],
    categoria: Annotated[list[str] | None, Query(description="Filtro por categoría")] = None,
    tipo_fuente: Annotated[str | None, Query(pattern="^(web|pdf)$", description="Filtro por origen")] = None,
    page: Annotated[int, Query(ge=1, description="Página de resultados")] = 1,
) -> SearchResponse:
    if not q.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_QUERY", "message": "El parámetro 'q' no puede estar vacío.", "details": None},
        )
    return await solr.search(q=q, categorias=categoria, tipo_fuente=tipo_fuente, page=page)


# Endpoint de autocompletado: exige minimo 3 letras y devuelve hasta 8 sugerencias
@app.get("/api/v1/suggest", response_model=SuggestResponse, tags=["Sugerencias"])
async def suggest_terms(
    solr: Annotated[SolrClient, Depends(get_solr_client)],
    q: Annotated[str, Query(min_length=3, max_length=100, description="Prefijo de búsqueda")],
    limit: Annotated[int, Query(ge=1, le=8, description="Máximo de sugerencias")] = 5,
) -> SuggestResponse:
    return await solr.suggest(q=q, limit=limit)


# Endpoint de ortografia: revisa si la consulta tiene errores de dedo
@app.get("/api/v1/spellcheck", response_model=SpellcheckResponse, tags=["Ortografía"])
async def spellcheck_query(
    solr: Annotated[SolrClient, Depends(get_solr_client)],
    q: Annotated[str, Query(min_length=3, max_length=200, description="Consulta a revisar")],
) -> SpellcheckResponse:
    return await solr.spellcheck(q=q)


# Endpoint de recomendacion: busca documentos similares usando MoreLikeThis
@app.get("/api/v1/documents/{doc_id:path}/related", response_model=RelatedResponse, tags=["Recomendación"])
async def related_documents(
    doc_id: str,
    solr: Annotated[SolrClient, Depends(get_solr_client)],
    limit: Annotated[int, Query(ge=1, le=10, description="Máximo de documentos relacionados")] = 5,
) -> RelatedResponse:
    return await solr.related(doc_id=doc_id, limit=limit)


# Ambas rutas conservan el mismo contrato de importación.
@app.post(
    "/api/v1/documents/upload-pdf",
    response_model=PdfUploadResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Importación PDF"],
)
@app.post(
    "/api/v1/documents/pdf",
    response_model=PdfUploadResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Importación PDF"],
)
async def upload_pdf(
    solr: Annotated[SolrClient, Depends(get_solr_client)],
    file: UploadFile = File(...),
    titulo: str | None = Form(default=None),
    categoria: str = Form(default="General"),
) -> PdfUploadResponse:
    nombre = file.filename or ""
    if not nombre.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail={
                "code": "UNSUPPORTED_MEDIA_TYPE",
                "message": "Solo se permiten archivos con extensión .pdf.",
                "details": {"filename": nombre},
            },
        )

    contenido_bytes = await file.read()
    if not contenido_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_QUERY", "message": "El archivo PDF está vacío.", "details": None},
        )
    if len(contenido_bytes) > settings.max_pdf_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_QUERY",
                "message": "El archivo PDF excede el límite máximo de 10 MB.",
                "details": {"size_bytes": len(contenido_bytes)},
            },
        )

    try:
        with tempfile.TemporaryDirectory() as temp_dir:
            ruta_pdf = Path(temp_dir) / "documento.pdf"
            ruta_pdf.write_bytes(contenido_bytes)
            doc_solr = await run_in_threadpool(
                convertir_pdf_a_documento,
                ruta_pdf,
                titulo=(titulo or "").strip() or None,
                categoria=categoria,
                nombre_archivo=nombre,
            )
        creado = await solr.index_document(doc_solr)
    except ErrorDocumentoPDF as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_QUERY", "message": f"No se pudo procesar el PDF: {exc}", "details": None},
        ) from exc
    except ConflictoPDF as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "PDF_ID_CONFLICT", "message": str(exc), "details": None},
        ) from exc

    return PdfUploadResponse(
        status="indexed",
        created=creado,
        document=PdfUploadDocument(
            id=doc_solr["id"],
            titulo=doc_solr["titulo"],
            categoria=doc_solr["categoria"],
            tipo_fuente="pdf",
            fuente=doc_solr.get("fuente", "PDF local"),
        ),
    )
