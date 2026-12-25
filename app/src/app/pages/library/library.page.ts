import { Component, computed, effect, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { Food, FoodsService } from '../../core/foods.service';
import { valuesForGrams } from '../../core/nutrition';
import { loadError } from '../../core/save-error';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { SwipeDeleteRowComponent } from '../../shared/ui/swipe-delete-row.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { UndoToastService } from '../../shared/ui/undo-toast.service';

/** The user's own foods */
@Component({
  selector: 'app-library',
  templateUrl: './library.page.html',
  styleUrls: ['./library.page.scss'],
  standalone: true,
  imports: [IonicModule, RouterLink, TabHeaderComponent, LargeTitleComponent, SwipeDeleteRowComponent],
})
export class LibraryPage {
  private foodsService = inject(FoodsService);
  private authService = inject(AuthService);
  private undoToast = inject(UndoToastService);

  readonly query = signal('');
  readonly error = signal('');
  /** Foods deleted here, until Undo or for good */
  private deleted = signal<readonly string[]>([]);

  /** Null until they are loaded */
  readonly foods = computed(() => {
    const deleted = this.deleted();
    return this.foodsService.foods()?.filter(({ id }) => !deleted.includes(id)) ?? null;
  });
  readonly shownFoods = computed(() => {
    const query = this.query().trim().toLowerCase();
    return (this.foods() ?? [])
      .filter(({ name }) => name.toLowerCase().includes(query))
      .map((food) => ({ id: food.id, name: food.name, food, ...valuesForGrams(food.per100g, 100) }));
  });

  constructor() {
    // Someone else can take over the session in another tab while this page is open
    let shownTo = this.authService.currentUser()?.id;
    effect(() => {
      const userId = this.authService.currentUser()?.id;
      if (!userId || userId === shownTo) return;
      shownTo = userId;
      this.query.set('');
      this.load();
    });
  }

  ionViewWillEnter() {
    this.load();
  }

  load() {
    this.error.set('');
    this.foodsService.load().subscribe({
      error: (err: HttpErrorResponse) => this.error.set(loadError(err)),
    });
  }

  delete({ id, name }: Food) {
    void this.undoToast.softDelete({
      title: 'Food deleted',
      sub: name,
      hide: () => this.deleted.update((ids) => [...ids, id]),
      restore: () => this.deleted.update((ids) => ids.filter((other) => other !== id)),
      commit: () => this.foodsService.delete(id),
      failed: "Couldn't delete the food",
    });
  }
}
