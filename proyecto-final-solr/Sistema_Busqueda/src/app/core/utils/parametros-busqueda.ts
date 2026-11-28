import { ParamMap } from '@angular/router';

import { ParametrosBusqueda } from '../models/api.models';
import { esCategoria, esTipoFuente } from '../models/catalogos';

export function leerParametrosBusqueda(parametros: ParamMap): ParametrosBusqueda {
  const tipoFuente = parametros.get('tipo_fuente');
  const pagina = Math.floor(Number(parametros.get('page')));

  return {
    q: parametros.get('q') ?? '',
    categoria: [...new Set(parametros.getAll('categoria'))].filter(esCategoria),
    tipo_fuente: esTipoFuente(tipoFuente) ? tipoFuente : null,
    page: pagina > 0 ? pagina : 1,
  };
}
