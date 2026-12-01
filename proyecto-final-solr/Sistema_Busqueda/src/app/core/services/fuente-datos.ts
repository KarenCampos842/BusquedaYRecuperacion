import { Observable } from 'rxjs';

import {
  DatosImportacion,
  ParametrosBusqueda,
  RespuestaBusqueda,
  RespuestaCorreccion,
  RespuestaImportacion,
  RespuestaRelacionados,
  RespuestaSugerencias,
} from '../models/api.models';

export abstract class FuenteDatos {
  abstract buscar(parametros: ParametrosBusqueda): Observable<RespuestaBusqueda>;
  abstract sugerir(consulta: string, limite?: number): Observable<RespuestaSugerencias>;
  abstract corregir(consulta: string): Observable<RespuestaCorreccion>;
  abstract obtenerRelacionados(id: string, limite?: number): Observable<RespuestaRelacionados>;
  abstract importarPdf(datos: DatosImportacion): Observable<RespuestaImportacion>;
}
