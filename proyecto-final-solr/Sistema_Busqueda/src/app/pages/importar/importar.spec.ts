import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AjustesDemoService } from '../../core/demo/ajustes-demo.service';
import { MotorDemoService } from '../../core/demo/motor-demo.service';
import { errorApiInterceptor } from '../../core/http/error-api';
import { RespuestaImportacion } from '../../core/models/api.models';
import { ConexionService } from '../../core/services/conexion.service';
import { PaginaImportar } from './importar';

describe('PaginaImportar', () => {
  const archivo = new File(['%PDF-1.7'], 'guia.pdf', { type: 'application/pdf' });
  const respuesta: RespuestaImportacion = {
    status: 'indexed',
    document: {
      id: 'pdf:guia',
      titulo: 'Guía de formularios',
      categoria: 'HTML',
      tipo_fuente: 'pdf',
      fuente: 'PDF local',
    },
  };
  let fixture: ComponentFixture<PaginaImportar>;
  let pagina: HTMLElement;
  let http: HttpTestingController;
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorApiInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
        { provide: ConexionService, useValue: { modo: () => 'api', modoResuelto$: of('api') } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PaginaImportar);
    pagina = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function enviarPdf() {
    const archivos = new DataTransfer();
    archivos.items.add(archivo);
    const campo = pagina.querySelector<HTMLInputElement>('#archivo-pdf')!;
    campo.files = archivos.files;
    campo.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    pagina.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    return http.expectOne({ method: 'POST', url: environment.apiUrl + '/documents/pdf' });
  }

  it('confirma un alta nueva y permite buscar el documento', () => {
    enviarPdf().flush({ ...respuesta, created: true }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(pagina.querySelector('.exito-titulo')?.textContent?.trim())
      .toBe('Documento indexado correctamente');
    pagina.querySelector<HTMLButtonElement>('.exito .btn-primary')!.click();
    expect(router.navigate).toHaveBeenCalledWith(['/buscar'], {
      queryParams: { q: 'Guía de formularios', tipo_fuente: 'pdf' },
    });
  });

  it('informa de la repetición y permite importar otro PDF', () => {
    enviarPdf().flush({ ...respuesta, created: false }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(pagina.querySelector('.exito-titulo')?.textContent?.trim())
      .toBe('Este documento ya estaba indexado. No se creó ningún duplicado');
    pagina.querySelector<HTMLButtonElement>('.exito .btn-outline-primary')!.click();
    fixture.detectChanges();
    expect(pagina.querySelector('[role="status"]')).toBeNull();
    expect(pagina.querySelector('form')?.hidden).toBeFalse();
    expect(pagina.querySelector<HTMLInputElement>('#archivo-pdf')?.value).toBe('');
  });

  it('muestra una confirmación neutral con una respuesta antigua', () => {
    enviarPdf().flush(respuesta, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(pagina.querySelector('.exito-titulo')?.textContent?.trim())
      .toBe('Documento disponible en el índice');
  });

  it('muestra el mensaje de conflicto del backend y conserva el formulario', () => {
    const message = 'ID PDF ya existe con contenido o metadatos diferentes; se requiere revisión manual';
    enviarPdf().flush(
      { error: { code: 'PDF_ID_CONFLICT', message, details: null } },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(pagina.querySelector('[role="alert"]')?.textContent?.trim()).toBe(message);
    expect(pagina.querySelector('[role="status"]')).toBeNull();
    expect(pagina.querySelector('form')?.hidden).toBeFalse();
  });

  it('muestra el mensaje de indisponibilidad del motor', () => {
    enviarPdf().flush(null, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    expect(pagina.querySelector('[role="alert"]')?.textContent?.trim())
      .toBe('El motor de búsqueda no está disponible en este momento.');
    expect(pagina.querySelector('[role="status"]')).toBeNull();
  });

  it('en la demostración distingue la repetición y conserva los metadatos', async () => {
    TestBed.inject(AjustesDemoService).latenciaMs.set(0);
    const demo = TestBed.inject(MotorDemoService);
    const datos = { archivo, titulo: 'Guía de formularios' };

    const nueva = await firstValueFrom(demo.importarPdf(datos));
    const repetida = await firstValueFrom(demo.importarPdf(datos));
    expect(nueva.created).toBeTrue();
    expect(repetida).toEqual({ ...nueva, created: false });
    await expectAsync(firstValueFrom(demo.importarPdf({ ...datos, titulo: 'Otro' })))
      .toBeRejectedWith(jasmine.objectContaining({ codigo: 'PDF_ID_CONFLICT', estado: 409 }));
  });
});
