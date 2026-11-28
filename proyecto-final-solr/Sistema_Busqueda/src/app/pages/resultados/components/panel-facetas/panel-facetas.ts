import { Component, computed, input, output } from '@angular/core';

import { Categoria, FacetasBusqueda, TipoFuente } from '../../../../core/models/api.models';
import { ETIQUETAS_TIPO_FUENTE, TIPOS_FUENTE, esCategoria } from '../../../../core/models/catalogos';
import { InsigniaCategoria } from '../../../../shared/insignia-categoria/insignia-categoria';

interface OpcionFaceta<T> {
  valor: T;
  total: number;
}

@Component({
  selector: 'app-panel-facetas',
  imports: [InsigniaCategoria],
  templateUrl: './panel-facetas.html',
  styleUrl: './panel-facetas.css',
  host: { class: 'd-block' },
})
export class PanelFacetas {
  readonly facetas = input<FacetasBusqueda | null>(null);
  readonly categorias = input<Categoria[]>([]);
  readonly tipoFuente = input<TipoFuente | null>(null);
  readonly deshabilitado = input(false);

  readonly alternarCategoria = output<Categoria>();
  readonly cambiarTipoFuente = output<TipoFuente | null>();
  readonly limpiar = output<void>();

  protected readonly etiquetasTipo = ETIQUETAS_TIPO_FUENTE;

  protected readonly opcionesCategoria = computed<OpcionFaceta<Categoria>[]>(() => {
    const opciones = (this.facetas()?.categoria ?? [])
      .filter((faceta) => esCategoria(faceta.value))
      .map((faceta) => ({ valor: faceta.value as Categoria, total: faceta.count }));
    const faltantes = this.categorias()
      .filter((categoria) => !opciones.some((opcion) => opcion.valor === categoria))
      .map((categoria) => ({ valor: categoria, total: 0 }));
    return [...opciones, ...faltantes];
  });

  protected readonly opcionesTipo = computed<OpcionFaceta<TipoFuente>[]>(() => {
    const conteos = this.facetas()?.tipo_fuente ?? [];
    return TIPOS_FUENTE.map((tipo) => ({
      valor: tipo,
      total: conteos.find((faceta) => faceta.value === tipo)?.count ?? 0,
    }));
  });

  protected readonly totalTipos = computed(() =>
    this.opcionesTipo().reduce((suma, opcion) => suma + opcion.total, 0),
  );

  protected readonly hayFiltros = computed(() => this.categorias().length > 0 || this.tipoFuente() !== null);
}
