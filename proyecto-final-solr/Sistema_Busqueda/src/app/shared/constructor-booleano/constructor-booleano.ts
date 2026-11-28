import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { LIMITES } from '../../core/models/catalogos';
import { PartesConsulta, construirConsulta } from '../../core/utils/construir-consulta';

interface CampoConstructor {
  clave: keyof PartesConsulta;
  etiqueta: string;
  ayuda: string;
  ejemplo: string;
}

let siguienteId = 0;

@Component({
  selector: 'app-constructor-booleano',
  templateUrl: './constructor-booleano.html',
  styleUrl: './constructor-booleano.css',
  host: { class: 'd-block' },
})
export class ConstructorBooleano {
  private readonly router = inject(Router);

  protected readonly prefijo = `constructor-${++siguienteId}`;
  protected readonly partes = signal<PartesConsulta>({ todas: '', alguna: '', ninguna: '', frase: '' });
  protected readonly consulta = computed(() => construirConsulta(this.partes()));
  protected readonly error = signal('');

  protected readonly campos: CampoConstructor[] = [
    { clave: 'todas', etiqueta: 'Todas estas palabras', ayuda: 'AND', ejemplo: 'promesas async' },
    { clave: 'frase', etiqueta: 'Esta frase exacta', ayuda: '" "', ejemplo: 'modelo de caja' },
    { clave: 'alguna', etiqueta: 'Alguna de estas palabras', ayuda: 'OR', ejemplo: 'flexbox grid' },
    { clave: 'ninguna', etiqueta: 'Ninguna de estas palabras', ayuda: 'NOT', ejemplo: 'formulario' },
  ];

  protected actualizar(clave: keyof PartesConsulta, evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.partes.update((partes) => ({ ...partes, [clave]: valor }));
    this.error.set('');
  }

  protected buscar(evento: Event): void {
    evento.preventDefault();
    const consulta = this.consulta();
    if (!consulta) {
      this.error.set('Escribe al menos una palabra o frase que deba aparecer.');
      return;
    }
    if (consulta.length > LIMITES.consultaMaxima) {
      this.error.set(`La consulta no puede superar ${LIMITES.consultaMaxima} caracteres.`);
      return;
    }
    this.router.navigate(['/buscar'], { queryParams: { q: consulta } });
  }
}
