import { Injectable, computed, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { ToastController } from '@ionic/angular';
import { Observable, filter, firstValueFrom, from, fromEvent, map, merge, switchMap, tap } from 'rxjs';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';
import { AuthService } from '../../core/auth.service';

/** How long Undo is offered; the delete is sent once it runs out */
export const UNDO_MS = 5000;

export interface SoftDelete {
  /** "Food deleted" */
  title: string;
  /** "Oats", when the title doesn't say it */
  sub?: string;
  /** Hides the item and updates totals at once */
  hide: () => void;
  /** Puts the item back: Undo, or the delete failed */
  restore: () => void;
  /** The delete request, sent when the toast runs out */
  commit: () => Observable<unknown>;
  /** After the delete succeeded, e.g. reload */
  done?: () => void;
  /** Toast text when the delete fails */
  failed?: string;
}

/** The buttons above the tab bar, or the tab bar, of the page on screen; none on full-screen pages */
export function toastAnchor(): HTMLElement | undefined {
  const top = (el: HTMLElement) => el.getBoundingClientRect().top;
  return Array.from(document.querySelectorAll<HTMLElement>('ion-tab-bar, ion-tabs ion-footer'))
    .filter((el) => {
      if (el.closest('.ion-page-hidden')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    })
    .sort((a, b) => top(a) - top(b))[0];
}

/**
 * Undo toast for deletes (design handover § Destructive actions): a soft
 * delete hides the item, shows the toast above the tab bar with a 5 s
 * countdown, and sends the delete only when it runs out. A new soft delete
 * sends a pending one at once, and so does hiding the page, which may be the
 * last the app hears before it is closed. When the user signs out or changes,
 * the toast goes and its delete is not sent (draft — Ivan to confirm).
 */
@Injectable({ providedIn: 'root' })
export class UndoToastService {
  private toastController = inject(ToastController);
  private authService = inject(AuthService);
  private current: HTMLIonToastElement | null = null;
  private userId = computed(() => this.authService.currentUser()?.id);
  private userId$ = toObservable(this.userId);

  constructor() {
    addIcons({ trashOutline });
  }

  async softDelete(job: SoftDelete): Promise<'undone' | 'deleted' | 'failed'> {
    const userId = this.userId();
    const userChanged = () => this.userId() !== userId;
    job.hide();

    const toast = this.showToast(job);
    const undone = await firstValueFrom(
      merge(
        // Not onDidDismiss: a page hidden while the toast slides out would delete what Undo restored
        from(toast).pipe(
          switchMap(async (shown) => {
            const { role } = await shown.onWillDismiss();
            if (this.current === shown) this.current = null;
            return role === 'cancel';
          }),
        ),
        // A hidden page runs no animations, so this can't wait for the toast to close
        merge(
          fromEvent(document, 'visibilitychange').pipe(filter(() => document.visibilityState === 'hidden')),
          this.userId$.pipe(filter(userChanged)),
        ).pipe(
          tap(() => void toast.then((shown) => shown.dismiss(undefined, 'timeout'))),
          map(() => false),
        ),
      ),
    );

    if (undone || userChanged()) {
      job.restore();
      return 'undone';
    }
    return new Promise((resolve) => {
      job.commit().subscribe({
        next: () => {
          job.done?.();
          resolve('deleted');
        },
        error: () => {
          job.restore();
          this.presentError(job.failed ?? "Couldn't delete it");
          resolve('failed');
        },
        // Without an answer when the user signed out meanwhile
        complete: () => resolve('deleted'),
      });
    });
  }

  private async showToast(job: SoftDelete): Promise<HTMLIonToastElement> {
    // The previous toast's delete goes out now
    await this.current?.dismiss(undefined, 'timeout');

    const toast = await this.toastController.create({
      header: job.title,
      message: job.sub,
      icon: 'trash-outline',
      duration: UNDO_MS,
      position: 'bottom',
      positionAnchor: toastAnchor(),
      cssClass: 'undo-toast',
      buttons: [{ text: 'Undo', role: 'cancel' }],
    });
    this.current = toast;
    void toast.present();
    return toast;
  }

  private async presentError(message: string) {
    const toast = await this.toastController.create({
      message,
      duration: 3000,
      color: 'danger',
      position: 'top',
    });
    await toast.present();
  }
}
