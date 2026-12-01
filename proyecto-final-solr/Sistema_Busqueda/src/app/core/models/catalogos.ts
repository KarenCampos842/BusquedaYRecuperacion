import { Categoria, TipoFuente } from './api.models';

export const CATEGORIAS: readonly Categoria[] = ['JavaScript', 'HTML', 'CSS', 'General'];

export const TIPOS_FUENTE: readonly TipoFuente[] = ['web', 'pdf'];

export const ETIQUETAS_TIPO_FUENTE: Record<TipoFuente, string> = {
  web: 'Página web',
  pdf: 'PDF',
};

export const LIMITES = {
  consultaMaxima: 200,
  sugerenciaMinima: 3,
  sugerencias: 5,
  sugerenciasMaximas: 8,
  relacionados: 5,
  relacionadosMaximos: 10,
  resultadosPorPagina: 10,
  pdfMaximoBytes: 10 * 1024 * 1024,
} as const;

export function esCategoria(valor: unknown): valor is Categoria {
  return CATEGORIAS.includes(valor as Categoria);
}

export function esTipoFuente(valor: unknown): valor is TipoFuente {
  return TIPOS_FUENTE.includes(valor as TipoFuente);
}
