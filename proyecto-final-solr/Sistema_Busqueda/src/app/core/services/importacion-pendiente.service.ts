import { Injectable, signal } from '@angular/core';

/** Conserva el archivo soltado fuera de la página de importación hasta que esta lo recoja. */
@Injectable({ providedIn: 'root' })
export class ImportacionPendienteService {
  private readonly archivo = signal<File | null>(null);

  guardar(archivo: File): void {
    this.archivo.set(archivo);
  }

  tomar(): File | null {
    const archivo = this.archivo();
    this.archivo.set(null);
    return archivo;
  }
}
