import os
import unittest
from unittest.mock import patch

from solr_cliente import crear_core_de_prueba, enviar, obtener, solicitar, url_core
from analisis_es.destino_solr import ErrorDestinoSolr, URL_PREDETERMINADA, URLS_LABORATORIO
from pdf_importacion import indexar_pdf_solr as pdf


class DestinoSolrTests(unittest.TestCase):
    def test_default_y_variantes_locales(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(url_core("ri", "select"), URL_PREDETERMINADA + "/ri/select?wt=json")
        for destino in URLS_LABORATORIO:
            with self.subTest(destino=destino), patch.dict(os.environ, {
                "RI_SOLR_URL": destino + "/", "RI_SOLR_LAB": "1",
            }):
                self.assertEqual(url_core("ri", "select"), destino + "/ri/select?wt=json")
                with patch.object(pdf, "_json_http") as http:
                    pdf._consultar("select", {"q": "*:*"})
                    self.assertTrue(http.call_args.args[1].startswith(destino + "/ri/select?"))

    def test_modo_laboratorio_rechaza_produccion_y_destinos_ajenos(self):
        for destino in (URL_PREDETERMINADA, "http://127.0.0.1:8983/solr", "http://otro:8984/solr"):
            with self.subTest(destino=destino), patch.dict(os.environ, {
                "RI_SOLR_URL": destino, "RI_SOLR_LAB": "1",
            }), patch("solr_cliente.abrir_solr") as abrir, patch.object(pdf, "_preflight") as plan:
                with self.assertRaisesRegex(ErrorDestinoSolr, "8984"):
                    obtener("ri", "select")
                with self.assertRaisesRegex(ErrorDestinoSolr, "8984"):
                    enviar("ri", "update", [{"id": "x"}])
                with self.assertRaisesRegex(ErrorDestinoSolr, "8984"):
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
