import { Injectable, inject } from '@angular/core';
import { FoodsService } from '../../core/foods.service';
import { RecipesService } from '../../core/recipes.service';
import { UndoToastService } from '../../shared/ui/undo-toast.service';

export type Kind = 'foods' | 'recipes';

/** Deletes a food or a recipe, from its row in Library or from its editor */
@Injectable({ providedIn: 'root' })
export class LibraryDeleteService {
  private services = { foods: inject(FoodsService), recipes: inject(RecipesService) };
  private undoToast = inject(UndoToastService);

  /** It is off every list at once; the notice with Undo waits for `ready`, such as going back from the editor */
  async delete(kind: Kind, { id, name }: { id: string; name: string }, ready?: Promise<unknown>) {
    const service = this.services[kind];
    service.hide(id);
    await ready;
    void this.undoToast.softDelete({
      title: `${name} deleted`,
      hide: () => service.hide(id),
      restore: () => service.restore(id),
      commit: () => service.delete(id),
      failed: `Couldn't delete the ${kind === 'foods' ? 'food' : 'recipe'}`,
    });
  }
}
