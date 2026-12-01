import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Sistema de Búsqueda',
    loadComponent: () => import('./pages/inicio/inicio').then((m) => m.PaginaInicio),
  },
  {
    path: 'buscar',
    title: 'Resultados · Sistema de Búsqueda',
    loadComponent: () => import('./pages/resultados/resultados').then((m) => m.PaginaResultados),
  },
  {
    path: 'importar',
    title: 'Importar PDF · Sistema de Búsqueda',
    loadComponent: () => import('./pages/importar/importar').then((m) => m.PaginaImportar),
  },
  { path: '**', redirectTo: '' },
];
