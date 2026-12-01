"""Comprueba el core ri en el destino Solr configurado, solo con GET."""

import json
from pathlib import Path
import sys
from urllib.request import Request

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from analisis_es.destino_solr import ErrorDestinoSolr, abrir_solr, proteger_peticion, url_solr


def main():
    try:
        base = url_solr()
        url = f"{base}/admin/cores?action=STATUS&core=ri&indexInfo=false&wt=json"
        proteger_peticion("GET", url)
        with abrir_solr(Request(url), timeout=5) as respuesta:
            datos = json.load(respuesta)
        if not datos.get("status", {}).get("ri") or datos.get("initFailures", {}).get("ri"):
            raise ValueError("El core ri no está disponible.")
    except (ErrorDestinoSolr, OSError, ValueError) as error:
        raise SystemExit(f"ERROR: {error}") from error
    print(f"OK: Solr y core ri disponibles en {base}.")


if __name__ == "__main__":
    main()
