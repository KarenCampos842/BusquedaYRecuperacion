import { DecimalPipe } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, input, output, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Observable, catchError, map, of, startWith, switchMap } from 'rxjs';

import { aErrorApi } from '../../../../core/http/error-api';
import { DocumentoResumen, ResultadoBusqueda } from '../../../../core/models/api.models';
import { BusquedaService } from '../../../../core/services/busqueda.service';
import { InsigniaCategoria } from '../../../../shared/insignia-categoria/insignia-categoria';

interface EstadoRelacionados {
  cargando: boolean;
  documentos: DocumentoResumen[];
  error: string;
}

const SIN_DATOS: EstadoRelacionados = { cargando: false, documentos: [], error: '' };

@Component({
  selector: 'app-panel-relacionados',
  imports: [DecimalPipe, InsigniaCategoria],
  templateUrl: './panel-relacionados.html',
  styleUrl: './panel-relacionados.css',
})
export class PanelRelacionados {
  private readonly busqueda = inject(BusquedaService);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  readonly documento = input<ResultadoBusqueda | null>(null);
  readonly cerrado = output<void>();

  protected readonly estado = toSignal(
    toObservable(this.documento).pipe(switchMap((documento) => this.cargar(documento))),
    { initialValue: SIN_DATOS },
  );
  protected readonly vacio = computed(() => {
    const estado = this.estado();
    return !estado.cargando && !estado.error && estado.documentos.length === 0;
  });

  constructor() {
    effect(() => {
      const dialogo = this.dialogo().nativeElement;
      if (this.documento() && !dialogo.open) {
        dialogo.showModal();
      } else if (!this.documento() && dialogo.open) {
        dialogo.close();
      }
    });
  }

  protected cerrar(): void {
    this.dialogo().nativeElement.close();
  }

  protected alHacerClic(evento: MouseEvent): void {
    if (evento.target === this.dialogo().nativeElement) {
      this.cerrar();
    }
  }

  private cargar(documento: ResultadoBusqueda | null): Observable<EstadoRelacionados> {
    if (!documento) {
      return of(SIN_DATOS);
    }
    return this.busqueda.obtenerRelacionados(documento.id).pipe(
      map((respuesta) => ({ ...SIN_DATOS, documentos: respuesta.related })),
      catchError((error: unknown) => of({ ...SIN_DATOS, error: aErrorApi(error).message })),
      startWith({ ...SIN_DATOS, cargando: true }),
    );
  }
}
