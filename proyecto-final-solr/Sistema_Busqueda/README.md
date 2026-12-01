# Sistema de Búsqueda - Frontend

Interfaz en Angular del sistema de búsqueda. Se comunica con la API de FastAPI descrita en `contrato_api_v1.md`.

## Requisitos

- Node.js 20 o superior
- npm

## Instalación

Desde la carpeta del proyecto:

```bash
npm install
```

## Ejecución

```bash
npm start
```

Abrir `http://localhost:4200/` en el navegador.

## Conexión con el backend

1. Levantar FastAPI en `http://127.0.0.1:8000`, con las rutas bajo `/api/v1`.
2. Iniciar el frontend con `npm start`.

Si el backend no está disponible, la aplicación funciona con datos de demostración y lo indica en el encabezado.
Revisa el backend cada 20 segundos y cambia a los datos reales en cuanto responde, sin recargar la página.

En modo demostración aparece el botón "Herramientas demo" en la esquina inferior derecha. Sirve para simular
cargas, errores y resultados vacíos.

## Compilación para producción

```bash
npm run build
```

Los archivos quedan en `dist/Sistema_Busqueda/browser`. La URL de la API se configura en
`src/environments/environment.ts`, y FastAPI debe permitir ese origen en su configuración de CORS.

## Pruebas

```bash
npm test
```
