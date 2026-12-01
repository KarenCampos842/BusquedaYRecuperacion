import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, filter, finalize, timeout } from 'rxjs';

import { environment } from '../../../environments/environment';
import { aErrorApi } from '../http/error-api';
import { RespuestaSalud } from '../models/api.models';

export type ModoDatos = 'verificando' | 'api' | 'demo';

export type ModoResuelto = Exclude<ModoDatos, 'verificando'>;

@Injectable({ providedIn: 'root' })
export class ConexionService {
  private readonly http = inject(HttpClient);
  private temporizador?: ReturnType<typeof setTimeout>;

  readonly modo = signal<ModoDatos>('verificando');
  readonly comprobando = signal(false);
  readonly detalle = signal('Comprobando la conexión con el backend.');

  readonly modoResuelto$ = toObservable(this.modo).pipe(
    filter((modo): modo is ModoResuelto => modo !== 'verificando'),
    distinctUntilChanged(),
  );

  constructor() {
    switch (environment.modoDatos) {
      case 'api':
        this.modo.set('api');
        this.detalle.set('Conectado al backend de FastAPI.');
        break;
      case 'demo':
        this.activarDemo('El modo de demostración está fijado en la configuración.');
        break;
      default:
        this.verificar();
    }
  }

  verificar(): void {
    if (environment.modoDatos !== 'auto' || this.comprobando()) {
      return;
    }
    clearTimeout(this.temporizador);
    this.comprobando.set(true);

    this.http
      .get<RespuestaSalud>(`${environment.apiUrl}/health`)
      .pipe(
        timeout(environment.tiempoEsperaSaludMs),
        finalize(() => this.comprobando.set(false)),
      )
      .subscribe({
        next: (salud) =>
          salud.status === 'ok'
            ? this.activarApi(salud.core)
            : this.activarDemo('No se detectó el backend de FastAPI con Apache Solr.'),
        error: (error: unknown) =>
          this.activarDemo(
            aErrorApi(error).codigo === 'SOLR_UNAVAILABLE'
              ? 'FastAPI está activo, pero Apache Solr no responde.'
              : 'No se detectó el backend de FastAPI.',
          ),
      });
  }

  private activarApi(core: string): void {
    this.modo.set('api');
    this.detalle.set(`Conectado a Apache Solr a través de FastAPI (core «${core}»).`);
  }

  private activarDemo(motivo: string): void {
    this.modo.set('demo');
    this.detalle.set(`${motivo} Se muestran datos de demostración.`);
    if (environment.modoDatos === 'auto') {
      this.temporizador = setTimeout(() => this.verificar(), environment.intervaloReintentoMs);
    }
  }
}
