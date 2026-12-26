import { NgModule, inject, provideAppInitializer } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { RouteReuseStrategy } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { IonicModule, IonicRouteStrategy } from '@ionic/angular';

import { AppComponent } from './app.component';
import { AppRoutingModule } from './app-routing.module';
import { authInterceptor } from './core/auth.interceptor';
import { AuthService } from './core/auth.service';
import { ThemeService } from './core/theme.service';
import { back } from './shared/ui/icons';

@NgModule({
  declarations: [AppComponent],
  imports: [
    BrowserModule,
    // The design's own look instead of Material's or Apple's
    IonicModule.forRoot({ backButtonIcon: back, rippleEffect: false }),
    AppRoutingModule,
  ],
  providers: [
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    // Before routing, so the guards see a kept session on a cold start
    provideAppInitializer(() => inject(AuthService).restore()),
    provideAppInitializer(() => inject(ThemeService).init()),
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
