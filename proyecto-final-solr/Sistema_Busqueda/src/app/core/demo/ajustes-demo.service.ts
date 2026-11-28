import { Injectable, computed, signal } from '@angular/core';

export type EscenarioDemo = 'normal' | 'cargando' | 'vacio' | 'error' | 'sin-conexion' | 'validacion';

export interface OpcionEscenario {
  valor: EscenarioDemo;
  etiqueta: string;
  descripcion: string;
  icono: string;
}

export const ESCENARIOS_DEMO: OpcionEscenario[] = [
  { valor: 'normal', etiqueta: 'Respuesta normal', descripcion: 'Resultados del corpus de ejemplo.', icono: 'bi-check2-circle' },
  { valor: 'cargando', etiqueta: 'Carga infinita', descripcion: 'La petición nunca termina.', icono: 'bi-hourglass-split' },
  { valor: 'vacio', etiqueta: 'Sin resultados', descripcion: 'Respuestas vacías.', icono: 'bi-inbox' },
  { valor: 'error', etiqueta: 'Error del motor', descripcion: '503 · Solr no disponible.', icono: 'bi-exclamation-octagon' },
  { valor: 'sin-conexion', etiqueta: 'Sin conexión', descripcion: 'El servidor no responde.', icono: 'bi-wifi-off' },
  { valor: 'validacion', etiqueta: 'Datos inválidos', descripcion: '422 · Error de validación.', icono: 'bi-x-octagon' },
];

const LATENCIA_POR_DEFECTO = 250;

/**
 * Ajustes que solo afectan al motor de demostración para revisar
 * estados de la interfaz que con datos reales son difíciles de provocar.
 */
@Injectable({ providedIn: 'root' })
export class AjustesDemoService {
  readonly escenario = signal<EscenarioDemo>('normal');
  readonly latenciaMs = signal(LATENCIA_POR_DEFECTO);
  readonly forzarCorreccion = signal(false);
  readonly sinFragmentos = signal(false);

  readonly modificado = computed(
    () =>
      this.escenario() !== 'normal' ||
      this.latenciaMs() !== LATENCIA_POR_DEFECTO ||
      this.forzarCorreccion() ||
      this.sinFragmentos(),
  );

  readonly version = computed(() => [
    this.escenario(),
    this.latenciaMs(),
    this.forzarCorreccion(),
    this.sinFragmentos(),
  ].join('|'));

  restablecer(): void {
    this.escenario.set('normal');
    this.latenciaMs.set(LATENCIA_POR_DEFECTO);
    this.forzarCorreccion.set(false);
    this.sinFragmentos.set(false);
  }
}
