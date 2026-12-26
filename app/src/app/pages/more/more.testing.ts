import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular';
import { authInterceptor } from '../../core/auth.interceptor';

export const moreProviders = [
  provideHttpClient(withInterceptors([authInterceptor])),
  provideHttpClientTesting(),
  provideRouter([]),
  // IonicModule.forRoot() provides it in the app
  { provide: ModalController, useValue: {} },
];
