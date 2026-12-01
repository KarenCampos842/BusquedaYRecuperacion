"""Configuración centralizada del backend FastAPI mediante variables de entorno."""
from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Permite leer variables desde un archivo .env e ignora claves extra
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_title: str = "API de Búsqueda y Recuperación - Proyecto Final"
    app_version: str = "1.0.0"

    # Establece la direccion base de Solr, el core a usar y el tiempo maximo de espera
    solr_base_url: str = "http://localhost:8983/solr"
    solr_core: str = "ri"
    solr_timeout_seconds: float = 10.0

    # Establece el peso del titulo (x4) sobre el contenido (x1) en eDisMax
    edismax_qf: str = "titulo^4 contenido^1"
    edismax_pf: str = "titulo^6 contenido^2"

    # Establece el tamano fijo de pagina en 10 resultados
    page_size: int = 10

    # Establece el limite maximo de 10 MB para subir archivos PDF
    max_pdf_size_bytes: int = 10 * 1024 * 1024

    # Permite peticiones desde el servidor local de Angular
    cors_origins: list[str] = ["http://localhost:4200", "http://127.0.0.1:4200"]


settings = Settings()
