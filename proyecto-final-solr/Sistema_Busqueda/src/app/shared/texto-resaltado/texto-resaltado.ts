import { Component, computed, input } from '@angular/core';

import { parsearSnippet } from '../../core/utils/snippet';

@Component({
  selector: 'app-texto-resaltado',
  template: `@for (segmento of segmentos(); track $index) {@if (segmento.resaltado) {<mark>{{ segmento.texto }}</mark>} @else {<span>{{ segmento.texto }}</span>}}`,
})
export class TextoResaltado {
  readonly snippet = input.required<string>();

  protected readonly segmentos = computed(() => parsearSnippet(this.snippet()));
}
