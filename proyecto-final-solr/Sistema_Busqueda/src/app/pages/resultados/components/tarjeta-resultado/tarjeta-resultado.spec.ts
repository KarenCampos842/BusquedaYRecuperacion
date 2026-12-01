import { TestBed } from '@angular/core/testing';

import { TarjetaResultado } from './tarjeta-resultado';

describe('TarjetaResultado: fragmento', () => {
  function renderizar(snippet: string): HTMLElement {
    const fixture = TestBed.createComponent(TarjetaResultado);
    const tarjeta: HTMLElement = fixture.nativeElement;
    tarjeta.style.width = '240px';
    fixture.componentRef.setInput('resultado', {
      id: 'guia-javascript',
      titulo: 'Guía de JavaScript',
      url: null,
      categoria: 'JavaScript',
      tipo_fuente: 'web',
      fuente: 'MDN Web Docs',
      score: 1,
      snippet,
    });
    fixture.detectChanges();
    return tarjeta.querySelector<HTMLElement>('.resultado-fragmento')!;
  }

  it('limita un fragmento largo a cuatro líneas y conserva el resaltado', () => {
    const fragmento = renderizar('<em>JavaScript</em> ' + 'guía de referencia '.repeat(40));
    const alturaLinea = parseFloat(getComputedStyle(fragmento).lineHeight);

    expect(fragmento.clientHeight).toBeCloseTo(4 * alturaLinea, 0);
    expect(fragmento.scrollHeight).toBeGreaterThan(fragmento.clientHeight);
    expect(fragmento.querySelector('mark')?.textContent).toBe('JavaScript');
  });

  it('muestra completo un fragmento corto y representa el HTML ajeno como texto', () => {
    const html = '<img src=x onerror=alert(1)>';
    const fragmento = renderizar('<em>JavaScript</em> ' + html);

    expect(fragmento.clientHeight).toBe(fragmento.scrollHeight);
    expect(fragmento.textContent).toContain(html);
    expect(fragmento.querySelector('img')).toBeNull();
  });
});
