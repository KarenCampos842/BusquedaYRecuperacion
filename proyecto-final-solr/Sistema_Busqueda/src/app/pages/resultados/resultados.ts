import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { Observable, catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

import { AjustesDemoService } from '../../core/demo/ajustes-demo.service';
import { aErrorApi } from '../../core/http/error-api';
import {
  Categoria,
  ParametrosBusqueda,
  RespuestaBusqueda,
  ResultadoBusqueda,
  TipoFuente,
} from '../../core/models/api.models';
import { ETIQUETAS_TIPO_FUENTE, LIMITES } from '../../core/models/catalogos';
import { BusquedaService } from '../../core/services/busqueda.service';
import { ConexionService } from '../../core/services/conexion.service';
import { leerParametrosBusqueda } from '../../core/utils/parametros-busqueda';
import { AyudaSintaxis } from '../../shared/ayuda-sintaxis/ayuda-sintaxis';
import { ConstructorBooleano } from '../../shared/constructor-booleano/constructor-booleano';
import { PanelFacetas } from './components/panel-facetas/panel-facetas';
import { PanelRelacionados } from './components/panel-relacionados/panel-relacionados';
import { TarjetaResultado } from './components/tarjeta-resultado/tarjeta-resultado';

interface EstadoBusqueda {
  fase: 'inicial' | 'cargando' | 'listo' | 'error';
  respuesta: RespuestaBusqueda | null;
  error: string;
}

const MAXIMO_PAGINAS_VISIBLES = 7;

@Component({
  selector: 'app-pagina-resultados',
  imports: [RouterLink, PanelFacetas, TarjetaResultado, PanelRelacionados, ConstructorBooleano, AyudaSintaxis],
  templateUrl: './resultados.html',
  styleUrl: './resultados.css',
})
export class PaginaResultados {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly busqueda = inject(BusquedaService);
  protected readonly conexion = inject(ConexionService);

  private readonly ajustesDemo = inject(AjustesDemoService);
  private readonly reintentos = signal(0);
  private readonly versionDemo$ = toObservable(this.ajustesDemo.version);

  protected readonly parametros = toSignal(this.ruta.queryParamMap.pipe(map(leerParametrosBusqueda)), {
    requireSync: true,
  });
  protected readonly consulta = computed(() => this.parametros().q.trim());

  protected readonly estado = toSignal(
    combineLatest([
      toObservable(this.parametros),
      this.conexion.modoResuelto$,
      toObservable(this.reintentos),
      this.versionDemo$,
    ]).pipe(switchMap(([parametros]) => this.consultar(parametros))),
    { initialValue: { fase: 'cargando', respuesta: null, error: '' } as EstadoBusqueda },
  );

  protected readonly correccion = toSignal(
    combineLatest([
      toObservable(this.consulta).pipe(distinctUntilChanged()),
      this.conexion.modoResuelto$,
      this.versionDemo$,
    ]).pipe(
      switchMap(([consulta]) => this.obtenerCorreccion(consulta)),
    ),
    { initialValue: null },
  );

  protected readonly documentoRelacionado = signal<ResultadoBusqueda | null>(null);
  protected readonly filtrosVisibles = signal(false);
  protected readonly etiquetasTipo = ETIQUETAS_TIPO_FUENTE;

  protected readonly respuesta = computed(() => this.estado().respuesta);
  protected readonly totalPaginas = computed(() => {
    const respuesta = this.respuesta();
    return respuesta ? Math.max(1, Math.ceil(respuesta.total / respuesta.page_size)) : 0;
  });
  protected readonly paginas = computed(() => {
    const total = this.totalPaginas();
    const actual = this.respuesta()?.page ?? 1;
    const inicio = Math.max(1, Math.min(actual - 3, total - MAXIMO_PAGINAS_VISIBLES + 1));
    const fin = Math.min(total, inicio + MAXIMO_PAGINAS_VISIBLES - 1);
    return Array.from({ length: fin - inicio + 1 }, (_, indice) => inicio + indice);
  });
  protected readonly scoreMaximo = computed(() =>
    Math.max(0, ...(this.respuesta()?.results.map((resultado) => resultado.score) ?? [])),
  );
  protected readonly rango = computed(() => {
    const respuesta = this.respuesta();
    if (!respuesta || !respuesta.results.length) {
      return null;
    }
    const desde = (respuesta.page - 1) * respuesta.page_size + 1;
    return { desde, hasta: desde + respuesta.results.length - 1 };
  });
  protected readonly hayFiltros = computed(
    () => this.parametros().categoria.length > 0 || this.parametros().tipo_fuente !== null,
  );

  protected alternarCategoria(categoria: Categoria): void {
    const actuales = this.parametros().categoria;
    const categorias = actuales.includes(categoria)
      ? actuales.filter((valor) => valor !== categoria)
      : [...actuales, categoria];
    this.navegar({ categoria: categorias.length ? categorias : null, page: null });
  }

  protected cambiarTipoFuente(tipo: TipoFuente | null): void {
    this.navegar({ tipo_fuente: tipo, page: null });
  }

  protected limpiarFiltros(): void {
    this.navegar({ categoria: null, tipo_fuente: null, page: null });
  }

  protected irAPagina(pagina: number): void {
    if (pagina < 1 || pagina > this.totalPaginas()) {
      return;
    }
    this.navegar({ page: pagina > 1 ? pagina : null });
    window.scrollTo({ top: 0 });
  }

  protected reintentar(): void {
    this.reintentos.update((valor) => valor + 1);
  }

  private navegar(cambios: Params): void {
    this.router.navigate([], { relativeTo: this.ruta, queryParams: cambios, queryParamsHandling: 'merge' });
  }

  private consultar(parametros: ParametrosBusqueda): Observable<EstadoBusqueda> {
    const q = parametros.q.trim();
    if (!q) {
      return of({ fase: 'inicial', respuesta: null, error: '' });
    }
    if (q.length > LIMITES.consultaMaxima) {
      return of({
        fase: 'error',
        respuesta: null,
        error: `La consulta debe tener entre 1 y ${LIMITES.consultaMaxima} caracteres.`,
      });
    }
    return this.busqueda.buscar({ ...parametros, q }).pipe(
      map((respuesta): EstadoBusqueda => ({ fase: 'listo', respuesta, error: '' })),
      catchError((error: unknown) =>
        of<EstadoBusqueda>({ fase: 'error', respuesta: null, error: aErrorApi(error).message }),
      ),
      startWith<EstadoBusqueda>({ fase: 'cargando', respuesta: null, error: '' }),
    );
  }

  private obtenerCorreccion(consulta: string): Observable<string | null> {
    if (consulta.length < LIMITES.sugerenciaMinima || consulta.length > LIMITES.consultaMaxima) {
      return of(null);
    }
    return this.busqueda.corregir(consulta).pipe(
      map((respuesta): string | null => {
        const sugerida = respuesta.suggested_query?.trim();
        return respuesta.has_correction && sugerida && sugerida.toLowerCase() !== consulta.toLowerCase()
          ? sugerida
          : null;
      }),
      catchError(() => of<string | null>(null)),
      startWith<string | null>(null),
    );
  }
}
