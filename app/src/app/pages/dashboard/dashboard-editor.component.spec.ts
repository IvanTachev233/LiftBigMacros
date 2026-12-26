import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { DashboardService, SavedGroup } from '../../core/dashboard.service';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { NO_CONTENT, SERVER_ERROR, putInModal } from '../log/log.testing';
import { nutritionOf } from '../nutrition/nutrition.testing';
import { trendsProviders } from '../trends/trends.testing';
import { AddCardSheetComponent } from './add-card-sheet.component';
import { DashCardComponent } from './dash-card.component';
import { DashboardEditorComponent } from './dashboard-editor.component';
import { newUser } from './dashboard.testing';
import { defaultLayout } from './layout';

const URL = '/api/dashboard';

describe('DashboardEditorComponent', () => {
  let fixture: ComponentFixture<DashboardEditorComponent>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let openMenu: jasmine.Spy;
  let dismiss: jasmine.Spy;

  const saved = (): SavedGroup[] => [
    { id: 'insights', cards: ['expenditure', 'weight-trend'] },
    { id: 'habits', cards: ['weigh-ins'] },
    { id: 'nutrition', cards: [] },
    { id: 'body', cards: ['scale-weight'] },
  ];
  const all = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  /** "insights: expenditure weight-trend", as it is on the screen */
  const order = () =>
    all('[data-group]').map(
      (group) =>
        `${group.dataset['group']}: ${Array.from(group.querySelectorAll<HTMLElement>('[data-slot]'))
          .map((slot) => slot.dataset['slot'])
          .join(' ')}`,
    );
  const button = (label: string) => page.el(`button[aria-label="${label}"]`)!;
  const choose = async (label: string, action: string | null) => {
    openMenu.and.resolveTo(action);
    button(label).click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const point = (type: string, target: HTMLElement, x: number, y: number) => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7 }),
    );
    fixture.detectChanges();
  };
  const middle = (selector: string) => {
    const { left, top, width, height } = page.el(selector)!.getBoundingClientRect();
    return [left + width / 2, top + height / 2] as const;
  };
  const grab = (label: string) => {
    const { left, top } = button(label).getBoundingClientRect();
    point('pointerdown', button(label), left + 5, top + 5);
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const done = () => page.click('ion-footer .done');

  const create = (groups: SavedGroup[] | null = saved()) => {
    TestBed.inject(DashboardService).refresh();
    http.expectOne({ method: 'GET', url: URL }).flush({ groups });
    fixture = TestBed.createComponent(DashboardEditorComponent);
    fixture.componentInstance.data = newUser();
    page = pageDriver(fixture);
    ({ dismiss } = putInModal(fixture));
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openMenu = spyOn(TestBed.inject(OverflowMenuService), 'open');
  });

  afterEach(() => {
    clearStoredSession();
    http.verify();
  });

  it('dims the drawing of a card but not the figures under it', () => {
    @Component({
      template: `
        <app-dash-card title="Goal progress" [view]="view" editing />
        <app-dash-card title="Goal progress" [view]="view" />
      `,
      imports: [DashCardComponent],
    })
    class TwoCardsComponent {
      readonly view = { period: '', figure: '1.2', shapes: [], labels: { start: '73.3', end: '70.0 kg' } };
    }
    const cards = TestBed.createComponent(TwoCardsComponent);
    cards.detectChanges();
    const opacity = (selector: string) =>
      Array.from<Element>(cards.nativeElement.querySelectorAll(selector)).map((el) => getComputedStyle(el).opacity);
    expect(opacity('app-card-chart svg')).toEqual(['0.6', '1']);
    expect(opacity('app-card-chart')).toEqual(['1', '1']);
    expect(opacity('app-card-chart .end')).toEqual(['1', '1']);
  });

  it('has every group, one without cards too', () => {
    create();
    expect(order()).toEqual(['insights: expenditure weight-trend', 'habits: weigh-ins', 'nutrition: ', 'body: scale-weight']);
    expect(page.text('.no-cards')).toBe('No cards. Drop one here.');
    // They can't be opened from here
    expect(all('app-dash-card a').length).toBe(0);
  });

  it('moves a card from its menu, and saves the order when it is done', async () => {
    create();
    await choose('Menu for Weight trend', 'up');
    expect(order()[0]).toBe('insights: weight-trend expenditure');
    await choose('Menu for Expenditure', 'down');
    expect(order().slice(0, 2)).toEqual(['insights: weight-trend', 'habits: expenditure weigh-ins']);
    done();
    const req = http.expectOne({ method: 'PUT', url: URL });
    const groups = [
      { id: 'insights', cards: ['weight-trend'] },
      { id: 'habits', cards: ['expenditure', 'weigh-ins'] },
      { id: 'nutrition', cards: [] },
      { id: 'body', cards: ['scale-weight'] },
    ];
    expect(req.request.body).toEqual({ groups });
    expect(dismiss).not.toHaveBeenCalled();
    req.flush({ groups });
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(DashboardService).groups()).toEqual(groups);
  });

  it('offers only the moves there are', async () => {
    create();
    const offered = () =>
      (openMenu.calls.mostRecent().args[0] as { id: string; disabled?: boolean }[])
        .filter(({ disabled }) => !disabled)
        .map(({ id }) => id);
    await choose('Menu for Expenditure', null);
    expect(offered()).toEqual(['down', 'remove']);
    await choose('Menu for Scale weight', null);
    expect(offered()).toEqual(['up', 'remove']);
    await choose('Menu for the group Body', null);
    expect(offered()).toEqual(['up']);
    expect(order()[0]).toBe('insights: expenditure weight-trend');
  });

  it('removes a card by its button and from its menu', async () => {
    create();
    page.click('button[aria-label="Remove Expenditure"]');
    await choose('Menu for Weigh-ins', 'remove');
    expect(order()).toEqual(['insights: weight-trend', 'habits: ', 'nutrition: ', 'body: scale-weight']);
  });

  it('moves a whole group from its menu', async () => {
    create();
    await choose('Menu for the group Body', 'up');
    expect(order().map((group) => group.split(':')[0])).toEqual(['insights', 'habits', 'body', 'nutrition']);
  });

  it('goes back to the default, which is not kept as an order of its own', () => {
    create();
    page.click('.reset');
    expect(order()).toEqual(defaultLayout().map(({ id, cards }) => `${id}: ${cards.join(' ')}`));
    done();
    http.expectOne({ method: 'DELETE', url: URL }).flush(null, NO_CONTENT);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(DashboardService).groups()).toBeNull();
  });

  it('saves nothing when nothing changed', async () => {
    create();
    await choose('Menu for Weight trend', 'up');
    await choose('Menu for Weight trend', 'down');
    done();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('stays open with the order when it could not be saved', async () => {
    create();
    await choose('Menu for Weight trend', 'up');
    done();
    // One at a time
    done();
    http.expectOne({ method: 'PUT', url: URL }).flush({}, SERVER_ERROR);
    fixture.detectChanges();
    expect(page.text('.save-error')).toBe(saveError({ status: 500 } as never));
    expect(dismiss).not.toHaveBeenCalled();
    expect(order()[0]).toBe('insights: weight-trend expenditure');
    done();
    http.expectOne({ method: 'PUT', url: URL }).flush({ groups: saved() });
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  describe('by dragging', () => {
    // Where the cards are only counts once they are drawn, which waits for Ionic's elements
    beforeEach(async () => {
      create();
      document.body.append(host());
      const drawn = () => page.el('[data-slot]')!.getBoundingClientRect().height > 0;
      for (let i = 0; i < 200 && !drawn(); i++) await new Promise((resolve) => setTimeout(resolve, 20));
      expect(drawn()).withContext('drawn').toBeTrue();
    });

    afterEach(() => host().remove());

    it('puts a card in the place of the one it is over, which can be in another group', () => {
      grab('Drag Expenditure');
      expect(page.el('.floating .card-title')!.textContent).toBe('Expenditure');
      expect(page.el('[data-slot="expenditure"]')!.classList).toContain('gap');
      point('pointermove', host(), ...middle('[data-slot="weight-trend"]'));
      expect(order()[0]).toBe('insights: weight-trend expenditure');
      point('pointermove', host(), ...middle('[data-slot="scale-weight"]'));
      expect(order()).toEqual(['insights: weight-trend', 'habits: weigh-ins', 'nutrition: ', 'body: expenditure scale-weight']);
      point('pointerup', host(), 0, 0);
      expect(page.el('.floating')).toBeNull();
      // Let go of
      point('pointermove', host(), ...middle('[data-slot="weight-trend"]'));
      expect(order()[0]).toBe('insights: weight-trend');
    });

    it('puts a card in a group that has none', () => {
      grab('Drag Weigh-ins');
      point('pointermove', host(), ...middle('.no-cards'));
      expect(order().slice(1, 3)).toEqual(['habits: ', 'nutrition: weigh-ins']);
      point('pointercancel', host(), 0, 0);
      expect(page.el('.floating')).toBeNull();
    });

    it('shows the groups as rows while one is moved', () => {
      grab('Drag the group Insights');
      expect(all('[data-row]').map((row) => row.dataset['row'])).toEqual(['insights', 'habits', 'nutrition', 'body']);
      expect(page.text('.floating')).toBe('Insights 2 cards');
      point('pointermove', host(), ...middle('[data-row="nutrition"]'));
      expect(all('[data-row]').map((row) => row.dataset['row'])).toEqual(['habits', 'nutrition', 'insights', 'body']);
      point('pointerup', host(), 0, 0);
      expect(order().map((group) => group.split(':')[0])).toEqual(['habits', 'nutrition', 'insights', 'body']);
    });
  });

  it('opens Add card on its own order', async () => {
    const openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.callFake((_, { props }: any) => {
      props.layout.set([{ id: 'body', cards: ['ironMg'] }]);
      return Promise.resolve({ role: 'cancel' }) as never;
    });
    create();
    page.click('.add-card');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(openSheet.calls.mostRecent().args[0]).toBe(AddCardSheetComponent as never);
    expect(order()).toEqual(['body: ironMg']);
  });
});

describe('AddCardSheetComponent', () => {
  let fixture: ComponentFixture<AddCardSheetComponent>;
  let page: ReturnType<typeof pageDriver>;
  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const search = (value: string) => {
    page.el('ion-searchbar')!.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: trendsProviders });
    fixture = TestBed.createComponent(AddCardSheetComponent);
    const groups = defaultLayout().map(({ id, cards }) => ({ id, cards: cards.filter((card) => card !== 'expenditure') }));
    fixture.componentInstance.layout = TestBed.runInInjectionContext(() => signal(groups));
    fixture.componentInstance.data = newUser({ nutrition: nutritionOf(4, { ironMg: [4.6, 2], vitaminCMg: 80 }) });
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  it('has only the cards that are not on the Dashboard, with what was eaten of each today', () => {
    expect(texts('h3')).toEqual(['Insights', 'Carbs', 'Fats', 'Vitamins', 'Minerals', 'Amino acids', 'Other']);
    expect(texts('li')[0]).toBe('Expenditure');
    search('iron');
    expect(texts('li')).toEqual(['Iron at least 4.6 mg']);
    search(' VITAMIN C ');
    expect(texts('li')).toEqual(['Vitamin C 80 mg']);
    search('pizza');
    expect(texts('li')).toEqual([]);
    expect(page.text('.none')).toBe('No card with that name.');
  });

  it('adds a card at the end of its group, and stays open for more', () => {
    page.click('button[aria-label="Add Expenditure"]');
    page.click('button[aria-label="Add Iron"]');
    const [insights, , nutrition] = fixture.componentInstance.layout();
    expect(insights.cards).toEqual(['weight-trend', 'energy-balance', 'goal-progress', 'expenditure']);
    expect(nutrition.cards[nutrition.cards.length - 1]).toBe('ironMg');
    expect(texts('h3')[0]).toBe('Carbs');
    expect(page.el('button[aria-label="Add Iron"]')).toBeNull();
  });
});
