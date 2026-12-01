"""Pruebas automatizadas del backend FastAPI (contrato P00-04 y tareas P04..P07)."""
from __future__ import annotations

import hashlib
from io import BytesIO
import json
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

from fastapi.testclient import TestClient
import pytest

from config import settings
from main import app, get_solr_client
from analisis_es.destino_solr import URL_PREDETERMINADA
from pdf_importacion import indexar_pdf_solr
from pdf_importacion.documento_solr import CAMPOS, convertir_pdf_a_documento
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


PDF_URL = "/api/v1/documents/upload-pdf"
MUESTRA_PDF = Path(__file__).resolve().parents[1] / "pdf_importacion/muestras/guia_formularios_html.pdf"


class SolrPDFSimulado:
    """Sustituye solo el transporte. El importador consulta un índice en memoria."""

    def __init__(self, destino):
        self.destino = urlsplit(destino).netloc
        self.mdn = [
            {"id": ident, "categoria": categoria, "tipo_fuente": "web"}
            for ident, categoria in indexar_pdf_solr._ids_mdn_aprobados().items()
        ]
        self.campos = [
            {
                "name": campo,
                "stored": True,
                "indexed": True,
                "multiValued": False,
                "docValues": campo in {"categoria", "tipo_fuente"},
                "type": "text_es_proyecto" if campo in {"titulo", "contenido"} else "string",
            }
            for campo in sorted(CAMPOS)
        ]
        self.clave = "id"
        self.registro_activo = True
        self.pdfs = []
        self.pendiente = None
        self.lecturas = []
        self.escrituras = []
        self.fallo = None
        self.confirmar = True
        self.respuestas = {}

    def abrir(self, peticion, *, timeout):
        assert timeout > 0
        url = urlsplit(peticion.full_url)
        assert url.netloc == self.destino
        assert url.path.startswith("/solr/ri/")
        endpoint = url.path.removeprefix("/solr/ri/")
        params = parse_qs(url.query)
        assert params["wt"] == ["json"]
        if peticion.get_method() == "GET":
            self.lecturas.append(endpoint)
            if endpoint == self.fallo:
                raise URLError("Solr no disponible")
            if endpoint == "schema/fields":
                datos = {"fields": self.campos}
            elif endpoint == "schema/uniquekey":
                datos = {"uniqueKey": self.clave}
            elif endpoint == "select":
                prefix = "{!terms f=id}"
                assert params["q"][0].startswith(prefix)
                ids = params["q"][0].removeprefix(prefix).split(",")
                docs = [doc for doc in self.mdn + self.pdfs if doc["id"] in ids]
                datos = {"response": {"docs": docs[:int(params["rows"][0])], "numFound": len(docs)}}
            else:
                assert endpoint == "get"
                if "getVersions" in params:
                    caso = "getVersions"
                    datos = {"versions": [1883133816355160064]} if self.registro_activo else {}
                else:
                    caso = "getId"
                    assert self.pendiente["id"] == params["id"][0]
                    datos = {"doc": self.pendiente}
                return BytesIO(json.dumps(self.respuestas.get(caso, datos)).encode("utf-8"))
        else:
            assert peticion.get_method() == "POST"
            assert endpoint == "update"
            cuerpo = json.loads(peticion.data)
            self.escrituras.append(cuerpo)
            if isinstance(cuerpo, list):
                endpoint = "alta"
                doc, = cuerpo
                assert set(doc) == CAMPOS | {"_version_"}
                assert doc["_version_"] == -1
                assert params["failOnVersionConflicts"] == ["true"]
                if self.fallo == "alta":
                    raise URLError("Se perdió la conexión durante el alta")
                if self.pendiente is not None:
                    raise HTTPError(peticion.full_url, 409, "Version conflict", {}, None)
                self.pendiente = {campo: doc[campo] for campo in CAMPOS}
            else:
                endpoint = "commit"
                assert cuerpo == {"commit": {"waitSearcher": True}}
                if self.fallo == "commit":
                    return BytesIO(b"respuesta no JSON")
                if self.confirmar:
                    self.pdfs.append(self.pendiente)
                    self.pendiente = None
            datos = {}
        datos = self.respuestas.get(endpoint, {"responseHeader": {"status": 0}, **datos})
        return BytesIO(json.dumps(datos).encode("utf-8"))


@pytest.fixture
def solr_pdf(monkeypatch, request):
    destino = getattr(request, "param", "http://localhost:8985/solr")
    monkeypatch.setenv("RI_SOLR_URL", destino)
    monkeypatch.setenv("RI_SOLR_LAB", "1")
    solr = SolrPDFSimulado(destino)
    monkeypatch.setattr(indexar_pdf_solr, "abrir_solr", solr.abrir)
    monkeypatch.setitem(app.dependency_overrides, get_solr_client, lambda: SolrClient(base_url=destino, core="ri"))
    return solr


def subir_pdf(ruta=PDF_URL, **datos):
    with MUESTRA_PDF.open("rb") as pdf:
        return client.post(ruta, files={"file": (MUESTRA_PDF.name, pdf, "application/pdf")}, data=datos)


@pytest.mark.parametrize("solr_pdf", [
    "http://localhost:8984/solr", "http://127.0.0.1:8985/solr", "http://localhost:19083/solr",
], indirect=True)
def test_upload_pdf_indexa_y_reimporta_por_ambas_rutas(solr_pdf):
    respuesta = subir_pdf(categoria="HTML")
    assert respuesta.status_code == 201, respuesta.text
    assert respuesta.json() == {
        "status": "indexed",
        "created": True,
        "document": {
            "id": "pdf:" + hashlib.sha256(MUESTRA_PDF.read_bytes()).hexdigest(),
            "titulo": "guia formularios html",
            "categoria": "HTML",
            "tipo_fuente": "pdf",
            "fuente": "PDF local",
        },
    }
    repetida = subir_pdf("/api/v1/documents/pdf", categoria="HTML")
    assert repetida.status_code == 201
    assert repetida.json() == {**respuesta.json(), "created": False}
    assert len(solr_pdf.escrituras) == 2  # Un alta y su commit.
    assert len(solr_pdf.pdfs) == 1


def test_upload_pdf_metadatos_distintos_y_registros_duplicados(solr_pdf):
    primera = subir_pdf(titulo="  Guía de formularios  ")
    assert primera.status_code == 201, primera.text
    assert primera.json()["document"]["titulo"] == "Guía de formularios"
    conflicto = subir_pdf(titulo="Otro título")
    assert conflicto.status_code == 409
    assert conflicto.json()["error"] == {
        "code": "PDF_ID_CONFLICT",
        "message": "ID PDF ya existe con contenido o metadatos diferentes; se requiere revisión manual",
        "details": None,
    }
    assert solr_pdf.pdfs[0]["titulo"] == "Guía de formularios"

    solr_pdf.pdfs.append(solr_pdf.pdfs[0].copy())
    assert subir_pdf(titulo="Guía de formularios").status_code == 409
    assert len(solr_pdf.escrituras) == 2


@pytest.mark.parametrize(("archivo", "datos", "codigo"), [
    (("nota.txt", b"hola"), {}, 415),
    (("vacio.pdf", b""), {}, 400),
    (("corrupto.pdf", b"no es PDF"), {}, 400),
    (None, {"file": "no es un archivo"}, 422),
    (None, {}, 422),
])
def test_upload_pdf_rechaza_archivos_invalidos(solr_pdf, archivo, datos, codigo):
    files = {"file": archivo} if archivo else None
    respuesta = client.post(PDF_URL, files=files, data=datos)
    assert respuesta.status_code == codigo
    assert respuesta.json()["error"]["code"] == {
        400: "INVALID_QUERY",
        415: "UNSUPPORTED_MEDIA_TYPE",
        422: "VALIDATION_ERROR",
    }[codigo]
    assert solr_pdf.lecturas == solr_pdf.escrituras == []


@pytest.mark.parametrize("datos", [{"categoria": "Otros"}, {"titulo": "Sin\ncontrol"}, {"titulo": "--"}])
def test_upload_pdf_rechaza_metadatos_invalidos(solr_pdf, datos):
    assert subir_pdf(**datos).status_code == 400
    assert solr_pdf.lecturas == solr_pdf.escrituras == []


def test_upload_pdf_rechaza_archivo_grande(solr_pdf, monkeypatch):
    monkeypatch.setattr(settings, "max_pdf_size_bytes", MUESTRA_PDF.stat().st_size - 1)
    assert subir_pdf().status_code == 400
    assert solr_pdf.lecturas == solr_pdf.escrituras == []


def test_upload_pdf_nunca_envia_un_id_mdn(solr_pdf, monkeypatch):
    documento = convertir_pdf_a_documento(MUESTRA_PDF)
    documento["id"] = solr_pdf.mdn[0]["id"]
    monkeypatch.setattr("main.convertir_pdf_a_documento", lambda *args, **kwargs: documento)
    respuesta = subir_pdf()
    assert respuesta.status_code == 400
    assert "ID PDF" in respuesta.json()["error"]["message"]
    assert solr_pdf.lecturas == solr_pdf.escrituras == []


@pytest.mark.parametrize("estado", ["ausente", "duplicado", "categoria", "tipo_fuente", "esquema", "clave", "registro"])
def test_upload_pdf_bloquea_indice_incompatible(solr_pdf, estado):
    if estado == "ausente":
        solr_pdf.mdn.pop()
    elif estado == "duplicado":
        solr_pdf.mdn.append(solr_pdf.mdn[0].copy())
    elif estado == "categoria":
        solr_pdf.mdn[0]["categoria"] = "General"
    elif estado == "tipo_fuente":
        solr_pdf.mdn[0]["tipo_fuente"] = "pdf"
    elif estado == "esquema":
        solr_pdf.campos[0]["indexed"] = False
    elif estado == "clave":
        solr_pdf.clave = "titulo"
    else:
        solr_pdf.registro_activo = False

    respuesta = subir_pdf()
    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert solr_pdf.escrituras == []



@pytest.mark.parametrize(("backend_url", "core", "destino", "estado"), [
    ("http://127.0.0.1:8985/solr", "ri", "http://127.0.0.1:8985/solr", 200),
    (URL_PREDETERMINADA, "ri", "http://127.0.0.1:8985/solr", 503),
    (URL_PREDETERMINADA, "ri", URL_PREDETERMINADA, 503),
    ("http://127.0.0.1:8985/solr", "otro", "http://127.0.0.1:8985/solr", 503),
])
def test_salud_de_laboratorio_usa_el_mismo_destino(backend_url, core, destino, estado, monkeypatch):
    monkeypatch.setenv("RI_SOLR_LAB", "1")
    monkeypatch.setenv("RI_SOLR_URL", destino)
    monkeypatch.setitem(app.dependency_overrides, get_solr_client, lambda: SolrClient(
        base_url=backend_url, core=core,
    ))
    with patch("solr_client.httpx.AsyncClient") as transporte:
        respuesta = httpx.Response(200, json={"status": "OK"}, request=httpx.Request("GET", backend_url))
        get = AsyncMock(return_value=respuesta)
        transporte.return_value.__aenter__.return_value.get = get
        assert client.get("/api/v1/health").status_code == estado
        if estado == 200:
            transporte.assert_called_once_with(timeout=settings.solr_timeout_seconds, trust_env=False,
                                               follow_redirects=False)
            get.assert_awaited_once_with(destino + "/ri/admin/ping", params={"wt": "json"})
        else:
            transporte.assert_not_called()


@pytest.mark.parametrize("configuracion", ["otro_core", "otra_url", "laboratorio_desactivado"])
def test_upload_pdf_bloquea_destino_incorrecto(solr_pdf, monkeypatch, configuracion):
    if configuracion == "otro_core":
        monkeypatch.setitem(app.dependency_overrides, get_solr_client, lambda: SolrClient(
            base_url="http://localhost:8985/solr", core="otro",
        ))
    elif configuracion == "otra_url":
        monkeypatch.setenv("RI_SOLR_URL", "http://127.0.0.1:8985/solr")
    else:
        monkeypatch.setenv("RI_SOLR_LAB", "0")

    assert subir_pdf().status_code == 503
    assert solr_pdf.lecturas == solr_pdf.escrituras == []


@pytest.mark.parametrize("ruta", [PDF_URL, "/api/v1/documents/pdf"])
@pytest.mark.parametrize(("modo_lab", "ri_solr_url"), [
    (None, None),
    ("0", URL_PREDETERMINADA),
    ("1", None),
    ("1", URL_PREDETERMINADA),
])
def test_upload_pdf_rechaza_produccion(solr_pdf, monkeypatch, ruta, modo_lab, ri_solr_url):
    for nombre, valor in {"RI_SOLR_LAB": modo_lab, "RI_SOLR_URL": ri_solr_url}.items():
        if valor is None:
            monkeypatch.delenv(nombre)
        else:
            monkeypatch.setenv(nombre, valor)
    monkeypatch.setitem(app.dependency_overrides, get_solr_client, lambda: SolrClient(
        base_url=URL_PREDETERMINADA, core="ri",
    ))

    respuesta = subir_pdf(ruta)
    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert solr_pdf.lecturas == solr_pdf.escrituras == []


def test_upload_pdf_no_acepta_destino_en_la_peticion(solr_pdf, monkeypatch):
    monkeypatch.delenv("RI_SOLR_LAB")
    monkeypatch.delenv("RI_SOLR_URL")
    monkeypatch.setitem(app.dependency_overrides, get_solr_client, lambda: SolrClient(
        base_url=URL_PREDETERMINADA, core="ri",
    ))

    respuesta = subir_pdf(
        f"{PDF_URL}?RI_SOLR_LAB=1&RI_SOLR_URL=http://localhost:8984/solr",
        RI_SOLR_LAB="1",
        SOLR_BASE_URL="http://localhost:8984/solr",
        SOLR_CORE="ri",
    )
    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert solr_pdf.lecturas == solr_pdf.escrituras == []


@pytest.mark.parametrize(("fallo", "post_esperados"), [("select", 0), ("alta", 1), ("commit", 2), (None, 2)])
def test_upload_pdf_reporta_fallos_de_solr(solr_pdf, fallo, post_esperados):
    solr_pdf.fallo = fallo
    solr_pdf.confirmar = False
    respuesta = subir_pdf()
    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert len(solr_pdf.escrituras) == post_esperados


def test_upload_pdf_recupera_alta_tras_fallo_del_commit(solr_pdf):
    solr_pdf.fallo = "commit"
    assert subir_pdf().status_code == 503
    assert solr_pdf.pendiente is not None
    assert solr_pdf.pdfs == []

    solr_pdf.fallo = None
    recuperada = subir_pdf()
    assert recuperada.status_code == 201
    assert recuperada.json()["created"] is False
    assert solr_pdf.pendiente is None
    assert len(solr_pdf.pdfs) == 1


@pytest.mark.parametrize("identico", [True, False])
def test_upload_pdf_condicion_de_version_con_id_aun_no_visible(solr_pdf, identico):
    pendiente = convertir_pdf_a_documento(MUESTRA_PDF)
    if not identico:
        pendiente["titulo"] = "Otra importación"
    solr_pdf.pendiente = pendiente

    respuesta = subir_pdf()

    if identico:
        assert respuesta.status_code == 201, respuesta.text
        assert respuesta.json()["created"] is False
        assert solr_pdf.pdfs == [pendiente]
        assert len(solr_pdf.escrituras) == 2
    else:
        assert respuesta.status_code == 409
        assert respuesta.json()["error"]["code"] == "PDF_ID_CONFLICT"
        assert solr_pdf.pendiente == pendiente
        assert len(solr_pdf.escrituras) == 1


@pytest.mark.parametrize("datos", [
    {"versions": []},
    {"versions": [-1883133816355160064], "responseHeader": {"status": 0, "partialResults": False}},
])
def test_upload_pdf_acepta_versiones_validas(solr_pdf, datos):
    solr_pdf.respuestas["getVersions"] = datos

    respuesta = subir_pdf("/api/v1/documents/pdf")

    assert respuesta.status_code == 201, respuesta.text
    assert len(solr_pdf.escrituras) == 2


@pytest.mark.parametrize("datos", [
    [],
    {"doc": None},
    {"versions": None},
    {"versions": "1883133816355160064"},
    {"versions": [True]},
    {"versions": [1.0]},
    {"versions": [2**63]},
    {"versions": [1, 2]},
    {"versions": [1], "error": {"code": 500}},
    {"versions": [1], "responseHeader": None},
    {"versions": [1], "responseHeader": {}},
    {"versions": [1], "responseHeader": {"status": False}},
    {"versions": [1], "responseHeader": {"status": 500}},
    {"versions": [1], "responseHeader": {"status": 0, "partialResults": "omitted"}},
])
def test_upload_pdf_rechaza_versiones_invalidas_antes_del_alta(solr_pdf, datos):
    solr_pdf.respuestas["getVersions"] = datos

    respuesta = subir_pdf("/api/v1/documents/pdf")

    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert solr_pdf.escrituras == []


def test_upload_pdf_conserva_conflicto_si_get_devuelve_doc_nulo(solr_pdf):
    solr_pdf.pendiente = convertir_pdf_a_documento(MUESTRA_PDF)
    solr_pdf.respuestas["getId"] = {"doc": None}

    respuesta = subir_pdf("/api/v1/documents/pdf")

    assert respuesta.status_code == 409
    assert respuesta.json()["error"]["code"] == "PDF_ID_CONFLICT"
    assert len(solr_pdf.escrituras) == 1


@pytest.mark.parametrize("datos", [
    {},
    {"doc": []},
    {"doc": {}},
    {"doc": None, "error": {"code": 500}},
    {"doc": None, "responseHeader": {"status": 0, "partialResults": True}},
])
def test_upload_pdf_rechaza_get_por_id_invalido_sin_commit(solr_pdf, datos):
    solr_pdf.pendiente = convertir_pdf_a_documento(MUESTRA_PDF)
    solr_pdf.respuestas["getId"] = datos

    respuesta = subir_pdf("/api/v1/documents/pdf")

    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert len(solr_pdf.escrituras) == 1


def test_upload_pdf_rechaza_get_de_otro_id_sin_commit(solr_pdf):
    solr_pdf.pendiente = convertir_pdf_a_documento(MUESTRA_PDF)
    solr_pdf.respuestas["getId"] = {"doc": {**solr_pdf.pendiente, "id": "pdf:" + "0" * 64}}

    respuesta = subir_pdf("/api/v1/documents/pdf")

    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert len(solr_pdf.escrituras) == 1


@pytest.mark.parametrize(("endpoint", "carga", "intentos"), [
    ("schema/fields", lambda solr: {"fields": solr.campos}, 0),
    ("schema/uniquekey", lambda solr: {"uniqueKey": solr.clave}, 0),
    ("select", lambda solr: {"response": {"docs": solr.mdn, "numFound": len(solr.mdn)}}, 0),
    ("alta", lambda solr: {}, 1),
    ("commit", lambda solr: {}, 2),
])
def test_upload_pdf_exige_cabecera_fuera_de_realtime_get(solr_pdf, endpoint, carga, intentos):
    solr_pdf.respuestas[endpoint] = carga(solr_pdf)

    respuesta = subir_pdf("/api/v1/documents/pdf")

    assert respuesta.status_code == 503
    assert respuesta.json()["error"]["code"] == "SOLR_UNAVAILABLE"
    assert len(solr_pdf.escrituras) == intentos
