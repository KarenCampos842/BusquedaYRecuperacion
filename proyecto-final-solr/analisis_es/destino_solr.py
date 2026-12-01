"""Destino HTTP y límites del flujo de reconstrucción de Solr."""

import os
import re
from urllib.parse import parse_qs, unquote, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener

URL_PREDETERMINADA = "http://localhost:8983/solr"
_URL_LABORATORIO = re.compile(r"http://(?:127\.0\.0\.1|localhost):([1-9][0-9]{0,4})/solr")


class ErrorDestinoSolr(RuntimeError):
    pass


def es_laboratorio() -> bool:
    modo = os.environ.get("RI_SOLR_LAB", "0")
    if modo not in {"0", "1"}:
        raise ErrorDestinoSolr("RI_SOLR_LAB debe ser 0 o 1.")
    return modo == "1"


def url_solr() -> str:
    base = os.environ.get("RI_SOLR_URL", URL_PREDETERMINADA).rstrip("/")
    if es_laboratorio():
        coincidencia = _URL_LABORATORIO.fullmatch(base)
        puerto = int(coincidencia[1]) if coincidencia else 0
        if puerto == 8983 or not 1 <= puerto <= 65535:
            raise ErrorDestinoSolr(
                "RI_SOLR_LAB=1 exige RI_SOLR_URL con HTTP, localhost o 127.0.0.1 "
                "y un puerto explícito entre 1 y 65535, distinto de 8983, con ruta /solr."
            )
        return base

    try:
        destino = urlsplit(base)
        valida = (destino.scheme in {"http", "https"} and destino.hostname
                  and destino.port != 0 and destino.username is None
                  and not destino.query and not destino.fragment and destino.path == "/solr"
                  and not any(c.isspace() for c in base) and "?" not in base and "#" not in base)
    except ValueError:
        valida = False
    if not valida:
        raise ErrorDestinoSolr("RI_SOLR_URL debe ser una URL HTTP(S) base con ruta /solr.")
    return base


def proteger_peticion(metodo: str, url: str, cuerpo=None) -> None:
    base = url_solr()
    if not url.startswith(base + "/"):
        raise ErrorDestinoSolr("La petición no apunta al destino Solr configurado.")
    ruta, _, consulta = url[len(base):].partition("?")
    ruta = unquote(ruta)
    segmentos = ruta[1:].rstrip("/").split("/")
    if (any(segmento in {"", ".", ".."} for segmento in segmentos)
            or any(c in ruta for c in "\\?#;%") or any(c.isspace() for c in url)):
        raise ErrorDestinoSolr("La ruta de Solr contiene segmentos ambiguos.")
    ruta = ruta.rstrip("/")
    parametros = parse_qs(consulta, keep_blank_values=True)
    nombres = {k.lower() for k in parametros}
    acciones = {v.upper() for k, valores in parametros.items() if k.lower() == "action" for v in valores}
    construye = bool(nombres & {
        "suggest.build", "suggest.buildall", "suggest.reload", "suggest.reloadall",
        "spellcheck.build", "spellcheck.reload",
    })
    if ruta == "/admin/cores" and (acciones - {"STATUS", "RELOAD"} or metodo.upper() != "GET" or cuerpo is not None):
        raise ErrorDestinoSolr("CoreAdmin solo admite STATUS y RELOAD en este cliente.")
    escritura = metodo.upper() not in {"GET", "HEAD"} or cuerpo is not None or construye or "RELOAD" in acciones
    if escritura and base != URL_PREDETERMINADA and not es_laboratorio():
        raise ErrorDestinoSolr("Para escribir fuera del destino predeterminado se requiere RI_SOLR_LAB=1.")
    if ruta.startswith("/ri/update"):
        lote = isinstance(cuerpo, list) and all(isinstance(doc, dict) for doc in cuerpo)
        commit = isinstance(cuerpo, dict) and set(cuerpo) == {"commit"}
        comandos_no_permitidos = {"rollback", "optimize", "stream.body", "stream.url", "stream.file"}
        if metodo.upper() != "POST" or nombres & comandos_no_permitidos or not (lote or commit):
            raise ErrorDestinoSolr("En ri solo se permiten lotes de documentos y commit; no se permite borrar.")
    if ruta in {"/ri/sugerencias", "/ri/spell", "/ri/ortografia"} and construye and not es_laboratorio():
        raise ErrorDestinoSolr("La construcción manual de diccionarios de ri solo se permite en laboratorio.")


class _SinRedireccion(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def abrir_solr(peticion, *, timeout: int):
    """Conecta directamente al destino validado y nunca sigue redirecciones."""
    return build_opener(ProxyHandler({}), _SinRedireccion()).open(peticion, timeout=timeout)
