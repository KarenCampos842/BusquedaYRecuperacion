import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-insignia-categoria',
  template: `<span [class]="'categoria categoria-' + variante()">{{ categoria() }}</span>`,
})
export class InsigniaCategoria {
  readonly categoria = input.required<string>();

  protected readonly variante = computed(() => {
    const valor = this.categoria().toLowerCase();
    return ['javascript', 'html', 'css'].includes(valor) ? valor : 'general';
  });
}
