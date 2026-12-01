import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';

import { ActividadService } from '../../core/services/actividad.service';
import { BarraBusqueda } from '../../shared/barra-busqueda/barra-busqueda';
import { EstadoConexion } from '../../shared/estado-conexion/estado-conexion';

const UMBRAL_DESPLAZAMIENTO_PX = 8;

@Component({
  selector: 'app-encabezado',
  imports: [RouterLink, BarraBusqueda, EstadoConexion],
  templateUrl: './encabezado.html',
  styleUrl: './encabezado.css',
  host: { '(window:scroll)': 'alDesplazar()' },
})
export class Encabezado {
  private readonly router = inject(Router);
  protected readonly actividad = inject(ActividadService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((evento) => evento instanceof NavigationEnd),
      map((evento) => evento.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  private readonly arbolUrl = computed(() => this.router.parseUrl(this.url()));

  protected readonly seccion = computed(
    () => this.arbolUrl().root.children['primary']?.segments[0]?.path ?? '',
  );
  protected readonly consulta = computed(() => this.arbolUrl().queryParams['q'] ?? '');
  protected readonly desplazado = signal(false);

  protected alDesplazar(): void {
    const desplazado = window.scrollY > UMBRAL_DESPLAZAMIENTO_PX;
    if (desplazado !== this.desplazado()) {
      this.desplazado.set(desplazado);
    }
  }
}
