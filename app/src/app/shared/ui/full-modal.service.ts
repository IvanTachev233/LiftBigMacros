import { Injectable, Type, inject } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { BottomSheetOptions, BottomSheetResult } from './bottom-sheet.service';

/**
 * Opens a component over the whole screen, for a task too long for a bottom
 * sheet. The component lays itself out with its own ion-header and ion-content.
 */
@Injectable({ providedIn: 'root' })
export class FullModalService {
  private modalController = inject(ModalController);

  async open<R = unknown>(component: Type<unknown>, options: BottomSheetOptions): Promise<BottomSheetResult<R>> {
    const modal = await this.modalController.create({
      component,
      componentProps: options.props,
      // The dialog role sits in the modal's shadow DOM, which only inherits aria-label
      htmlAttributes: { 'aria-label': options.label },
    });
    await modal.present();
    return modal.onDidDismiss<R>();
  }
}
