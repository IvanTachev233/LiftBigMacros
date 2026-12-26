import { Component, DestroyRef, NgZone, inject, signal } from '@angular/core';
import { IonicModule, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal, removeCircleOutline } from 'ionicons/icons';
import { DashboardService } from '../../core/dashboard.service';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { dragHandle } from '../../shared/ui/icons';
import { OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { LogSheet } from '../log/log-sheet';
import { AddCardSheetComponent } from './add-card-sheet.component';
import { CardData, cardView } from './card-view';
import { DashCardComponent } from './dash-card.component';
import {
  CardGroup,
  GroupId,
  canMove,
  cardTitle,
  defaultLayout,
  groupName,
  isSameLayout,
  layoutOf,
  moveCard,
  moveGroup,
  putAt,
  putLast,
  removeCard,
} from './layout';

// Above that of the open window it is in (100)
const BACK_BUTTON_PRIORITY = 101;
/** So close to the top or the bottom of the list, dragging scrolls it */
const EDGE = 70;
const SCROLL_STEP = 9;

/**
 * The Dashboard's cards to move, remove and add. By dragging, or with the menu
 * of each, which a screen reader and a keyboard can use too. Done saves the
 * order, and so does Android's back button.
 */
@Component({
  selector: 'app-dashboard-editor',
  templateUrl: './dashboard-editor.component.html',
  styleUrls: ['./dashboard-editor.component.scss'],
  standalone: true,
  imports: [IonicModule, DashCardComponent],
})
export class DashboardEditorComponent extends LogSheet {
  private dashboard = inject(DashboardService);
  private overflowMenu = inject(OverflowMenuService);
  private bottomSheet = inject(BottomSheetService);
  private zone = inject(NgZone);

  data!: CardData;

  private before = layoutOf(this.dashboard.groups());
  protected readonly layout = signal<CardGroup[]>(this.before);
  /** The card under the finger; x and y are its corner in this window */
  protected readonly drag = signal<{ id: string; x: number; y: number; width: number } | null>(null);
  protected readonly groupDrag = signal<{ id: GroupId; y: number; cards: number } | null>(null);

  /** A menu or a sheet is over it */
  private covered = false;
  private stopDragging?: () => void;

  protected readonly cardTitle = cardTitle;
  protected readonly groupName = groupName;
  protected readonly cardView = cardView;
  protected readonly countText = (cards: number) => `${cards} ${cards === 1 ? 'card' : 'cards'}`;

  constructor() {
    super();
    addIcons({ dragHandle, ellipsisHorizontal, removeCircleOutline });
    const back = inject(Platform).backButton.subscribeWithPriority(BACK_BUTTON_PRIORITY, (next) => {
      if (this.covered) next();
      else this.done();
    });
    inject(DestroyRef).onDestroy(() => {
      back.unsubscribe();
      this.stopDragging?.();
    });
  }

  protected done() {
    if (this.saving()) return;
    const layout = this.layout();
    if (isSameLayout(layout, this.before)) this.close('cancel');
    // The default can change with the app, so it isn't kept as an order of the user's own
    else if (isSameLayout(layout, defaultLayout())) this.save(this.dashboard.reset());
    else this.save(this.dashboard.save(layout));
  }

  protected remove(card: string) {
    this.layout.update((groups) => removeCard(groups, card));
  }

  protected toDefault() {
    this.layout.set(defaultLayout());
  }

  protected addCards() {
    return this.under(() =>
      this.bottomSheet.open(AddCardSheetComponent, {
        label: 'Add card',
        props: { layout: this.layout, data: this.data },
      }),
    );
  }

  protected async openCardMenu(card: string) {
    const { up, down } = canMove(this.layout(), card);
    const action = await this.under(() =>
      this.overflowMenu.open(
        [...moves(up, down), { id: 'remove', text: 'Remove card', destructive: true }],
        cardTitle(card),
      ),
    );
    if (action === 'remove') this.remove(card);
    if (action === 'up' || action === 'down') {
      this.layout.update((groups) => moveCard(groups, card, action === 'up' ? -1 : 1));
    }
  }

  protected async openGroupMenu(group: GroupId) {
    const at = this.layout().findIndex(({ id }) => id === group);
    const action = await this.under(() =>
      this.overflowMenu.open(moves(at > 0, at < this.layout().length - 1), groupName(group)),
    );
    if (action === 'up' || action === 'down') {
      this.layout.update((groups) => moveGroup(groups, group, action === 'up' ? -1 : 1));
    }
  }

  protected grabCard(card: string, event: PointerEvent) {
    const box = this.find('[data-slot]', (slot) => slot.dataset['slot'] === card)?.getBoundingClientRect();
    if (!box || event.button) return;
    const [dx, dy] = [event.clientX - box.left, event.clientY - box.top];
    this.follow(
      event,
      ({ clientX, clientY }) => {
        this.drag.set({ id: card, x: this.inside(clientX - dx, 'left'), y: this.inside(clientY - dy, 'top'), width: box.width });
        const slot = this.find('[data-slot]', (other) => isAt(other, clientY, clientX))?.dataset['slot'];
        if (slot) {
          if (slot !== card) this.layout.update((groups) => putAt(groups, card, slot));
          return;
        }
        const group = this.find('[data-group]', (other) => isAt(other, clientY))?.dataset['group'] as GroupId | undefined;
        const has = this.layout().find(({ id }) => id === group)?.cards.includes(card);
        if (group && !has) this.layout.update((groups) => putLast(groups, card, group));
      },
      () => this.drag.set(null),
    );
  }

  protected grabGroup(group: GroupId, event: PointerEvent) {
    if (event.button) return;
    const cards = this.layout().find(({ id }) => id === group)!.cards.length;
    void this.content()?.scrollToTop?.();
    this.follow(
      event,
      ({ clientY }) => {
        // Its row is 60 px high, held by the middle
        this.groupDrag.set({ id: group, y: this.inside(clientY - 30, 'top'), cards });
        const over = this.find('[data-row]', (row) => isAt(row, clientY))?.dataset['row'];
        if (!over || over === group) return;
        this.layout.update((groups) => {
          const at = (id: string) => groups.findIndex((other) => other.id === id);
          return moveGroup(groups, group, at(over) - at(group));
        });
      },
      () => this.groupDrag.set(null),
    );
  }

  /** Until the finger is lifted. This window holds the pointer, as what was grabbed is drawn anew elsewhere */
  private follow(start: PointerEvent, move: (at: PointerEvent) => void, end: () => void) {
    start.preventDefault();
    this.stopDragging?.();
    const host = this.host.nativeElement;
    let at = start;
    let frame = 0;
    const moved = (event: PointerEvent) => {
      at = event;
      move(event);
    };
    const stop = () => {
      this.stopDragging = undefined;
      cancelAnimationFrame(frame);
      host.removeEventListener('pointermove', moved);
      for (const name of ['pointerup', 'pointercancel']) host.removeEventListener(name, stop);
      end();
    };
    this.stopDragging = stop;
    try {
      host.setPointerCapture(start.pointerId);
    } catch {
      // Already lifted
    }
    host.addEventListener('pointermove', moved);
    for (const name of ['pointerup', 'pointercancel']) host.addEventListener(name, stop);
    move(start);

    // A finger held still at an edge goes on scrolling
    void this.content()?.getScrollElement?.().then((list) => {
      const step = () => {
        const { top, bottom } = list.getBoundingClientRect();
        const by = at.clientY < top + EDGE ? -SCROLL_STEP : at.clientY > bottom - EDGE ? SCROLL_STEP : 0;
        const before = list.scrollTop;
        list.scrollTop += by;
        if (list.scrollTop !== before) this.zone.run(() => move(at));
        frame = requestAnimationFrame(step);
      };
      if (this.stopDragging === stop) this.zone.runOutsideAngular(() => (frame = requestAnimationFrame(step)));
    });
  }

  private content() {
    return this.host.nativeElement.querySelector('ion-content') as HTMLIonContentElement | null;
  }

  private find(selector: string, matches: (element: HTMLElement) => boolean) {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(selector)).find(matches);
  }

  private inside(client: number, side: 'left' | 'top') {
    return client - this.host.nativeElement.getBoundingClientRect()[side];
  }

  private async under<T>(open: () => Promise<T>): Promise<T> {
    this.covered = true;
    try {
      return await open();
    } finally {
      this.covered = false;
    }
  }
}

const moves = (up: boolean, down: boolean) => [
  { id: 'up', text: 'Move up', disabled: !up },
  { id: 'down', text: 'Move down', disabled: !down },
];

/** Whether a point is on it; without x, anywhere beside it counts */
function isAt(element: HTMLElement, y: number, x?: number) {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return y >= top && y <= bottom && (x === undefined || (x >= left && x <= right));
}
