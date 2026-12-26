import { DestroyRef, ElementRef, computed, effect, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { loadError, saveError } from '../../core/save-error';
import { focusField } from '../../shared/focus-field';
import { Kind, LibraryDeleteService } from './library-delete.service';
import { Problems } from './typed-fields';

/**
 * What the pages of a food and of a recipe share: each makes a new one, or
 * changes the one whose id is in the address, then goes back.
 */
export abstract class Editor<Form> {
  protected host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected navController = inject(NavController);
  private authService = inject(AuthService);
  private router = inject(Router);
  private outlet = inject(IonRouterOutlet, { optional: true });
  private deletes = inject(LibraryDeleteService);

  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');

  private userId = computed(() => this.authService.currentUser()?.id);
  private openedBy = this.userId();
  /** Whether what is on the page is the signed-in user's */
  readonly sameUser = computed(() => this.userId() === this.openedBy);

  /** Null until what is to be changed is there */
  form: Form | null = null;
  gone = false;
  saving = false;
  /** Why it couldn't be loaded or saved */
  error = '';
  /** The fields that were left, whose problems are shown */
  private left = new Set<string>();
  private destroyed = false;
  private destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    // Signing out opens Login itself
    effect(() => {
      if (this.userId() && !this.sameUser()) void this.navController.navigateRoot('/library');
    });
  }

  /** The form of the one with this id, or null when what is loaded doesn't have it */
  protected abstract formFor(id: string): Form | null;
  protected abstract loadLists(): Observable<unknown>;

  /** For the constructor of each page, once it has what the two above need */
  protected open(empty: Form) {
    if (!this.id) this.form = empty;
    else if (!this.openLoaded(this.id)) this.load();
  }

  load() {
    this.error = '';
    this.loadLists().subscribe({
      next: () => (this.gone = !this.openLoaded(this.id!)),
      error: (err: HttpErrorResponse) => (this.error = loadError(err)),
    });
  }

  private openLoaded(id: string): boolean {
    this.form = this.formFor(id);
    return !!this.form;
  }

  leave(event: Event) {
    this.left.add(nameOf(event));
  }

  /** The problems to show: those of the fields that were left */
  protected shown(problems: Problems): Problems {
    const shown = { ...problems };
    for (const field of Object.keys(shown)) if (!this.left.has(field)) delete shown[field];
    return shown;
  }

  /** Shows what is wrong and goes there, or sends what was typed and then goes back */
  protected submit(problems: Problems, send: () => Observable<unknown>) {
    if (this.refuse(problems)) return;
    const { url } = this.router;
    const focused = document.activeElement as HTMLElement | null;
    this.saving = true;
    this.error = '';
    send().subscribe({
      next: () => {
        // Not ionViewWillLeave, which also comes when a swipe back is given up. The
        // address alone could be that of the same form, opened again since
        if (!this.destroyed && this.router.url === url) this.goBack();
      },
      error: (err: HttpErrorResponse) => {
        this.saving = false;
        this.error = saveError(err);
        // The locked form lost it
        setTimeout(() => focused?.focus());
      },
    });
  }

  /** Whether there are problems, which are then shown */
  protected refuse(problems: Problems): boolean {
    const wrong = Object.keys(problems);
    wrong.forEach((field) => this.left.add(field));
    if (wrong.length) this.focusFirst(wrong);
    return wrong.length > 0;
  }

  protected focusFirst(fields: string[]) {
    const inputs = Array.from(this.host.nativeElement.querySelectorAll('ion-input'));
    void focusField(inputs.find((input) => fields.includes(input.getAttribute('name') ?? '')));
  }

  /** To the page this one was opened from, as its back button does */
  private goBack() {
    if (this.outlet?.canGoBack()) void this.outlet.pop();
    else void this.navController.navigateBack('/library');
  }

  /** Leaves the page of what is deleted; Undo is offered where that ends */
  protected deleteAndLeave(kind: Kind, saved: { id: string; name: string } | undefined) {
    if (!saved || this.saving) return;
    this.saving = true;
    // Going back is done before the page has left the screen, and the notice looks for its place above the tab bar
    const left = new Promise<void>((resolve) => this.destroyRef.onDestroy(resolve));
    void this.deletes.delete(kind, saved, left);
    this.goBack();
  }
}

export const nameOf = (event: Event) => (event.target as HTMLElement).getAttribute('name') ?? '';
