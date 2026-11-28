import { Component } from '@angular/core';

@Component({
  selector: 'app-ayuda-sintaxis',
  template: `
    <dl class="sintaxis mb-0">
      <dt><code>a AND b</code></dt>
      <dd>Ambos términos</dd>
      <dt><code>a OR b</code></dt>
      <dd>Cualquiera de los dos</dd>
      <dt><code>a NOT b</code></dt>
      <dd>Excluye el segundo término</dd>
      <dt><code>"a b"</code></dt>
      <dd>Frase exacta</dd>
      <dt><code>(a OR b) AND c</code></dt>
      <dd>Agrupa condiciones</dd>
    </dl>
    <p class="nota">Los operadores se escriben en mayúsculas.</p>
  `,
  styles: `
    .sintaxis {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.45rem 0.85rem;
      font-size: 0.875rem;
    }

    dt {
      font-weight: 400;
      white-space: nowrap;
    }

    dd {
      margin: 0;
      color: var(--color-tinta-suave);
    }

    .nota {
      margin: 0.85rem 0 0;
      color: var(--color-tinta-suave);
      font-size: 0.8125rem;
    }
  `,
})
export class AyudaSintaxis {}
