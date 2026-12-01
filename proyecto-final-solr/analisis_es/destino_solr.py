"""Destino HTTP y límites del flujo de reconstrucción de Solr."""

import os
from urllib.parse import parse_qs, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener, urlopen

URL_PREDETERMINADA = "http://localhost:8983/solr"
URLS_LABORATORIO = {"http://127.0.0.1:8984/solr", "http://localhost:8984/solr"}


class ErrorDestinoSolr(RuntimeError):
    pass


def es_laboratorio() -> bool:
    modo = os.environ.get("RI_SOLR_LAB", "0")
    if modo not in {"0", "1"}:
        raise ErrorDestinoSolr("RI_SOLR_LAB debe ser 0 o 1.")
    return modo == "1"


def url_solr() -> str:
    base = os.environ.get("RI_SOLR_URL", URL_PREDETERMINADA).rstrip("/")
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
    if es_laboratorio() and base not in URLS_LABORATORIO:
        raise ErrorDestinoSolr("RI_SOLR_LAB=1 exige localhost o 127.0.0.1 en el puerto 8984.")
    return base


def proteger_peticion(metodo: str, url: str, cuerpo=None) -> None:
    base = url_solr()
    if not url.startswith(base + "/"):
        raise ErrorDestinoSolr("La petición no apunta al destino Solr configurado.")
    ruta, _, consulta = url[len(base):].partition("?")
    parametros = {k.lower(): v for k, v in parse_qs(consulta).items()}
    acciones = {v.upper() for v in parametros.get("action", [])}
    construye = bool(parametros.keys() & {
        "suggest.build", "suggest.buildall", "suggest.reload", "suggest.reloadall",
        "spellcheck.build", "spellcheck.reload",
    })
    if ruta == "/admin/cores" and (acciones - {"STATUS", "RELOAD"} or metodo.upper() != "GET" or cuerpo is not None):
        raise ErrorDestinoSolr("CoreAdmin solo admite STATUS y RELOAD en este cliente.")
    escritura = metodo.upper() not in {"GET", "HEAD"} or cuerpo is not None or construye or "RELOAD" in acciones
    if escritura and base != URL_PREDETERMINADA and not es_laboratorio():
        raise ErrorDestinoSolr("Para escribir fuera del destino predeterminado se requiere RI_SOLR_LAB=1.")
    if ruta.startswith("/ri/update") and escritura:
        if not isinstance(cuerpo, list) and not (isinstance(cuerpo, dict) and set(cuerpo) == {"commit"}):
            raise ErrorDestinoSolr("En ri solo se permiten lotes de documentos y commit; no se permite borrar.")
    if ruta in {"/ri/sugerencias", "/ri/spell", "/ri/ortografia"} and construye and not es_laboratorio():
        raise ErrorDestinoSolr("La construcción manual de diccionarios de ri solo se permite en laboratorio.")


class _SinRedireccion(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def abrir_solr(peticion, *, timeout: int, directo: bool = False):
    """Evita proxies y redirecciones en destinos alternativos o si se exige acceso directo."""
    if directo or not peticion.full_url.startswith(URL_PREDETERMINADA + "/"):
        return build_opener(ProxyHandler({}), _SinRedireccion()).open(peticion, timeout=timeout)
    return urlopen(peticion, timeout=timeout)
