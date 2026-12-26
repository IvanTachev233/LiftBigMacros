import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { ExportFileService } from './export-file.service';
import { localDay } from './local-date';

/** All of the user's data in one file */
@Injectable({ providedIn: 'root' })
export class AccountDataService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private exportFile = inject(ExportFileService);

  /**
   * Loads everything the API holds of the user and gives it to them as a file.
   * As text, so that the file is what the API sent. Rejects with an
   * HttpErrorResponse when it couldn't be loaded, and with anything else when
   * there was no file to give
   */
  async export(): Promise<void> {
    const userId = this.authService.currentUser()?.id;
    const json = await firstValueFrom(
      this.http.get(`${environment.apiUrl}/users/me/export`, { responseType: 'text' }),
    );
    // Signed out meanwhile, or someone else signed in
    if (this.authService.currentUser()?.id !== userId) return;
    await this.exportFile.give(`liftbig-macros-${localDay()}.json`, json);
  }
}
