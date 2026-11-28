import { Injectable, inject } from '@angular/core';
import { Observable, catchError, defer, finalize, switchMap, take, throwError } from 'rxjs';

import { MotorDemoService } from '../demo/motor-demo.service';
import { aErrorApi } from '../http/error-api';
import {
  DatosImportacion,
  ParametrosBusqueda,
  RespuestaBusqueda,
  RespuestaCorreccion,
  RespuestaImportacion,
  RespuestaRelacionados,
  RespuestaSugerencias,
} from '../models/api.models';
import { ActividadService } from './actividad.service';
import { ClienteApiService } from './cliente-api.service';
import { ConexionService } from './conexion.service';
import { FuenteDatos } from './fuente-datos';

/**
 * Punto único de acceso a los datos: usa FastAPI cuando el backend responde
 * y el motor de demostración mientras no está disponible.
 */
@Injectable({ providedIn: 'root' })
export class BusquedaService {
  private readonly conexion = inject(ConexionService);
  private readonly api = inject(ClienteApiService);
  private readonly demo = inject(MotorDemoService);
  private readonly actividad = inject(ActividadService);

  buscar(parametros: ParametrosBusqueda): Observable<RespuestaBusqueda> {
    return this.ejecutar((fuente) => fuente.buscar(parametros));
  }

  sugerir(consulta: string, limite?: number): Observable<RespuestaSugerencias> {
    return this.ejecutar((fuente) => fuente.sugerir(consulta, limite), false);
  }

  corregir(consulta: string): Observable<RespuestaCorreccion> {
    return this.ejecutar((fuente) => fuente.corregir(consulta), false);
  }

  obtenerRelacionados(id: string, limite?: number): Observable<RespuestaRelacionados> {
    return this.ejecutar((fuente) => fuente.obtenerRelacionados(id, limite));
  }

  importarPdf(datos: DatosImportacion): Observable<RespuestaImportacion> {
    return this.ejecutar((fuente) => fuente.importarPdf(datos));
  }

  private ejecutar<T>(operacion: (fuente: FuenteDatos) => Observable<T>, mostrarActividad = true): Observable<T> {
    const peticion = this.conexion.modoResuelto$.pipe(
      take(1),
      switchMap((modo) => operacion(modo === 'api' ? this.api : this.demo)),
      catchError((error: unknown) => {
        const errorApi = aErrorApi(error);
        if (errorApi.codigo === 'NETWORK_ERROR') {
          this.conexion.verificar();
        }
        return throwError(() => errorApi);
      }),
    );
    if (!mostrarActividad) {
      return peticion;
    }
    return defer(() => {
      this.actividad.iniciar();
      return peticion.pipe(finalize(() => this.actividad.terminar()));
    });
  }
}
