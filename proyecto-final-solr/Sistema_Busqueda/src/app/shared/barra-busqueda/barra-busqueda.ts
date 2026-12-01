import {
  Component,
  DestroyRef,
  NgZone,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { LIMITES } from '../../core/models/catalogos';
import { BusquedaService } from '../../core/services/busqueda.service';

interface SugerenciaVisible {
  texto: string;
  escrito: string;
  complemento: string;
}

const ESPERA_SUGERENCIAS_MS = 250;
const PASO_ESCRITURA_MS = 70;
const PLACEHOLDER_BASE = 'Busca en MDN: promesas, flexbox AND grid, "modelo de caja"';
const EJEMPLOS_PLACEHOLDER = [
  'promesas en JavaScript',
  'flexbox AND grid',
  '"modelo de caja"',
  'elemento NOT formulario',
  'variables css',
];

/** Genera el texto de un placeholder que se escribe y se borra letra por letra. */
class EscrituraAnimada {
  private indice = 0;
  private letras = 0;
  private pausa = 0;
  private borrando = false;

  constructor(private readonly ejemplos: string[]) {}

  avanzar(): string {
    const ejemplo = this.ejemplos[this.indice];
    if (this.pausa > 0) {
      this.pausa--;
    } else if (!this.borrando && this.letras < ejemplo.length) {
      this.letras++;
    } else if (!this.borrando) {
      this.borrando = true;
      this.pausa = 26;
    } else if (this.letras > 0) {
      this.letras--;
    } else {
      this.borrando = false;
      this.indice = (this.indice + 1) % this.ejemplos.length;
      this.pausa = 6;
    }
    return ejemplo.slice(0, this.letras);
  }
}

let siguienteId = 0;

@Component({
  selector: 'app-barra-busqueda',
  templateUrl: './barra-busqueda.html',
  styleUrl: './barra-busqueda.css',
  host: { class: 'd-block' },
})
export class BarraBusqueda {
  private readonly router = inject(Router);
  private readonly busqueda = inject(BusquedaService);
  private readonly escritura = new Subject<string>();

  readonly consultaInicial = input('');
  readonly grande = input(false);

  protected readonly idCampo = `busqueda-${++siguienteId}`;
  protected readonly idLista = `${this.idCampo}-sugerencias`;
  protected readonly idError = `${this.idCampo}-error`;
  protected readonly longitudMaxima = LIMITES.consultaMaxima;

  protected readonly placeholder = signal(PLACEHOLDER_BASE);
  protected readonly consulta = linkedSignal(() => this.consultaInicial());
  protected readonly abierta = signal(false);
  protected readonly indiceActivo = signal(-1);
  protected readonly error = signal('');

  private readonly sugerencias = toSignal(
    this.escritura.pipe(
      map((texto) => texto.trim()),
      debounceTime(ESPERA_SUGERENCIAS_MS),
      distinctUntilChanged(),
      switchMap((texto) =>
        texto.length >= LIMITES.sugerenciaMinima
          ? this.busqueda.sugerir(texto).pipe(
              map((respuesta) => respuesta.suggestions),
              catchError(() => of<string[]>([])),
            )
          : of<string[]>([]),
      ),
    ),
    { initialValue: [] },
  );

  protected readonly sugerenciasVisibles = computed<SugerenciaVisible[]>(() => {
    const escrito = this.consulta().trim();
    return this.sugerencias().map((texto) =>
      texto.toLowerCase().startsWith(escrito.toLowerCase())
        ? { texto, escrito: texto.slice(0, escrito.length), complemento: texto.slice(escrito.length) }
        : { texto, escrito: '', complemento: texto },
    );
  });

  protected readonly mostrarSugerencias = computed(
    () => this.abierta() && this.sugerenciasVisibles().length > 0,
  );

  protected readonly opcionActiva = computed(() =>
    this.mostrarSugerencias() && this.indiceActivo() >= 0 ? `${this.idLista}-${this.indiceActivo()}` : null,
  );

  constructor() {
    const zona = inject(NgZone);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (!this.grande() || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
      }
      const escritura = new EscrituraAnimada(EJEMPLOS_PLACEHOLDER);
      const intervalo = zona.runOutsideAngular(() =>
        setInterval(() => this.placeholder.set(`Busca ${escritura.avanzar()}`), PASO_ESCRITURA_MS),
      );
      destroyRef.onDestroy(() => clearInterval(intervalo));
    });
  }

  protected alEscribir(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.consulta.set(valor);
    this.error.set('');
    this.indiceActivo.set(-1);
    this.abierta.set(true);
    this.escritura.next(valor);
  }

  protected alPresionarTecla(evento: KeyboardEvent): void {
    const total = this.sugerenciasVisibles().length;
    switch (evento.key) {
      case 'ArrowDown':
        if (!total) {
          return;
        }
        evento.preventDefault();
        this.abierta.set(true);
        this.indiceActivo.update((indice) => (indice + 1) % total);
        break;
      case 'ArrowUp':
        if (!total) {
          return;
        }
        evento.preventDefault();
        this.indiceActivo.update((indice) => (indice <= 0 ? total - 1 : indice - 1));
        break;
      case 'Enter':
        if (this.mostrarSugerencias() && this.indiceActivo() >= 0) {
          evento.preventDefault();
          this.elegir(this.sugerenciasVisibles()[this.indiceActivo()].texto);
        }
        break;
      case 'Escape':
        this.abierta.set(false);
        this.indiceActivo.set(-1);
        break;
    }
  }

  protected elegir(texto: string): void {
    this.consulta.set(texto);
    this.buscar();
  }

  protected buscar(evento?: Event): void {
    evento?.preventDefault();
    const consulta = this.consulta().trim();
    if (!consulta) {
      this.error.set('Escribe al menos un término para buscar.');
      return;
    }
    this.abierta.set(false);
    this.indiceActivo.set(-1);
    this.escritura.next('');
    this.router.navigate(['/buscar'], { queryParams: { q: consulta } });
  }
}
