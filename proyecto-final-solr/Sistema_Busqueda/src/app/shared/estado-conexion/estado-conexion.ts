import { Component, computed, inject } from '@angular/core';

import { ConexionService } from '../../core/services/conexion.service';

@Component({
  selector: 'app-estado-conexion',
  templateUrl: './estado-conexion.html',
  styleUrl: './estado-conexion.css',
})
export class EstadoConexion {
  protected readonly conexion = inject(ConexionService);

  protected readonly etiqueta = computed(() => {
    switch (this.conexion.modo()) {
      case 'api':
        return 'Solr conectado';
      case 'demo':
        return this.conexion.comprobando() ? 'Buscando backend…' : 'Modo demostración';
      default:
        return 'Comprobando backend…';
    }
  });
}
