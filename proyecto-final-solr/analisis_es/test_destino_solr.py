import os
import unittest
from unittest.mock import patch
from urllib.request import Request

from solr_cliente import crear_core_de_prueba, enviar, obtener, solicitar, url_core
from analisis_es.destino_solr import ErrorDestinoSolr, URL_PREDETERMINADA, abrir_solr
from pdf_importacion import indexar_pdf_solr as pdf


class DestinoSolrTests(unittest.TestCase):
    def test_default_y_variantes_locales(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(url_core("ri", "select"), URL_PREDETERMINADA + "/ri/select?wt=json")
        for destino in ("http://localhost:8984/solr", "http://127.0.0.1:8985/solr",
                        "http://localhost:19083/solr", "http://127.0.0.1:65535/solr"):
            with self.subTest(destino=destino), patch.dict(os.environ, {
                "RI_SOLR_URL": destino + "/", "RI_SOLR_LAB": "1",
            }):
                self.assertEqual(url_core("ri", "select"), destino + "/ri/select?wt=json")
                with patch.object(pdf, "_json_http") as http:
                    pdf._consultar("select", {"q": "*:*"})
                    self.assertTrue(http.call_args.args[1].startswith(destino + "/ri/select?"))

    def test_modo_laboratorio_rechaza_produccion_y_destinos_ajenos(self):
        rechazados = (
            None, URL_PREDETERMINADA, "http://127.0.0.1:8983/solr", "http://localhost:08983/solr",
            "http://otro:8985/solr", "http://localhost.example:8985/solr",
            "http://127.0.0.2:8985/solr", "http://[::1]:8985/solr", "http://2130706433:8985/solr",
            "http://localhost/solr", "http://localhost:0/solr", "http://localhost:65536/solr",
            "https://localhost:8985/solr", "http://user@localhost:8985/solr",
            "http://localhost:8985/solr/ri", "http://localhost:8985/solr?",
            "http://localhost:8985/solr#fragmento", "http://local\thost:8985/solr",
            " http://localhost:8985/solr", "http://localhost:8985/%73olr",
        )
        for destino in rechazados:
            entorno = {"RI_SOLR_LAB": "1"}
            if destino is not None:
                entorno["RI_SOLR_URL"] = destino
            with self.subTest(destino=destino), patch.dict(os.environ, entorno, clear=True), \
                 patch("solr_cliente.abrir_solr") as abrir, patch.object(pdf, "_preflight") as plan:
                with self.assertRaisesRegex(ErrorDestinoSolr, "RI_SOLR_URL"):
                    obtener("ri", "select")
                with self.assertRaisesRegex(ErrorDestinoSolr, "RI_SOLR_URL"):
                    enviar("ri", "update", [{"id": "x"}])
                with self.assertRaisesRegex(ErrorDestinoSolr, "RI_SOLR_URL"):
                    pdf.importar_documento_pdf({}, aplicar=True, confirmar=pdf.CONFIRMACION)
                abrir.assert_not_called()
                plan.assert_not_called()

    def test_escrituras_alternativas_requieren_modo_explicito(self):
        with patch.dict(os.environ, {"RI_SOLR_URL": "http://127.0.0.1:8984/solr", "RI_SOLR_LAB": "0"}), \
             patch("solr_cliente.abrir_solr") as abrir:
            with self.assertRaisesRegex(ErrorDestinoSolr, "RI_SOLR_LAB=1"):
                enviar("ri", "update", [{"id": "x"}])
            with self.assertRaisesRegex(ErrorDestinoSolr, "RI_SOLR_LAB=1"):
                obtener("ri", "sugerencias", {"suggest.buildAll": "true"})
            abrir.assert_not_called()

    def test_protege_indice_y_core_definitivo_en_modo_predeterminado(self):
        with patch.dict(os.environ, {}, clear=True), patch("solr_cliente.abrir_solr") as abrir:
            with self.assertRaisesRegex(ErrorDestinoSolr, "borrar"):
                enviar("ri", "update", {"delete": {"query": "*:*"}})
            with self.assertRaisesRegex(ErrorDestinoSolr, "CoreAdmin"):
                solicitar("GET", URL_PREDETERMINADA + "/admin/cores?action=UNLOAD&core=ri")
            with self.assertRaisesRegex(ErrorDestinoSolr, "solo se permite en laboratorio"):
                obtener("ri", "sugerencias", {"suggest.buildAll": "true"})
            abrir.assert_not_called()

    def test_laboratorio_impide_peticion_directa_a_produccion_y_creacion_docker(self):
        with patch.dict(os.environ, {
            "RI_SOLR_URL": "http://localhost:8984/solr", "RI_SOLR_LAB": "1",
        }), patch("solr_cliente.abrir_solr") as abrir, patch("solr_cliente.subprocess.run") as ejecutar:
            with self.assertRaisesRegex(ErrorDestinoSolr, "destino Solr"):
                solicitar("POST", URL_PREDETERMINADA + "/ri/update", [{"id": "x"}])
            with self.assertRaisesRegex(ErrorDestinoSolr, "Docker"):
                crear_core_de_prueba("ri_analisis_es")
            abrir.assert_not_called()
            ejecutar.assert_not_called()

    def test_laboratorio_bloquea_operaciones_destructivas(self):
        base = "http://127.0.0.1:8985/solr"
        with patch.dict(os.environ, {"RI_SOLR_LAB": "1", "RI_SOLR_URL": base}), \
             patch("solr_cliente.abrir_solr") as abrir:
            for ruta in ("admin/cores/?action=UNLOAD", "admin/%63ores?action=DELETE",
                         "admin/cores?action=UNLOAD&Action=STATUS"):
                with self.subTest(ruta=ruta), self.assertRaisesRegex(ErrorDestinoSolr, "CoreAdmin"):
                    solicitar("GET", f"{base}/{ruta}")
            with self.assertRaisesRegex(ErrorDestinoSolr, "ruta de Solr"):
                solicitar("POST", f"{base}/ri/../admin/cores?action=UNLOAD", [{}])
            with self.assertRaisesRegex(ErrorDestinoSolr, "borrar"):
                enviar("ri", "update", {"delete": {"query": "*:*"}})
            with self.assertRaisesRegex(ErrorDestinoSolr, "borrar"):
                obtener("ri", "update", {"rollback": "true"})
            abrir.assert_not_called()

    def test_transporte_no_usa_proxies_ni_sigue_redirecciones(self):
        origen = Request("http://127.0.0.1:8985/solr/ri/select")
        with patch.dict(os.environ, {"HTTP_PROXY": "http://127.0.0.1:9999"}), \
             patch("analisis_es.destino_solr.build_opener") as construir:
            abrir_solr(origen, timeout=5)
            proxy, redireccion = construir.call_args.args
            self.assertEqual(proxy.proxies, {})
            for codigo in (301, 302, 303, 307, 308):
                self.assertIsNone(redireccion.redirect_request(
                    origen, None, codigo, "redirect", {}, URL_PREDETERMINADA + "/ri/select",
                ))
            construir.return_value.open.assert_called_once_with(origen, timeout=5)
