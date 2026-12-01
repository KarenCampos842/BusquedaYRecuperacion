import { Injectable, inject } from '@angular/core';
import { NEVER, Observable, defer, delay, of, switchMap, throwError, timer } from 'rxjs';

import { CodigoErrorCliente, ErrorApi } from '../http/error-api';
import {
  DatosImportacion,
  DocumentoResumen,
  ParametrosBusqueda,
  RespuestaBusqueda,
  RespuestaCorreccion,
  RespuestaImportacion,
  RespuestaRelacionados,
  RespuestaSugerencias,
  ValorFaceta,
} from '../models/api.models';
import { LIMITES } from '../models/catalogos';
import { FuenteDatos } from '../services/fuente-datos';
import { AjustesDemoService } from './ajustes-demo.service';
import { distanciaEdicion, esPalabraVacia, normalizar, obtenerRaices, obtenerRaiz } from './analisis-texto';
import { OPERADORES_BOOLEANOS, TerminoConsulta, analizarConsulta } from './consulta-booleana';
import { CORPUS_DEMO, DocumentoDemo, SINONIMOS_DEMO, SUGERENCIAS_DEMO } from './corpus-demo';

interface EntradaIndice {
  documento: DocumentoDemo;
  raicesTitulo: string[];
  raicesContenido: string[];
}

interface TerminoExpandido extends TerminoConsulta {
  sinonimos: string[];
}

const PESO_TITULO = 4;
const PESO_SINONIMO = 0.6;
const PALABRAS_FRAGMENTO = 30;

/**
 * Simula las respuestas de FastAPI con un corpus local
 * para trabajar la interfaz cuando el backend no está disponible.
 */
@Injectable({ providedIn: 'root' })
export class MotorDemoService extends FuenteDatos {
  private readonly ajustes = inject(AjustesDemoService);
  private documentos = [...CORPUS_DEMO];
  private indice = this.indexar();
  private vocabulario = this.construirVocabulario();

  buscar(parametros: ParametrosBusqueda): Observable<RespuestaBusqueda> {
    return this.segunEscenario(
      () => ({
        query: parametros.q.trim(),
        total: 0,
        page: parametros.page,
        page_size: LIMITES.resultadosPorPagina,
        results: [],
        facets: { categoria: [], tipo_fuente: [] },
      }),
      () => this.buscarEnCorpus(parametros),
    );
  }

  private buscarEnCorpus({ q, categoria, tipo_fuente, page }: ParametrosBusqueda): Observable<RespuestaBusqueda> {
    const consulta = q.trim();
    if (!consulta || consulta.length > LIMITES.consultaMaxima) {
      return this.fallar(
        'VALIDATION_ERROR',
        `El parámetro 'q' es obligatorio y debe tener entre 1 y ${LIMITES.consultaMaxima} caracteres.`,
        422,
      );
    }

    const terminos = this.expandir(consulta);
    const coincidencias = this.indice
      .map((entrada) => ({ documento: entrada.documento, score: this.puntuar(entrada, terminos) }))
      .filter((c): c is { documento: DocumentoDemo; score: number } => c.score !== null);

    const cumpleCategoria = (d: DocumentoDemo) => !categoria.length || categoria.includes(d.categoria);
    const cumpleTipo = (d: DocumentoDemo) => !tipo_fuente || d.tipo_fuente === tipo_fuente;

    const filtradas = coincidencias
      .filter((c) => cumpleCategoria(c.documento) && cumpleTipo(c.documento))
      .sort((a, b) => b.score - a.score);

    const raicesResaltadas = new Set(
      terminos
        .filter((t) => t.operador !== 'excluido')
        .flatMap((t) => [t.termino, ...t.sinonimos])
        .flatMap(obtenerRaices),
    );
    const inicio = (page - 1) * LIMITES.resultadosPorPagina;

    return this.responder({
      query: consulta,
      total: filtradas.length,
      page,
      page_size: LIMITES.resultadosPorPagina,
      results: filtradas.slice(inicio, inicio + LIMITES.resultadosPorPagina).map(({ documento, score }) => ({
        ...this.resumir(documento, score),
        snippet: this.ajustes.sinFragmentos() ? '' : this.construirFragmento(documento.contenido, raicesResaltadas),
      })),
      facets: {
        categoria: this.contar(coincidencias.filter((c) => cumpleTipo(c.documento)).map((c) => c.documento.categoria)),
        tipo_fuente: this.contar(
          coincidencias.filter((c) => cumpleCategoria(c.documento)).map((c) => c.documento.tipo_fuente),
        ),
      },
    });
  }

  sugerir(consulta: string, limite: number = LIMITES.sugerencias): Observable<RespuestaSugerencias> {
    const prefijo = normalizar(consulta.trim());
    if (prefijo.length < LIMITES.sugerenciaMinima) {
      return this.fallar('VALIDATION_ERROR', `Escribe al menos ${LIMITES.sugerenciaMinima} letras.`, 422);
    }
    const maximo = Math.min(Math.max(1, limite), LIMITES.sugerenciasMaximas);
    const candidatas = [...SUGERENCIAS_DEMO, ...this.vocabulario.values()];
    const sugerencias = [...new Set(candidatas)]
      .filter((texto) => {
        const normalizado = normalizar(texto);
        return normalizado.startsWith(prefijo) || normalizado.includes(` ${prefijo}`);
      })
      .slice(0, maximo);
    return this.responder({ query: consulta, suggestions: sugerencias });
  }

  corregir(consulta: string): Observable<RespuestaCorreccion> {
    if (consulta.trim().length < LIMITES.sugerenciaMinima) {
      return this.fallar('VALIDATION_ERROR', `Escribe al menos ${LIMITES.sugerenciaMinima} letras.`, 422);
    }
    let corregida = false;
    const propuesta = consulta.replace(/[\p{L}\p{N}]+/gu, (palabra) => {
      const normalizada = normalizar(palabra);
      const esConocida =
        OPERADORES_BOOLEANOS.has(palabra) ||
        normalizada.length < 4 ||
        esPalabraVacia(normalizada) ||
        this.esRaizConocida(obtenerRaiz(normalizada)) ||
        SINONIMOS_DEMO.some((grupo) => grupo.includes(normalizada));
      const candidata = esConocida ? null : this.buscarPalabraCercana(normalizada);
      if (!candidata) {
        return palabra;
      }
      corregida = true;
      return candidata;
    });

    if (!corregida && this.ajustes.forzarCorreccion()) {
      const alternativa = this.proponerAlternativa(consulta);
      return this.responder({
        query: consulta,
        has_correction: alternativa !== null,
        suggested_query: alternativa,
        alternatives: alternativa ? [alternativa] : [],
      });
    }

    return this.responder({
      query: consulta,
      has_correction: corregida,
      suggested_query: corregida ? propuesta : null,
      alternatives: corregida ? [propuesta] : [],
    });
  }

  obtenerRelacionados(id: string, limite: number = LIMITES.relacionados): Observable<RespuestaRelacionados> {
    return this.segunEscenario(
      () => ({ source_id: id, related: [] }),
      () => this.relacionadosEnCorpus(id, limite),
    );
  }

  importarPdf(datos: DatosImportacion): Observable<RespuestaImportacion> {
    return this.segunEscenario(null, () => this.indexarPdf(datos));
  }

  private relacionadosEnCorpus(id: string, limite: number): Observable<RespuestaRelacionados> {
    const base = this.indice.find((entrada) => entrada.documento.id === id);
    if (!base) {
      return this.fallar('NOT_FOUND', 'El documento solicitado no existe en el índice.', 404);
    }
    const raicesBase = new Set([...base.raicesTitulo, ...base.raicesContenido]);
    const maximo = Math.min(Math.max(1, limite), LIMITES.relacionadosMaximos);

    const relacionados = this.indice
      .filter((entrada) => entrada.documento.id !== id)
      .map((entrada) => {
        const raices = new Set([...entrada.raicesTitulo, ...entrada.raicesContenido]);
        const compartidas = [...raices].filter((raiz) => raicesBase.has(raiz)).length;
        const similitud = compartidas / (raices.size + raicesBase.size - compartidas);
        const misma = entrada.documento.categoria === base.documento.categoria ? 0.1 : 0;
        return { documento: entrada.documento, score: Math.round((similitud + misma) * 1000) / 100 };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, maximo)
      .map((r) => this.resumir(r.documento, r.score));

    return this.responder({ source_id: id, related: relacionados });
  }

  private indexarPdf({ archivo, titulo, categoria }: DatosImportacion): Observable<RespuestaImportacion> {
    if (!archivo.name.toLowerCase().endsWith('.pdf')) {
      return this.fallar('UNSUPPORTED_MEDIA_TYPE', 'Solo se aceptan archivos con extensión .pdf.', 415);
    }
    if (archivo.size === 0) {
      return this.fallar('INVALID_QUERY', 'El archivo PDF está vacío.', 400);
    }
    if (archivo.size > LIMITES.pdfMaximoBytes) {
      return this.fallar('INVALID_QUERY', 'El archivo supera el tamaño máximo de 10 MB.', 400);
    }

    const tituloFinal = titulo?.trim() || archivo.name.replace(/\.pdf$/i, '');
    const documento: DocumentoDemo = {
      id: `pdf:${this.calcularHash(`${archivo.name}:${archivo.size}`)}`,
      titulo: tituloFinal,
      url: null,
      categoria: categoria ?? 'General',
      tipo_fuente: 'pdf',
      fuente: 'PDF local',
      contenido: `Documento PDF importado: ${tituloFinal}. En modo de demostración solo se indexan el título y los metadatos del archivo.`,
    };

    const existente = this.documentos.find((d) => d.id === documento.id);
    if (existente) {
      if (existente.titulo !== documento.titulo || existente.categoria !== documento.categoria) {
        return this.fallar('PDF_ID_CONFLICT', 'El PDF ya existe con metadatos diferentes.', 409);
      }
    } else {
      this.documentos = [...this.documentos, documento];
      this.indice = this.indexar();
      this.vocabulario = this.construirVocabulario();
    }

    const { id, categoria: categoriaFinal, tipo_fuente, fuente } = documento;
    return this.responder({
      status: 'indexed',
      created: !existente,
      document: { id, titulo: tituloFinal, categoria: categoriaFinal, tipo_fuente, fuente },
    });
  }

  private segunEscenario<T>(vacio: (() => T) | null, normal: () => Observable<T>): Observable<T> {
    return defer(() => {
      switch (this.ajustes.escenario()) {
        case 'cargando':
          return NEVER;
        case 'vacio':
          return vacio ? this.responder(vacio()) : normal();
        case 'error':
          return this.fallar('SOLR_UNAVAILABLE', 'No fue posible conectar con Apache Solr.', 503);
        case 'sin-conexion':
          return this.fallar('NETWORK_ERROR', 'No fue posible conectar con el servidor de búsqueda.', 0);
        case 'validacion':
          return this.fallar('VALIDATION_ERROR', 'Faltó un dato obligatorio o se envió con formato incorrecto.', 422);
        default:
          return normal();
      }
    });
  }

  private proponerAlternativa(consulta: string): string | null {
    const palabras = consulta.match(/[\p{L}\p{N}]+/gu) ?? [];
    const objetivo = palabras
      .filter((palabra) => !OPERADORES_BOOLEANOS.has(palabra))
      .sort((a, b) => b.length - a.length)[0];
    if (!objetivo) {
      return null;
    }
    const normalizada = normalizar(objetivo);
    let mejor: { palabra: string; distancia: number } | null = null;
    for (const [clave, original] of this.vocabulario) {
      if (clave === normalizada) {
        continue;
      }
      const distancia = distanciaEdicion(normalizada, clave);
      if (!mejor || distancia < mejor.distancia) {
        mejor = { palabra: original, distancia };
      }
    }
    return mejor ? consulta.replace(objetivo, mejor.palabra) : null;
  }

  private expandir(consulta: string): TerminoExpandido[] {
    return analizarConsulta(consulta).map((termino) => {
      const raiz = obtenerRaiz(termino.termino);
      const grupo = SINONIMOS_DEMO.find((g) => g.some((palabra) => obtenerRaiz(palabra) === raiz));
      return { ...termino, sinonimos: grupo?.filter((palabra) => obtenerRaiz(palabra) !== raiz) ?? [] };
    });
  }

  private puntuar(entrada: EntradaIndice, terminos: TerminoExpandido[]): number | null {
    let total = 0;
    let hayOpcionales = false;
    let cumpleOpcional = false;

    for (const termino of terminos) {
      const directo = this.pesar(entrada, termino.termino);
      const porSinonimo = Math.max(0, ...termino.sinonimos.map((s) => this.pesar(entrada, s)));
      const valor = directo + porSinonimo * PESO_SINONIMO;
      const coincide = valor > 0;

      if (termino.operador === 'excluido') {
        if (coincide) {
          return null;
        }
        continue;
      }
      if (termino.operador === 'obligatorio' && !coincide) {
        return null;
      }
      if (termino.operador === 'opcional') {
        hayOpcionales = true;
        cumpleOpcional ||= coincide;
      }
      total += valor;
    }

    if (total === 0 || (hayOpcionales && !cumpleOpcional)) {
      return null;
    }
    return Math.round(Math.log1p(total) * 220) / 100;
  }

  private pesar(entrada: EntradaIndice, texto: string): number {
    const raices = obtenerRaices(texto);
    if (!raices.length) {
      return 0;
    }
    const frecuencia = (lista: string[]) =>
      Math.min(...raices.map((raiz) => lista.filter((r) => r === raiz).length));
    return frecuencia(entrada.raicesTitulo) * PESO_TITULO + frecuencia(entrada.raicesContenido);
  }

  private construirFragmento(contenido: string, raices: ReadonlySet<string>): string {
    const palabras = contenido.split(/\s+/);
    const coincide = (palabra: string) => raices.has(obtenerRaiz(palabra.replace(/[^\p{L}\p{N}]/gu, '')));
    const primera = palabras.findIndex(coincide);
    if (primera < 0) {
      return '';
    }
    const inicio = Math.max(0, primera - 8);
    const fin = Math.min(palabras.length, inicio + PALABRAS_FRAGMENTO);
    const fragmento = palabras
      .slice(inicio, fin)
      .map((palabra) => (coincide(palabra) ? palabra.replace(/[\p{L}\p{N}]+/u, (p) => `<em>${p}</em>`) : palabra))
      .join(' ');
    return `${inicio > 0 ? '...' : ''}${fragmento}${fin < palabras.length ? '...' : ''}`;
  }

  private contar(valores: string[]): ValorFaceta[] {
    const conteo = new Map<string, number>();
    valores.forEach((valor) => conteo.set(valor, (conteo.get(valor) ?? 0) + 1));
    return [...conteo]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count);
  }

  private resumir(documento: DocumentoDemo, score: number): DocumentoResumen {
    const { id, titulo, url, categoria, tipo_fuente, fuente } = documento;
    return { id, titulo, url, categoria, tipo_fuente, fuente, score };
  }

  private esRaizConocida(raiz: string): boolean {
    return this.indice.some((e) => e.raicesTitulo.includes(raiz) || e.raicesContenido.includes(raiz));
  }

  private buscarPalabraCercana(palabra: string): string | null {
    const tolerancia = palabra.length > 6 ? 2 : 1;
    let mejor: { palabra: string; distancia: number } | null = null;
    for (const [normalizada, original] of this.vocabulario) {
      if (Math.abs(normalizada.length - palabra.length) > tolerancia) {
        continue;
      }
      const distancia = distanciaEdicion(palabra, normalizada);
      if (distancia <= tolerancia && (!mejor || distancia < mejor.distancia)) {
        mejor = { palabra: original, distancia };
      }
    }
    return mejor?.palabra ?? null;
  }

  private indexar(): EntradaIndice[] {
    return this.documentos.map((documento) => ({
      documento,
      raicesTitulo: obtenerRaices(documento.titulo),
      raicesContenido: obtenerRaices(documento.contenido),
    }));
  }

  private construirVocabulario(): Map<string, string> {
    const vocabulario = new Map<string, string>();
    for (const { titulo, contenido } of this.documentos) {
      const palabras = `${titulo} ${contenido}`.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
      palabras
        .filter((palabra) => palabra.length > 3 && !esPalabraVacia(normalizar(palabra)))
        .forEach((palabra) => {
          const clave = normalizar(palabra);
          if (!vocabulario.has(clave)) {
            vocabulario.set(clave, palabra);
          }
        });
    }
    return vocabulario;
  }

  private calcularHash(texto: string): string {
    let a = 0x811c9dc5;
    let b = 0x01000193;
    for (const caracter of texto) {
      const codigo = caracter.codePointAt(0) ?? 0;
      a = Math.imul(a ^ codigo, 0x01000193) >>> 0;
      b = Math.imul(b ^ codigo, 0x5bd1e995) >>> 0;
    }
    return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`.slice(0, 12);
  }

  private responder<T>(valor: T): Observable<T> {
    return of(valor).pipe(delay(this.ajustes.latenciaMs()));
  }

  private fallar(codigo: CodigoErrorCliente, mensaje: string, estado: number): Observable<never> {
    return timer(this.ajustes.latenciaMs()).pipe(
      switchMap(() => throwError(() => new ErrorApi(codigo, mensaje, estado))),
    );
  }
}
