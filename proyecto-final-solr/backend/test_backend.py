"""Pruebas automatizadas del backend FastAPI (contrato P00-04 y tareas P04..P07)."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient
import pytest

from main import app, get_solr_client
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
from solr_client import DocumentNotFoundError, SolrClient, SolrUnavailableError, sanear_consulta_booleana


@pytest.fixture
def mock_solr():
    cliente = AsyncMock(spec=SolrClient)
    cliente.health.return_value = HealthResponse(status="ok", solr="connected", core="ri")
    cliente.search.return_value = SearchResponse(
        query="promesas",
        total=1,
        page=1,
        page_size=10,
        results=[
            SearchResultItem(
                id="https://developer.mozilla.org/es/docs/Web/JavaScript/Guide/Using_promises",
                titulo="Usar promesas - JavaScript | MDN",
                url="https://developer.mozilla.org/es/docs/Web/JavaScript/Guide/Using_promises",
                categoria="JavaScript",
                tipo_fuente="web",
                fuente="MDN Web Docs",
                score=5.42,
                snippet="...una <em>promesa</em> es un objeto...",
            )
        ],
        facets=SearchFacets(
            categoria=[FacetItem(value="JavaScript", count=1)],
            tipo_fuente=[FacetItem(value="web", count=1)],
        ),
    )
    cliente.suggest.return_value = SuggestResponse(
        query="prom",
        suggestions=["promedio", "promesa", "promesas", "prompt"],
    )
    cliente.spellcheck.return_value = SpellcheckResponse(
        query="fucion",
        has_correction=True,
        suggested_query="función",
        alternatives=["función"],
    )
    cliente.related.return_value = RelatedResponse(
        source_id="https://developer.mozilla.org/es/docs/Web/JavaScript/Guide/Using_promises",
        related=[
            RelatedItem(
                id="https://developer.mozilla.org/es/docs/Web/JavaScript/Reference/Global_Objects/Promise",
                titulo="Promise - JavaScript | MDN",
                url="https://developer.mozilla.org/es/docs/Web/JavaScript/Reference/Global_Objects/Promise",
                categoria="JavaScript",
                tipo_fuente="web",
                fuente="MDN Web Docs",
                score=3.45,
            )
        ],
    )
    cliente.index_document.return_value = None
    app.dependency_overrides[get_solr_client] = lambda: cliente
    yield cliente
    app.dependency_overrides.clear()


client = TestClient(app)


def test_health_ok(mock_solr):
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "solr": "connected", "core": "ri"}


def test_health_solr_unavailable(mock_solr):
    mock_solr.health.side_effect = SolrUnavailableError("Connection refused")
    resp = client.get("/api/v1/health")
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "SOLR_UNAVAILABLE"


def test_search_con_filtros_y_paginacion(mock_solr):
    resp = client.get("/api/v1/search?q=promesas&categoria=JavaScript&tipo_fuente=web&page=2")
    assert resp.status_code == 200
    data = resp.json()
    assert data["page_size"] == 10
    assert len(data["results"]) == 1
    assert "<em>promesa</em>" in data["results"][0]["snippet"]
    mock_solr.search.assert_awaited_once_with(
        q="promesas",
        categorias=["JavaScript"],
        tipo_fuente="web",
        page=2,
    )


def test_search_consulta_vacia_retorna_400(mock_solr):
    resp = client.get("/api/v1/search?q=%20%20%20")
    assert resp.status_code == 400
    assert resp.json()["error"]["code"] == "INVALID_QUERY"


def test_sanear_consulta_booleana_not_inicial():
    assert sanear_consulta_booleana("NOT css") == "*:* NOT css"
    assert sanear_consulta_booleana("promesas   AND   async") == "promesas AND async"


def test_suggest_ok_y_validacion_min_3(mock_solr):
    resp_corto = client.get("/api/v1/suggest?q=pr")
    assert resp_corto.status_code == 422
    assert resp_corto.json()["error"]["code"] == "VALIDATION_ERROR"

    resp = client.get("/api/v1/suggest?q=prom&limit=5")
    assert resp.status_code == 200
    assert resp.json()["suggestions"] == ["promedio", "promesa", "promesas", "prompt"]


def test_spellcheck_ok(mock_solr):
    resp = client.get("/api/v1/spellcheck?q=fucion")
    assert resp.status_code == 200
    data = resp.json()
    assert data["has_correction"] is True
    assert data["suggested_query"] == "función"


def test_related_ok_y_404(mock_solr):
    url_id = "https%3A%2F%2Fdeveloper.mozilla.org%2Fes%2Fdocs%2FWeb%2FJavaScript%2FGuide%2FUsing_promises"
    resp = client.get(f"/api/v1/documents/{url_id}/related?limit=5")
    assert resp.status_code == 200
    assert len(resp.json()["related"]) == 1

    mock_solr.related.side_effect = DocumentNotFoundError("No existe")
    resp_404 = client.get("/api/v1/documents/no-existe/related")
    assert resp_404.status_code == 404
    assert resp_404.json()["error"]["code"] == "NOT_FOUND"


def test_upload_pdf_real_y_rechazo_extension(mock_solr):
    resp_txt = client.post(
        "/api/v1/documents/pdf",
        files={"file": ("nota.txt", b"hola", "text/plain")},
    )
    assert resp_txt.status_code == 415
    assert resp_txt.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"

    muestra = Path(__file__).resolve().parents[1] / "pdf_importacion/muestras/guia_formularios_html.pdf"
    with muestra.open("rb") as f:
        resp_pdf = client.post(
            "/api/v1/documents/pdf",
            files={"file": ("guia_formularios_html.pdf", f, "application/pdf")},
            data={"titulo": "Guía Formularios HTML", "categoria": "HTML"},
        )
    assert resp_pdf.status_code == 201, resp_pdf.text
    body = resp_pdf.json()
    assert body["status"] == "indexed"
    assert body["document"]["titulo"] == "Guía Formularios HTML"
    assert body["document"]["categoria"] == "HTML"
    mock_solr.index_document.assert_awaited_once()
