import { Component, DestroyRef, ElementRef, NgZone, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ImportacionPendienteService } from '../../core/services/importacion-pendiente.service';
import { BarraBusqueda } from '../../shared/barra-busqueda/barra-busqueda';
import { ConstructorBooleano } from '../../shared/constructor-booleano/constructor-booleano';

@Component({
  selector: 'app-pagina-inicio',
  imports: [RouterLink, BarraBusqueda, ConstructorBooleano],
  templateUrl: './inicio.html',
  styleUrl: './inicio.css',
})
export class PaginaInicio {
  private readonly router = inject(Router);
  private readonly importacion = inject(ImportacionPendienteService);
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');

  protected readonly avanzadaVisible = signal(false);
  protected readonly arrastrando = signal(false);
  protected readonly ideas = ['promesas', 'flexbox', 'modelo de caja', 'fetch', 'formularios', 'especificidad'];

  constructor() {
    const zona = inject(NgZone);
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
      }
      const elemento = this.hero().nativeElement;
      let cuadro = 0;

      const mover = (evento: PointerEvent) => {
        if (evento.pointerType !== 'mouse') {
          return;
        }
        cancelAnimationFrame(cuadro);
        cuadro = requestAnimationFrame(() => {
          const limites = elemento.getBoundingClientRect();
          elemento.style.setProperty('--lente-x', `${evento.clientX - limites.left}px`);
          elemento.style.setProperty('--lente-y', `${evento.clientY - limites.top}px`);
          elemento.classList.add('siguiendo');
        });
      };
      const salir = () => {
        cancelAnimationFrame(cuadro);
        elemento.classList.remove('siguiendo');
      };

      zona.runOutsideAngular(() => {
        elemento.addEventListener('pointermove', mover);
        elemento.addEventListener('pointerleave', salir);
      });
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(cuadro);
        elemento.removeEventListener('pointermove', mover);
        elemento.removeEventListener('pointerleave', salir);
      });
    });
  }

  protected alArrastrar(evento: DragEvent, activo: boolean): void {
    evento.preventDefault();
    this.arrastrando.set(activo);
  }

  protected alSoltar(evento: DragEvent): void {
    evento.preventDefault();
    this.arrastrando.set(false);
    const archivo = evento.dataTransfer?.files.item(0);
    if (archivo) {
      this.importacion.guardar(archivo);
    }
    this.router.navigate(['/importar']);
  }
}
