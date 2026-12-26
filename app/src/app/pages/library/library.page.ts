import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { AuthService } from '../../core/auth.service';
import { Food, FoodsService } from '../../core/foods.service';
import { valuesForGrams } from '../../core/nutrition';
import { Recipe, RecipesService } from '../../core/recipes.service';
import { loadError } from '../../core/save-error';
import { libraryTab } from '../../shared/ui/icons';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { SwipeDeleteRowComponent } from '../../shared/ui/swipe-delete-row.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { shown, shownKcal } from '../log/amount';
import { Kind, LibraryDeleteService } from './library-delete.service';

const ONE = { foods: 'food', recipes: 'recipe' };
// (wording: draft — Ivan to confirm)
const EMPTY = {
  foods: 'Foods you create or log are kept here.',
  recipes: 'Save a meal you cook often and log it in one tap.',
};

/** The user's own foods and recipes, one list at a time */
@Component({
  selector: 'app-library',
  templateUrl: './library.page.html',
  styleUrls: ['./library.page.scss'],
  standalone: true,
  imports: [IonicModule, RouterLink, TabHeaderComponent, LargeTitleComponent, SwipeDeleteRowComponent],
})
export class LibraryPage {
  private foods = inject(FoodsService);
  private recipes = inject(RecipesService);
  private authService = inject(AuthService);
  private deletes = inject(LibraryDeleteService);

  readonly kind = signal<Kind>('foods');
  /** What one of them is called */
  readonly one = computed(() => ONE[this.kind()]);
  readonly whenEmpty = computed(() => EMPTY[this.kind()]);
  readonly query = signal('');
  private errors = signal<Partial<Record<Kind, string>>>({});
  readonly error = computed(() => this.errors()[this.kind()]);

  /** Null until they are loaded */
  readonly items = computed<(Food | Recipe)[] | null>(() =>
    this.kind() === 'foods' ? this.foods.foods() : this.recipes.recipes(),
  );
  readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    return (this.items() ?? []).filter(({ name }) => name.toLowerCase().includes(query)).map(rowOf);
  });

  constructor() {
    addIcons({ libraryTab });
    // Someone else can take over the session in another tab while this page is open
    let shownTo = this.authService.currentUser()?.id;
    effect(() => {
      const userId = this.authService.currentUser()?.id;
      if (!userId || userId === shownTo) return;
      shownTo = userId;
      untracked(() => this.show(this.kind()));
    });
  }

  ionViewWillEnter() {
    this.load();
  }

  /** Each list has a search of its own */
  show(kind: Kind) {
    this.kind.set(kind);
    this.query.set('');
    this.load();
  }

  load() {
    const kind = this.kind();
    const say = (error: string) => this.errors.update((errors) => ({ ...errors, [kind]: error }));
    say('');
    this[kind].load().subscribe({
      error: (err: HttpErrorResponse) => say(loadError(err)),
    });
  }

  delete(item: Food | Recipe) {
    void this.deletes.delete(this.kind(), item);
  }
}

/** A food with its values per 100 g, or a recipe with those of a serving */
function rowOf(item: Food | Recipe) {
  const { id, name } = item;
  const isFood = 'nutrition' in item;
  const { kcal, proteinG, fatG, carbsG } = isFood ? valuesForGrams(item.per100g, 100) : item.perServing;
  return {
    id,
    name,
    item,
    per: isFood ? 'per 100 g' : 'a serving',
    kcal: shownKcal(kcal),
    proteinG: shown(proteinG),
    fatG: shown(fatG),
    carbsG: shown(carbsG),
  };
}
