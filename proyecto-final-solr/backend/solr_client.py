"""Cliente HTTP asíncrono para Apache Solr 10 (core ri)."""
from __future__ import annotations

import re
import unicodedata
from typing import Any

import httpx
from starlette.concurrency import run_in_threadpool

from analisis_es.destino_solr import ErrorDestinoSolr, es_laboratorio, url_solr
from pdf_importacion.indexar_pdf_solr import (
    CONFIRMACION,
    CORE,
    ConflictoPDF,
    ErrorIndicePDF,
    importar_documento_pdf,
)

from config import settings
from schemas import (
    FacetItem,
    HealthResponse,
    RelatedItem,
    RelatedResponse,
    SearchFacets,
    SearchResponse,
    SearchResultItem,
    SpellcheckResponse,
    SuggestResponse,
)


class SolrUnavailableError(RuntimeError):
    """Se lanza cuando Apache Solr no responde o devuelve un error de conexión."""


class DocumentNotFoundError(LookupError):
    """Se lanza cuando un documento solicitado por ID no existe en Solr."""


def _normalizar_sin_acentos(texto: str) -> str:
    """Convierte a minúsculas y elimina acentos para deduplicar sugerencias."""
    nfd = unicodedata.normalize("NFD", texto.strip().lower())
    return "".join(c for c in nfd if unicodedata.category(c) != "Mn")


def sanear_consulta_booleana(consulta: str) -> str:
    """Limpia espacios y asegura que consultas con NOT inicial funcionen en Solr."""
    limpia = re.sub(r"\s+", " ", consulta).strip()
    # Si la consulta empieza con "NOT ", Solr requiere un universo positivo (*:*)
    if re.match(r"^NOT\s+", limpia):
        limpia = f"*:* {limpia}"
    return limpia


def _parsear_facet_field(raw: Any) -> list[FacetItem]:
    """Convierte el arreglo plano de Solr ['JavaScript', 8, ...] en FacetItem."""
    if isinstance(raw, dict):
        return [FacetItem(value=k, count=int(v)) for k, v in raw.items()]
    if not isinstance(raw, list):
        return []
    items: list[FacetItem] = []
    for i in range(0, len(raw) - 1, 2):
        items.append(FacetItem(value=str(raw[i]), count=int(raw[i + 1])))
    return items


class SolrClient:
    """Encapsula todas las peticiones HTTP hacia Apache Solr."""

    def __init__(
        self,
        base_url: str = settings.solr_base_url,
        core: str = settings.solr_core,
        timeout: float = settings.solr_timeout_seconds,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.core = core
        self.timeout = timeout

    # Construye la URL completa hacia un endpoint especifico del core en Solr
    def _url(self, endpoint: str) -> str:
        return f"{self.base_url}/{self.core}/{endpoint.lstrip('/')}"

    def _exigir_destino_laboratorio(self) -> None:
        destino = url_solr()
        if self.core != CORE or self.base_url != destino:
            raise ErrorDestinoSolr(
                "El laboratorio requiere SOLR_CORE=ri y que SOLR_BASE_URL coincida con RI_SOLR_URL."
            )

    # Envia una peticion GET asincrona a Solr y devuelve el JSON de respuesta
    async def _get(self, endpoint: str, params: dict[str, Any] | list[tuple[str, Any]]) -> dict[str, Any]:
        try:
            if es_laboratorio():
                self._exigir_destino_laboratorio()
            async with httpx.AsyncClient(
                timeout=self.timeout, trust_env=False, follow_redirects=False,
            ) as client:
                resp = await client.get(self._url(endpoint), params=params)
                resp.raise_for_status()
                return resp.json()
        except (ErrorDestinoSolr, httpx.HTTPError, ValueError) as exc:
            raise SolrUnavailableError(f"Error al consultar Solr ({endpoint}): {exc}") from exc

    # Verifica que el core de Solr este encendido respondiendo al ping
    async def health(self) -> HealthResponse:
        data = await self._get("admin/ping", {"wt": "json"})
        if data.get("status") != "OK":
            raise SolrUnavailableError("Solr respondió en estado distinto a OK.")
        return HealthResponse(status="ok", solr="connected", core=self.core)

    async def search(
        self,
        q: str,
        categorias: list[str] | None = None,
        tipo_fuente: str | None = None,
        page: int = 1,
    ) -> SearchResponse:
        page_size = settings.page_size
        start = (page - 1) * page_size
        consulta_solr = sanear_consulta_booleana(q)

        # Configura la consulta eDisMax, paginacion, facetas y snippets en Solr:
        # - defType=edismax: activa el parser tolerante que soporta AND, OR, NOT y frases
        # - qf / pf: da 4x mas peso al titulo que al contenido (y bono por frase exacta)
        # - fl: indica que campos devolver (incluyendo el score de relevancia)
        # - start / rows: controla la paginacion fija de 10 en 10
        # - facet.*: pide conteos dinamicos por categoria y tipo_fuente
        # - hl.*: activa snippets resaltando coincidencias en contenido con <em>...</em>
        params: list[tuple[str, Any]] = [
            ("q", consulta_solr),
            ("defType", "edismax"),
            ("qf", settings.edismax_qf),
            ("pf", settings.edismax_pf),
            ("fl", "id,titulo,url,categoria,tipo_fuente,fuente,score"),
            ("start", start),
            ("rows", page_size),
            ("facet", "true"),
            ("facet.field", "categoria"),
            ("facet.field", "tipo_fuente"),
            ("facet.mincount", "0"),
            ("hl", "true"),
            ("hl.fl", "contenido"),
            ("hl.snippets", "1"),
            ("hl.fragsize", "180"),
            ("hl.simple.pre", "<em>"),
            ("hl.simple.post", "</em>"),
            ("wt", "json"),
        ]

        if categorias:
            # Permite seleccionar una o varias categorías sin perder la consulta principal
            filtro_cat = " OR ".join(f'"{c}"' for c in categorias)
            params.append(("fq", f"categoria:({filtro_cat})"))

        if tipo_fuente:
            params.append(("fq", f'tipo_fuente:"{tipo_fuente}"'))

        data = await self._get("select", params)
        response_block = data.get("response", {})
        highlighting = data.get("highlighting", {})
        facet_fields = data.get("facet_counts", {}).get("facet_fields", {})

        # Une cada documento de Solr con su fragmento resaltado (snippet)
        results: list[SearchResultItem] = []
        for doc in response_block.get("docs", []):
            doc_id = str(doc.get("id", ""))
            hl_doc = highlighting.get(doc_id, {})
            snippets = hl_doc.get("contenido", [])
            snippet = str(snippets[0]) if snippets else ""

            results.append(
                SearchResultItem(
                    id=doc_id,
                    titulo=str(doc.get("titulo", "")),
                    url=doc.get("url"),
                    categoria=str(doc.get("categoria", "General")),
                    tipo_fuente=str(doc.get("tipo_fuente", "web")),
                    fuente=str(doc.get("fuente", "MDN Web Docs")),
                    score=round(float(doc.get("score", 0.0)), 4),
                    snippet=snippet,
                )
            )

        facets = SearchFacets(
            categoria=_parsear_facet_field(facet_fields.get("categoria", [])),
            tipo_fuente=_parsear_facet_field(facet_fields.get("tipo_fuente", [])),
        )

        return SearchResponse(
            query=q,
            total=int(response_block.get("numFound", 0)),
            page=page,
            page_size=page_size,
            results=results,
            facets=facets,
        )

    # Consulta el componente /sugerencias de Solr y combina ambos diccionarios sin duplicados
    async def suggest(self, q: str, limit: int = 5) -> SuggestResponse:
        data = await self._get(
            "sugerencias",
            {
                "suggest.q": q,
                "suggest.count": limit,
                "wt": "json",
            },
        )
        suggest_block = data.get("suggest", {})
        vistos: set[str] = set()
        sugerencias: list[str] = []

        # Orden propuesto en analisis_es/README.md: primero terminos_es, luego titulos_es
        for diccionario in ("terminos_es", "titulos_es"):
            dic_data = suggest_block.get(diccionario, {})
            for entrada in dic_data.values():
                if not isinstance(entrada, dict):
                    continue
                for item in entrada.get("suggestions", []):
                    termino = str(item.get("term", "")).strip()
                    clave = _normalizar_sin_acentos(termino)
                    if termino and clave not in vistos:
                        vistos.add(clave)
                        sugerencias.append(termino)
                        if len(sugerencias) >= limit:
                            return SuggestResponse(query=q, suggestions=sugerencias)

        return SuggestResponse(query=q, suggestions=sugerencias)

    # Consulta el componente /ortografia de Solr y extrae la palabra o frase corregida
    async def spellcheck(self, q: str) -> SpellcheckResponse:
        data = await self._get(
            "ortografia",
            {
                "q": q,
                "json.nl": "map",
                "wt": "json",
            },
        )
        sc = data.get("spellcheck", {})
        correctly_spelled = bool(sc.get("correctlySpelled", True))

        alternativas: list[str] = []
        suggestions_map = sc.get("suggestions", {})
        if isinstance(suggestions_map, dict):
            for info in suggestions_map.values():
                if isinstance(info, dict):
                    for sug in info.get("suggestion", []):
                        word = sug.get("word") if isinstance(sug, dict) else sug
                        if word and str(word) not in alternativas:
                            alternativas.append(str(word))

        suggested_query: str | None = None
        collations = sc.get("collations", {})
        if isinstance(collations, dict):
            collation = collations.get("collation")
            if isinstance(collation, str):
                suggested_query = collation
            elif isinstance(collation, dict):
                suggested_query = collation.get("collationQuery")
        elif isinstance(collations, list) and len(collations) >= 2:
            suggested_query = str(collations[1])

        if not suggested_query and alternativas:
            suggested_query = alternativas[0]

        has_correction = (not correctly_spelled) and bool(suggested_query or alternativas)
        return SpellcheckResponse(
            query=q,
            has_correction=has_correction,
            suggested_query=suggested_query if has_correction else None,
            alternatives=alternativas if has_correction else [],
        )

    # Busca documentos similares al doc_id usando MoreLikeThis (mlt=true)
    async def related(self, doc_id: str, limit: int = 5) -> RelatedResponse:
        # Verificar primero que el documento exista
        check = await self._get(
            "select",
            {
                "q": f"{{!terms f=id}}{doc_id}",
                "rows": 1,
                "fl": "id",
                "wt": "json",
            },
        )
        if int(check.get("response", {}).get("numFound", 0)) == 0:
            raise DocumentNotFoundError(f"No existe el documento '{doc_id}' en Solr.")

        # Consultar documentos similares con MoreLikeThis
        mlt_data = await self._get(
            "select",
            {
                "q": f"{{!terms f=id}}{doc_id}",
                "mlt": "true",
                "mlt.fl": "titulo,contenido",
                "mlt.mintf": "1",
                "mlt.mindf": "1",
                "mlt.count": limit,
                "fl": "id,titulo,url,categoria,tipo_fuente,fuente,score",
                "wt": "json",
            },
        )

        mlt_block = mlt_data.get("moreLikeThis", {})
        docs = mlt_block.get(doc_id, {}).get("docs", [])

        related_items = [
            RelatedItem(
                id=str(d.get("id", "")),
                titulo=str(d.get("titulo", "")),
                url=d.get("url"),
                categoria=str(d.get("categoria", "General")),
                tipo_fuente=str(d.get("tipo_fuente", "web")),
                fuente=str(d.get("fuente", "MDN Web Docs")),
                score=round(float(d.get("score", 0.0)), 4),
            )
            for d in docs[:limit]
        ]

        return RelatedResponse(source_id=doc_id, related=related_items)

    async def index_document(self, doc: dict[str, Any]) -> bool:
        """Importa un PDF y devuelve si la operación creó un registro nuevo."""
        try:
            if not es_laboratorio():
                raise ErrorDestinoSolr("La importación HTTP de PDF requiere RI_SOLR_LAB=1.")
            self._exigir_destino_laboratorio()
            resultado = await run_in_threadpool(
                importar_documento_pdf, doc, aplicar=True, confirmar=CONFIRMACION, base_esperada=self.base_url,
            )
            return resultado["creado"]
        except ConflictoPDF:
            raise
        except (ErrorDestinoSolr, ErrorIndicePDF) as exc:
            raise SolrUnavailableError(str(exc)) from exc
