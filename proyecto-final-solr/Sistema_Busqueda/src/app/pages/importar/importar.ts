import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';

import { aErrorApi } from '../../core/http/error-api';
import { Categoria, DocumentoIndexado, RespuestaImportacion } from '../../core/models/api.models';
import { CATEGORIAS, LIMITES, esCategoria } from '../../core/models/catalogos';
import { BusquedaService } from '../../core/services/busqueda.service';
import { ConexionService } from '../../core/services/conexion.service';
import { ImportacionPendienteService } from '../../core/services/importacion-pendiente.service';
import { InsigniaCategoria } from '../../shared/insignia-categoria/insignia-categoria';

const BYTES_POR_MB = 1024 * 1024;

@Component({
  selector: 'app-pagina-importar',
  imports: [DecimalPipe, InsigniaCategoria],
  templateUrl: './importar.html',
  styleUrl: './importar.css',
})
export class PaginaImportar {
  private readonly busqueda = inject(BusquedaService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly campoArchivo = viewChild.required<ElementRef<HTMLInputElement>>('campoArchivo');
  protected readonly conexion = inject(ConexionService);

  protected readonly categorias = CATEGORIAS;
  protected readonly tamanoMaximoMb = LIMITES.pdfMaximoBytes / BYTES_POR_MB;

  protected readonly archivo = signal<File | null>(null);
  protected readonly titulo = signal('');
  protected readonly categoria = signal<Categoria>('General');
  protected readonly arrastrando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal('');
  protected readonly importacion = signal<RespuestaImportacion | null>(null);

  constructor() {
    const pendiente = inject(ImportacionPendienteService).tomar();
    if (pendiente) {
      afterNextRender(() => this.asignarArchivo(pendiente));
    }
  }

  protected alSeleccionar(evento: Event): void {
    this.asignarArchivo((evento.target as HTMLInputElement).files?.item(0) ?? null);
  }

  protected alArrastrar(evento: DragEvent, activo: boolean): void {
    evento.preventDefault();
    this.arrastrando.set(activo);
  }

  protected alSoltar(evento: DragEvent): void {
    evento.preventDefault();
    this.arrastrando.set(false);
    this.asignarArchivo(evento.dataTransfer?.files.item(0) ?? null);
  }

  protected alCambiarTitulo(evento: Event): void {
    this.titulo.set((evento.target as HTMLInputElement).value);
  }

  protected alCambiarCategoria(evento: Event): void {
    const valor = (evento.target as HTMLSelectElement).value;
    if (esCategoria(valor)) {
      this.categoria.set(valor);
    }
  }

  protected tamanoEnMb(bytes: number): number {
    return bytes / BYTES_POR_MB;
  }

  protected enviar(evento: Event): void {
    evento.preventDefault();
    const archivo = this.archivo();
    if (!archivo) {
      this.error.set('Selecciona un archivo PDF para continuar.');
      return;
    }

    this.enviando.set(true);
    this.error.set('');
    this.busqueda
      .importarPdf({ archivo, titulo: this.titulo(), categoria: this.categoria() })
      .pipe(
        finalize(() => this.enviando.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (respuesta) => this.importacion.set(respuesta),
        error: (error: unknown) => this.error.set(aErrorApi(error).message),
      });
  }

  protected buscarIndexado(documento: DocumentoIndexado): void {
    this.router.navigate(['/buscar'], { queryParams: { q: documento.titulo, tipo_fuente: 'pdf' } });
  }

  protected reiniciar(): void {
    this.importacion.set(null);
    this.archivo.set(null);
    this.titulo.set('');
    this.categoria.set('General');
    this.error.set('');
    this.campoArchivo().nativeElement.value = '';
  }

  private asignarArchivo(archivo: File | null): void {
    this.importacion.set(null);
    if (!archivo) {
      return;
    }
    const problema = this.validar(archivo);
    this.error.set(problema);
    this.archivo.set(problema ? null : archivo);
    if (problema) {
      this.campoArchivo().nativeElement.value = '';
    }
  }

  private validar(archivo: File): string {
    if (!archivo.name.toLowerCase().endsWith('.pdf') || (archivo.type && archivo.type !== 'application/pdf')) {
      return 'Solo se aceptan archivos con extensión .pdf.';
    }
    if (archivo.size === 0) {
      return 'El archivo está vacío.';
    }
    if (archivo.size > LIMITES.pdfMaximoBytes) {
      return `El archivo supera el tamaño máximo de ${this.tamanoMaximoMb} MB.`;
    }
    return '';
  }
}
