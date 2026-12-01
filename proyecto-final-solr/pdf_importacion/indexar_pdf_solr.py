"""P07-04: importación PDF idempotente en el core ``ri``.

Modo predeterminado: SOLO LECTURA (preflight). Para escribir, se necesitan
--aplicar y una frase exacta. No borra documentos, no crea esquemas ni cores.
"""
from __future__ import annotations

import argparse
from http.client import HTTPException
import json
from pathlib import Path
import sys
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request

from pdf_importacion.documento_solr import (
    CAMPOS, ErrorDocumentoPDF, convertir_pdf_a_documento, validar_documento_pdf,
)
from analisis_es.destino_solr import ErrorDestinoSolr, abrir_solr, proteger_peticion, url_solr

CORE = "ri"
CONFIRMACION = "INDEXAR PDF EN ri"
CAMPOS_MD = ("id", "categoria", "tipo_fuente")


class ErrorIndicePDF(RuntimeError):
    pass


class ConflictoPDF(ErrorIndicePDF):
    """El ID está ocupado y no se puede confirmar una reimportación idéntica."""


def _json_http(metodo: str, url: str, cuerpo=None):
    proteger_peticion(metodo, url, cuerpo)
    datos = None if cuerpo is None else json.dumps(cuerpo, ensure_ascii=False).encode("utf-8")
    peticion = Request(url, data=datos, method=metodo,
                       headers={"Content-Type": "application/json; charset=utf-8", "Accept": "application/json"})
    try:
        with abrir_solr(peticion, timeout=20, directo=True) as respuesta:
            salida = json.loads(respuesta.read().decode("utf-8"))
    except HTTPError as exc:
        if exc.code == 409 and metodo == "POST" and isinstance(cuerpo, list):
            raise ConflictoPDF("El ID del PDF ya existe en Solr.") from exc
        raise ErrorIndicePDF(f"Solr no respondió correctamente: {exc}") from exc
    except (HTTPException, OSError, ValueError) as exc:
        raise ErrorIndicePDF(f"Solr no respondió correctamente: {exc}") from exc
    invalida = "Solr devolvió una respuesta inválida o incompleta."
    if not isinstance(salida, dict) or "error" in salida:
        raise ErrorIndicePDF(invalida)

    destino = urlsplit(url)
    es_get = metodo == "GET" and destino.path == f"/solr/{CORE}/get"
    # RealTime Get omite responseHeader por defecto. Si llega, también se valida.
    if not es_get or "responseHeader" in salida:
        cabecera = salida.get("responseHeader")
        if (
            not isinstance(cabecera, dict)
            or type(cabecera.get("status")) is not int
            or cabecera["status"] != 0
            or cabecera.get("partialResults", False) is not False
        ):
            raise ErrorIndicePDF(invalida)
    if es_get:
        _validar_get(salida, parse_qs(destino.query))
    return salida


def _validar_get(salida: dict, params: dict[str, list[str]]) -> None:
    if params.get("getVersions") == ["1"]:
        versiones = salida.get("versions")
        if (
            not isinstance(versiones, list)
            or len(versiones) > 1
            or any(type(v) is not int or not -(2**63) <= v < 2**63 for v in versiones)
        ):
            raise ErrorIndicePDF("Solr debe tener habilitado el registro de actualizaciones para crear por versión.")
        return

    ids = params.get("id", [])
    if len(ids) == 1 and "ids" not in params and "doc" in salida:
        doc = salida["doc"]
        if doc is None:
            return
        if isinstance(doc, dict):
            normalizado = _normalizar_solr(doc)
            if normalizado.get("id") == ids[0] and all(
                isinstance(normalizado.get(campo), str) for campo in CAMPOS
            ):
                return
    raise ErrorIndicePDF("Solr devolvió una respuesta inválida o incompleta.")


def _consultar(endpoint: str, params: dict):
    return _json_http("GET", f"{url_solr()}/{CORE}/{endpoint}?" + urlencode(params))


def _ids_mdn_aprobados() -> dict[str, str]:
    """Usa el corpus aprobado de la transformación, sin acceso al crawler ni a MDN."""
    root = Path(__file__).resolve().parents[1]
    ruta = root / "data/mdn/transformacion/transformacion_20261126T061527349966Z_68284317199543fbb7b8f960224db1d0/corpus_solr.json"
    if not ruta.is_file():
        raise ErrorIndicePDF(f"Falta el corpus aprobado; no se autoriza escribir: {ruta}")
    try:
        contenido = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ErrorIndicePDF("No se puede leer el corpus MDN aprobado") from exc
    if not isinstance(contenido, list) or len(contenido) != 60:
        raise ErrorIndicePDF("El corpus aprobado no contiene exactamente 60 documentos")
    ids = {}
    for doc in contenido:
        if not isinstance(doc, dict) or not isinstance(doc.get("id"), str) or doc.get("categoria") not in ("JavaScript", "HTML", "CSS") or doc.get("tipo_fuente") != "web" or doc["id"] in ids:
            raise ErrorIndicePDF("IDs o categorías inválidos en el corpus aprobado")
        ids[doc["id"]] = doc["categoria"]
    if sorted(ids.values()).count("CSS") != 20 or sorted(ids.values()).count("HTML") != 20 or sorted(ids.values()).count("JavaScript") != 20:
        raise ErrorIndicePDF("Cuotas 20/20/20 del corpus aprobado inválidas")
    return ids


def _solr_por_ids(ids: list[str], campos: str):
    if not ids:
        return []
    # {!terms} evita que los caracteres de la URL o del hash se interpreten como operadores.
    encontrados = _consultar("select", {
        "q": "{!terms f=id}" + ",".join(ids), "rows": len(ids) + 1, "fl": campos, "wt": "json",
    }).get("response")
    docs = encontrados.get("docs") if isinstance(encontrados, dict) else None
    if (
        not isinstance(docs, list)
        or encontrados.get("numFound") != len(docs)
        or encontrados.get("numFoundExact") is False
        or any(not isinstance(doc, dict) for doc in docs)
    ):
        raise ErrorIndicePDF("Solr devolvió una lista de documentos inválida o incompleta.")
    return docs


def _validar_60_mdn():
    ids = _ids_mdn_aprobados()
    docs = _solr_por_ids(list(ids), ",".join(CAMPOS_MD))
    hallados = {}
    for doc in docs:
        ident = doc.get("id")
        if not isinstance(ident, str) or ident in hallados:
            raise ErrorIndicePDF("Solr devolvió un ID MDN inválido o duplicado")
        hallados[ident] = doc
    if set(hallados) != set(ids):
        faltan = set(ids) - set(hallados)
        raise ErrorIndicePDF(f"Índice no contiene los 60 MDN aprobados; faltan {len(faltan)}")
    for ident, cat in ids.items():
        d = hallados[ident]
        if d.get("categoria") != cat or d.get("tipo_fuente") != "web":
            raise ErrorIndicePDF(f"MDN alterado en ri: {ident}")
    return ids


def _validar_esquema():
    salida = _consultar("schema/fields", {"wt": "json"})
    if _consultar("schema/uniquekey", {"wt": "json"}).get("uniqueKey") != "id":
        raise ErrorIndicePDF("La clave única de Solr debe ser id.")
    campos_solr = salida.get("fields")
    if not isinstance(campos_solr, list):
        raise ErrorIndicePDF("Solr no devolvió los campos del esquema.")
    campos = {
        campo["name"]: campo
        for campo in campos_solr
        if isinstance(campo, dict) and isinstance(campo.get("name"), str)
    }
    for campo in CAMPOS:
        if campo not in campos or not campos[campo].get("stored") or not campos[campo].get("indexed"):
            raise ErrorIndicePDF(f"Campo Solr obligatorio no disponible: {campo}")
    if campos["id"].get("type") != "string" or campos["id"].get("multiValued"):
        raise ErrorIndicePDF("El ID de Solr debe ser una cadena monovalor.")
    for campo in ("categoria", "tipo_fuente"):
        if not campos[campo].get("docValues") or campos[campo].get("multiValued"):
            raise ErrorIndicePDF(f"Faceta incompatible: {campo}")
    for campo in ("titulo", "contenido"):
        if campos[campo].get("type") != "text_es_proyecto":
            raise ErrorIndicePDF(f"Analizador no definitivo en campo {campo}")


def _normalizar_solr(doc: dict) -> dict:
    return {k: (v[0] if isinstance(v, list) and len(v) == 1 else v) for k, v in doc.items()}


def _coincide_documento(actual: dict, documento: dict) -> bool:
    normalizado = _normalizar_solr(actual)
    return all(normalizado.get(campo) == documento[campo] for campo in CAMPOS)


def _preflight(documento: dict):
    validar_documento_pdf(documento)
    _validar_esquema()
    if documento["id"] in _validar_60_mdn():
        raise ConflictoPDF("El ID pertenece al corpus MDN aprobado.")
    actuales = _solr_por_ids([documento["id"]], ",".join(sorted(CAMPOS)))
    if len(actuales) > 1:
        raise ConflictoPDF("Solr devolvió múltiples registros con el mismo ID")
    if actuales:
        if not _coincide_documento(actuales[0], documento):
            raise ConflictoPDF("ID PDF ya existe con contenido o metadatos diferentes; se requiere revisión manual")
        return "existente"
    return "nuevo"


def importar_documento_pdf(
    documento: dict, *, aplicar: bool = False, confirmar: str = "", base_esperada: str | None = None,
) -> dict:
    """Función reutilizable por FastAPI; no importa dependencias HTTP del backend.

    Verifica los 60 MDN y el esquema. Solr solo inserta si el ID aún no existe.
    """
    if aplicar and confirmar != CONFIRMACION:
        raise ErrorIndicePDF(f"Falta confirmación explícita: {CONFIRMACION!r}")
    base = url_solr()
    if base_esperada is not None and base != base_esperada:
        raise ErrorDestinoSolr("La URL de importación debe coincidir con RI_SOLR_URL.")
    actualizacion = f"{base}/{CORE}/update"
    if aplicar:
        proteger_peticion("POST", actualizacion, [documento])
    estado = _preflight(documento)
    if not aplicar:
        return {"estado": "simulacion", "accion": "omitir" if estado == "existente" else "crear", "id": documento["id"]}
    if estado == "existente":
        return {"estado": "ya_indexado", "id": documento["id"], "creado": False}
    _consultar("get", {"getVersions": 1, "wt": "json"})
    url = actualizacion + "?" + urlencode({"overwrite": "true", "failOnVersionConflicts": "true", "wt": "json"})
    creado = True
    try:
        # La versión negativa condiciona el alta a que el ID no exista, incluso en el update log.
        _json_http("POST", url, [{**documento, "_version_": -1}])
    except ConflictoPDF:
        # Una petición concurrente o un commit fallido puede dejar un PDF idéntico sin visibilidad en /select.
        actual = _consultar("get", {
            "id": documento["id"], "fl": ",".join(sorted(CAMPOS)), "wt": "json",
        })["doc"]
        if actual is None or not _coincide_documento(actual, documento):
            raise
        creado = False
    _json_http("POST", actualizacion + "?wt=json", {"commit": {"waitSearcher": True}})
    # Comprobación de estado después de commit, sin reintento automático.
    try:
        verificado = _preflight(documento) == "existente"
    except ConflictoPDF as exc:
        raise ErrorIndicePDF("El PDF cambió antes de poder verificar el commit.") from exc
    if not verificado:
        raise ErrorIndicePDF("No se pudo confirmar el PDF tras el commit; revisar ri manualmente")
    return {"estado": "indexado_verificado", "id": documento["id"], "creado": creado}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archivo", type=Path, help="PDF con texto seleccionable")
    p.add_argument("--titulo", help="Título explícito; de otro modo se deriva del nombre")
    p.add_argument("--categoria", choices=sorted({"JavaScript", "HTML", "CSS", "General"}), default="General")
    p.add_argument("--aplicar", action="store_true", help="Habilita POST únicamente con --confirmar")
    p.add_argument("--solo-documento", action="store_true", help="P07-03: genera JSON, sin conectarse a Solr")
    p.add_argument("--confirmar", default="", help=f'Frase exacta: {CONFIRMACION}')
    p.add_argument("--json-salida", type=Path, help="Guardar documento JSON en archivo NUEVO, no sobrescribe")
    a = p.parse_args(argv)
    try:
        doc = convertir_pdf_a_documento(a.archivo, titulo=a.titulo, categoria=a.categoria)
        if a.json_salida:
            with a.json_salida.open("x", encoding="utf-8") as f:
                json.dump(doc, f, ensure_ascii=False, indent=2)
                f.write("\n")
        if a.solo_documento:
            if a.aplicar:
                raise ErrorIndicePDF("--solo-documento no admite --aplicar")
            resultado = {"estado": "documento_local_generado", "id": doc["id"], "categoria": doc["categoria"], "caracteres": len(doc["contenido"])}
        else:
            resultado = importar_documento_pdf(doc, aplicar=a.aplicar, confirmar=a.confirmar)
        print(json.dumps(resultado, ensure_ascii=False, indent=2))
        return 0
    except (ErrorDocumentoPDF, ErrorIndicePDF, ErrorDestinoSolr, OSError) as e:
        print(f"Importación detenida: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
