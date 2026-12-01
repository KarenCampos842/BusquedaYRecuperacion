"""Modelos Pydantic alineados con el contrato FastAPI - Angular (v1.0)."""
from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


# --- Bloque de errores: define la estructura uniforme para respuestas 4xx y 5xx ---

# Define el detalle interno del error (codigo, mensaje y datos extra)
class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Any = None


# Envuelve el detalle del error para devolver siempre {"error": ...}
class ErrorResponse(BaseModel):
    error: ErrorDetail


# --- Bloque de salud: verifica conexion entre FastAPI y Solr ---

# Define la respuesta del endpoint /health
class HealthResponse(BaseModel):
    status: str = "ok"
    solr: str = "connected"
    core: str


# --- Bloque de busqueda: agrupa resultados, facetas y paginacion ---

# Define cada documento dentro de la lista de resultados de busqueda
class SearchResultItem(BaseModel):
    id: str
    titulo: str
    url: str | None = None
    categoria: str
    tipo_fuente: str
    fuente: str
    score: float
    snippet: str = ""


# Define cada opcion de filtro lateral con su conteo de documentos
class FacetItem(BaseModel):
    value: str
    count: int


# Agrupa las facetas de categoria y tipo_fuente en la respuesta
class SearchFacets(BaseModel):
    categoria: list[FacetItem] = Field(default_factory=list)
    tipo_fuente: list[FacetItem] = Field(default_factory=list)


# Define la respuesta completa del endpoint /search
class SearchResponse(BaseModel):
    query: str
    total: int
    page: int
    page_size: int
    results: list[SearchResultItem]
    facets: SearchFacets


# --- Bloque de sugerencias y ortografia: autocompletado y correccion ---

# Define la lista de sugerencias devuelta por /suggest
class SuggestResponse(BaseModel):
    query: str
    suggestions: list[str]


# Define el resultado de correccion ortografica devuelto por /spellcheck
class SpellcheckResponse(BaseModel):
    query: str
    has_correction: bool
    suggested_query: str | None = None
    alternatives: list[str] = Field(default_factory=list)


# --- Bloque de recomendacion: documentos similares por MoreLikeThis ---

# Define cada documento recomendado dentro de /related
class RelatedItem(BaseModel):
    id: str
    titulo: str
    url: str | None = None
    categoria: str
    tipo_fuente: str
    fuente: str
    score: float


# Define la respuesta completa del endpoint /documents/{doc_id}/related
class RelatedResponse(BaseModel):
    source_id: str
    related: list[RelatedItem]


# --- Bloque de importacion PDF: respuesta al subir e indexar un archivo ---

# Define los datos del documento PDF disponible en Solr
class PdfUploadDocument(BaseModel):
    id: str
    titulo: str
    categoria: str
    tipo_fuente: str = "pdf"
    fuente: str = "PDF local"


# Define la respuesta de exito (201) al subir un PDF
class PdfUploadResponse(BaseModel):
    status: str = "indexed"
    created: bool
    document: PdfUploadDocument
