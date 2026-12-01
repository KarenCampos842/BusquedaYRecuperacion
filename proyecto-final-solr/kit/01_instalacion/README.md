# Instalación

Para montar el proyecto final en un contenedor y volumen nuevos, usa la [guía de instalación en Windows](../../docs/instalacion_windows.md).

Arranque: `docker compose up -d`

Solr Admin: `http://localhost:8983/`

Verificación: `python scripts/verificar_solr.py`

Detener: `docker compose down`

En una instalación nueva, `solr-precreate` copia el [configset del proyecto](../../configuracion_solr/README.md)
desde `/proyecto-config` al core `ri` en el volumen `solr_data`.
Al recrear el contenedor, conserva el mismo volumen montado en `/var/solr`.
`docker compose down -v` elimina ese volumen junto con el core, los documentos y los diccionarios.

Si el volumen ya contiene `ri`, Solr usa la configuración almacenada en ese
volumen. La [validación del laboratorio](../../configuracion_solr/README.md#validar-el-autocompletado-en-el-laboratorio)
explica cómo aplicar solo el componente actualizado a un core existente en 8984.
