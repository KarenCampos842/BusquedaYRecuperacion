import { Component, inject, signal } from '@angular/core';

import { AjustesDemoService, ESCENARIOS_DEMO, EscenarioDemo } from '../../core/demo/ajustes-demo.service';
import { ConexionService } from '../../core/services/conexion.service';

@Component({
  selector: 'app-herramientas-demo',
  templateUrl: './herramientas-demo.html',
  styleUrl: './herramientas-demo.css',
  host: { '(document:keydown.escape)': 'abierto.set(false)' },
})
export class HerramientasDemo {
  protected readonly conexion = inject(ConexionService);
  protected readonly ajustes = inject(AjustesDemoService);

  protected readonly escenarios = ESCENARIOS_DEMO;
  protected readonly abierto = signal(false);

  protected elegirEscenario(escenario: EscenarioDemo): void {
    this.ajustes.escenario.set(escenario);
  }

  protected cambiarLatencia(evento: Event): void {
    this.ajustes.latenciaMs.set(Number((evento.target as HTMLInputElement).value));
  }

  protected cambiarInterruptor(ajuste: 'forzarCorreccion' | 'sinFragmentos', evento: Event): void {
    this.ajustes[ajuste].set((evento.target as HTMLInputElement).checked);
  }
}
