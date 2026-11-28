import { connect } from 'node:net';

const BACKEND = { host: '127.0.0.1', port: 8000 };
const ESPERA_MS = 800;

function backendDisponible() {
  return new Promise((resolver) => {
    const socket = connect(BACKEND);
    const terminar = (disponible) => {
      socket.destroy();
      resolver(disponible);
    };
    socket.setTimeout(ESPERA_MS);
    socket.once('connect', () => terminar(true));
    socket.once('timeout', () => terminar(false));
    socket.once('error', () => terminar(false));
  });
}

export default {
  '/api': {
    target: `http://${BACKEND.host}:${BACKEND.port}`,
    secure: false,
    changeOrigin: true,
    bypass: async (solicitud, respuesta) => {
      if (!respuesta || !solicitud.url?.endsWith('/health') || (await backendDisponible())) {
        return undefined;
      }
      respuesta.writeHead(200, { 'Content-Type': 'application/json' });
      respuesta.end(JSON.stringify({ status: 'offline', solr: 'disconnected', core: null }));
      return solicitud.url;
    },
  },
};
