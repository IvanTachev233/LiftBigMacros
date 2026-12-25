import { Injectable, effect, inject, untracked } from '@angular/core';
import { ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline } from 'ionicons/icons';
import { AuthService } from '../../core/auth.service';
import { UNDO_MS } from './undo-toast.service';

/**
 * Short notices: what was added or copied, with Undo, looking like the undo
 * toast of a delete; and what went wrong. Unlike a delete, these are saved
 * before their notice shows, so only Undo has something to send.
 */
@Injectable({ providedIn: 'root' })
export class NoticeService {
  private toastController = inject(ToastController);
  private authService = inject(AuthService);
  private userId = () => this.authService.currentUser()?.id;
  private current: HTMLIonToastElement | null = null;
  private latest = 0;

  constructor() {
    addIcons({ checkmarkOutline });
    // It names a food of the user who was signed in
    effect(() => {
      this.userId();
      untracked(() => this.clear());
    });
  }

  /** Takes the place of the notice before it, and of its Undo (draft — Ivan to confirm). Null for one that can't be undone. `above` is what it must not cover */
  added(name: string, undo: (() => void) | null, above?: HTMLElement) {
    return this.show(`Added ${name}`, undo, above);
  }

  /** As `added`, e.g. "2 entries to tomorrow" */
  copied(what: string, undo: () => void, above?: HTMLElement) {
    return this.show(`Copied ${what}`, undo, above);
  }

  private async show(header: string, undo: (() => void) | null, above?: HTMLElement) {
    this.clear();
    const shown = this.latest;
    const toast = await this.toastController.create({
      header,
      icon: 'checkmark-outline',
      duration: UNDO_MS,
      position: 'bottom',
      positionAnchor: above,
      cssClass: 'undo-toast',
      buttons: undo ? [{ text: 'Undo', role: 'cancel', handler: undo }] : [],
    });
    // Another notice or another user came first
    if (shown !== this.latest) {
      toast.remove();
      return;
    }
    this.current = toast;
    await toast.present();
  }

  async error(message: string) {
    const toast = await this.toastController.create({ message, duration: 3000, color: 'danger', position: 'top' });
    await toast.present();
  }

  /** Takes the notice away, and its Undo with it */
  clear() {
    this.latest++;
    void this.current?.dismiss();
    this.current = null;
  }
}
