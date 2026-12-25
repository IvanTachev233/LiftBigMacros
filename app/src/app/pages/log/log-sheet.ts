import { ElementRef, effect, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { saveError } from '../../core/save-error';

/**
 * What the sheets of the log and of weigh-ins, the add flow and the food picker share: they save by themselves, so
 * that a failure leaves them open with what was typed, and close when the user
 * signs out or changes, as Ionic would leave them open over Login.
 */
export abstract class LogSheet {
  private authService = inject(AuthService);
  protected host = inject<ElementRef<HTMLElement>>(ElementRef);
  private userId = this.authService.currentUser()?.id;

  protected readonly saving = signal(false);
  protected readonly error = signal('');

  constructor() {
    effect(() => {
      if (!this.sameUser()) this.close('cancel');
    });
  }

  protected sameUser(): boolean {
    return this.authService.currentUser()?.id === this.userId;
  }

  /** Closes with the answer; closed before it, the sheet couldn't say how saving ended */
  protected save(request: Observable<unknown>) {
    this.saving.set(true);
    this.error.set('');
    this.allowClosing(false);
    request.subscribe({
      next: (answer) => this.close('confirm', answer),
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.allowClosing(true);
        this.error.set(saveError(err));
      },
    });
  }

  protected close(role: string, data?: unknown) {
    this.allowClosing(true);
    void this.ionModal?.dismiss(data, role);
  }

  // Not named modal: Ionic sets a property of that name itself
  private get ionModal(): HTMLIonModalElement | null {
    return this.host.nativeElement.closest('ion-modal');
  }

  private allowClosing(allowed: boolean) {
    if (this.ionModal) this.ionModal.canDismiss = allowed;
  }
}
