import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { TimeoutError, catchError, throwError } from 'rxjs';

import { CodigoError, CuerpoError } from '../models/api.models';

export type CodigoErrorCliente = CodigoError | 'NETWORK_ERROR' | 'UNKNOWN_ERROR';

const MENSAJES_POR_ESTADO: Record<number, string> = {
  400: 'La solicitud no es válida. Revisa los datos e intenta de nuevo.',
  404: 'No se encontró el recurso solicitado.',
  415: 'El tipo de archivo no es compatible. Solo se aceptan archivos PDF.',
  422: 'Faltan datos obligatorios o tienen un formato incorrecto.',
  503: 'El motor de búsqueda no está disponible en este momento.',
};

const MENSAJE_SIN_CONEXION = 'No fue posible conectar con el servidor de búsqueda.';
const MENSAJE_GENERICO = 'Ocurrió un problema al procesar la solicitud. Intenta de nuevo.';

export class ErrorApi extends Error {
  constructor(
    readonly codigo: CodigoErrorCliente,
    mensaje: string,
    readonly estado: number,
  ) {
    super(mensaje);
    this.name = 'ErrorApi';
  }
}

function esCuerpoError(cuerpo: unknown): cuerpo is CuerpoError {
  const error = (cuerpo as CuerpoError | null)?.error;
  return typeof error?.message === 'string' && typeof error?.code === 'string';
}

export function aErrorApi(error: unknown): ErrorApi {
  if (error instanceof ErrorApi) {
    return error;
  }
  if (error instanceof TimeoutError) {
    return new ErrorApi('NETWORK_ERROR', MENSAJE_SIN_CONEXION, 0);
  }
  if (error instanceof HttpErrorResponse) {
    if (esCuerpoError(error.error)) {
      return new ErrorApi(error.error.error.code, error.error.error.message, error.status);
    }
    if (error.status === 0) {
      return new ErrorApi('NETWORK_ERROR', MENSAJE_SIN_CONEXION, 0);
    }
    return new ErrorApi('UNKNOWN_ERROR', MENSAJES_POR_ESTADO[error.status] ?? MENSAJE_GENERICO, error.status);
  }
  return new ErrorApi('UNKNOWN_ERROR', MENSAJE_GENERICO, 0);
}

export const errorApiInterceptor: HttpInterceptorFn = (solicitud, siguiente) =>
  siguiente(solicitud).pipe(catchError((error: unknown) => throwError(() => aErrorApi(error))));
