import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  DatosImportacion,
  ParametrosBusqueda,
  RespuestaBusqueda,
  RespuestaCorreccion,
  RespuestaImportacion,
  RespuestaRelacionados,
  RespuestaSugerencias,
} from '../models/api.models';
import { LIMITES } from '../models/catalogos';
import { FuenteDatos } from './fuente-datos';

@Injectable({ providedIn: 'root' })
export class ClienteApiService extends FuenteDatos {
  private readonly http = inject(HttpClient);
  private readonly urlBase = environment.apiUrl;

  buscar({ q, categoria, tipo_fuente, page }: ParametrosBusqueda): Observable<RespuestaBusqueda> {
    let params = new HttpParams().set('q', q).set('page', page);
    categoria.forEach((valor) => (params = params.append('categoria', valor)));
    if (tipo_fuente) {
      params = params.set('tipo_fuente', tipo_fuente);
    }
    return this.http.get<RespuestaBusqueda>(`${this.urlBase}/search`, { params });
  }

  sugerir(consulta: string, limite: number = LIMITES.sugerencias): Observable<RespuestaSugerencias> {
    const params = new HttpParams().set('q', consulta).set('limit', limite);
    return this.http.get<RespuestaSugerencias>(`${this.urlBase}/suggest`, { params });
  }

  corregir(consulta: string): Observable<RespuestaCorreccion> {
    const params = new HttpParams().set('q', consulta);
    return this.http.get<RespuestaCorreccion>(`${this.urlBase}/spellcheck`, { params });
  }

  obtenerRelacionados(id: string, limite: number = LIMITES.relacionados): Observable<RespuestaRelacionados> {
    const params = new HttpParams().set('limit', limite);
    return this.http.get<RespuestaRelacionados>(
      `${this.urlBase}/documents/${encodeURIComponent(id)}/related`,
      { params },
    );
  }

  importarPdf({ archivo, titulo, categoria }: DatosImportacion): Observable<RespuestaImportacion> {
    const formulario = new FormData();
    formulario.append('file', archivo, archivo.name);
    if (titulo?.trim()) {
      formulario.append('titulo', titulo.trim());
    }
    if (categoria) {
      formulario.append('categoria', categoria);
    }
    return this.http.post<RespuestaImportacion>(`${this.urlBase}/documents/pdf`, formulario);
  }
}
