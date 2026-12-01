export type Categoria = 'JavaScript' | 'HTML' | 'CSS' | 'General';

export type TipoFuente = 'web' | 'pdf';

export type CodigoError =
  | 'INVALID_QUERY'
  | 'NOT_FOUND'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'PDF_ID_CONFLICT'
  | 'VALIDATION_ERROR'
  | 'SOLR_UNAVAILABLE';

export interface RespuestaSalud {
  status: 'ok';
  solr: 'connected';
  core: string;
}

export interface DocumentoResumen {
  id: string;
  titulo: string;
  url: string | null;
  categoria: Categoria;
  tipo_fuente: TipoFuente;
  fuente: string;
  score: number;
}

export interface ResultadoBusqueda extends DocumentoResumen {
  snippet: string;
}

export interface ValorFaceta {
  value: string;
  count: number;
}

export interface FacetasBusqueda {
  categoria: ValorFaceta[];
  tipo_fuente: ValorFaceta[];
}

export interface RespuestaBusqueda {
  query: string;
  total: number;
  page: number;
  page_size: number;
  results: ResultadoBusqueda[];
  facets: FacetasBusqueda;
}

export interface RespuestaSugerencias {
  query: string;
  suggestions: string[];
}

export interface RespuestaCorreccion {
  query: string;
  has_correction: boolean;
  suggested_query: string | null;
  alternatives: string[];
}

export interface RespuestaRelacionados {
  source_id: string;
  related: DocumentoResumen[];
}

export interface DocumentoIndexado {
  id: string;
  titulo: string;
  categoria: Categoria;
  tipo_fuente: TipoFuente;
  fuente: string;
}

export interface RespuestaImportacion {
  status: 'indexed';
  created?: boolean;
  document: DocumentoIndexado;
}

export interface CuerpoError {
  error: {
    code: CodigoError;
    message: string;
    details: unknown;
  };
}

export interface ParametrosBusqueda {
  q: string;
  categoria: Categoria[];
  tipo_fuente: TipoFuente | null;
  page: number;
}

export interface DatosImportacion {
  archivo: File;
  titulo?: string;
  categoria?: Categoria;
}
