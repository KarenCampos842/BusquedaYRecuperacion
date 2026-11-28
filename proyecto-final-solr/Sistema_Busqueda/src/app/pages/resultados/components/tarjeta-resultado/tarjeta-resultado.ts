import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';

import { ResultadoBusqueda } from '../../../../core/models/api.models';
import { ETIQUETAS_TIPO_FUENTE } from '../../../../core/models/catalogos';
import { InsigniaCategoria } from '../../../../shared/insignia-categoria/insignia-categoria';
import { TextoResaltado } from '../../../../shared/texto-resaltado/texto-resaltado';

@Component({
  selector: 'app-tarjeta-resultado',
  imports: [DecimalPipe, InsigniaCategoria, TextoResaltado],
  templateUrl: './tarjeta-resultado.html',
  styleUrl: './tarjeta-resultado.css',
  host: { class: 'd-block' },
})
export class TarjetaResultado {
  readonly resultado = input.required<ResultadoBusqueda>();
  readonly scoreMaximo = input(0);

  readonly verRelacionados = output<ResultadoBusqueda>();

  protected readonly etiquetasTipo = ETIQUETAS_TIPO_FUENTE;

  protected readonly proporcion = computed(() => {
    const maximo = this.scoreMaximo();
    return maximo > 0 ? Math.min(100, (this.resultado().score / maximo) * 100) : 0;
  });
}
