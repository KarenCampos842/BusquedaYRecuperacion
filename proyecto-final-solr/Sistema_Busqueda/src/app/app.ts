import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { Encabezado } from './layout/encabezado/encabezado';
import { PiePagina } from './layout/pie-pagina/pie-pagina';
import { HerramientasDemo } from './shared/herramientas-demo/herramientas-demo';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Encabezado, PiePagina, HerramientasDemo],
  templateUrl: './app.html',
})
export class App {}
