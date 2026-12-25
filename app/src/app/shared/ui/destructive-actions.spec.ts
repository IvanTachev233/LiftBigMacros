import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { IonicModule, ToastController } from '@ionic/angular';
import { EMPTY, of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { SwipeDeleteRowComponent } from './swipe-delete-row.component';
import { SoftDelete, UNDO_MS, UndoToastService } from './undo-toast.service';

describe('SwipeDeleteRowComponent', () => {
  @Component({
    imports: [SwipeDeleteRowComponent, IonicModule],
    template: `
      <app-swipe-delete-row [label]="'Delete Oats'" [disabled]="locked" (delete)="deleted = deleted + 1">
        <ion-item><span class="row-text">Oats</span></ion-item>
      </app-swipe-delete-row>
    `,
  })
  class HostComponent {
    locked = false;
    deleted = 0;
  }

  let fixture: ComponentFixture<HostComponent>;
  const el = (s: string) => fixture.nativeElement.querySelector(s) as HTMLElement | null;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('wraps the row in a sliding item with one inset, expandable Delete option', () => {
    expect(el('ion-item-sliding ion-item .row-text')).toBeTruthy();
    const options = fixture.nativeElement.querySelectorAll('ion-item-option');
    expect(options.length).toBe(1);
    const option = options[0] as HTMLIonItemOptionElement;
    expect(option.classList).toContain('swipe-delete');
    expect(option.expandable).toBeTrue();
    expect(option.getAttribute('aria-label')).toBe('Delete Oats');
    expect(option.querySelector('ion-icon')!.getAttribute('name')).toBe('trash-outline');
    expect(option.textContent!.trim()).toBe('Delete');
    expect(el('ion-item-options')!.getAttribute('side')).toBe('end');
  });

  it('tapping Delete or a full swipe emits delete', async () => {
    el('ion-item-option')!.click();
    await fixture.whenStable();
    el('ion-item-options')!.dispatchEvent(new CustomEvent('ionSwipe', { detail: { side: 'end' } }));
    await fixture.whenStable();
    expect(fixture.componentInstance.deleted).toBe(2);
  });

  it('a locked row has no option and does not slide', () => {
    fixture.componentInstance.locked = true;
    fixture.detectChanges();
    expect(el('ion-item-option')).toBeNull();
    expect((el('ion-item-sliding') as HTMLIonItemSlidingElement).disabled).toBeTrue();
  });
});

describe('UndoToastService', () => {
  let toasts: jasmine.SpyObj<ToastController>;
  let toast: jasmine.SpyObj<HTMLIonToastElement>;
  let end: (role: string) => void;
  let job: jasmine.SpyObj<SoftDelete> & SoftDelete;
  let commit: jasmine.Spy;
  let auth: AuthService;

  // Each toast ends on its own; `end` ends the newest one
  function newToast() {
    let finish!: (v: { role: string }) => void;
    const dismissed = new Promise<{ role: string }>((r) => (finish = r));
    const t = jasmine.createSpyObj<HTMLIonToastElement>('toast', ['present', 'onWillDismiss', 'dismiss']);
    t.present.and.resolveTo();
    t.onWillDismiss.and.returnValue(dismissed as any);
    t.dismiss.and.callFake(async (_d?: unknown, role?: string) => {
      finish({ role: role ?? 'timeout' });
      return true;
    });
    end = (role) => finish({ role });
    return t;
  }

  beforeEach(() => {
    toast = newToast();
    toasts = jasmine.createSpyObj<ToastController>('ToastController', ['create']);
    toasts.create.and.resolveTo(toast);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ToastController, useValue: toasts },
      ],
    });
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken(), 'r1');
    commit = jasmine.createSpy('commit').and.returnValue(of(null));
    job = {
      title: 'Food deleted',
      sub: 'Oats',
      hide: jasmine.createSpy('hide'),
      restore: jasmine.createSpy('restore'),
      commit,
      done: jasmine.createSpy('done'),
      failed: "Couldn't delete the food",
    } as any;
  });

  afterEach(clearStoredSession);

  const presented = () => new Promise<void>((r) => toast.present.and.callFake(async () => r()));

  it('hides first, shows a 5 s toast with Undo, and deletes only when it runs out', async () => {
    const shown = presented();
    const result = TestBed.inject(UndoToastService).softDelete(job);
    await shown;
    expect(job.hide).toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
    expect(toasts.create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        header: 'Food deleted',
        message: 'Oats',
        icon: 'trash-outline',
        duration: UNDO_MS,
        position: 'bottom',
        cssClass: 'undo-toast',
        buttons: [{ text: 'Undo', role: 'cancel' }],
      }),
    );
    expect(UNDO_MS).toBe(5000);

    end('timeout');
    expect(await result).toBe('deleted');
    expect(commit).toHaveBeenCalledTimes(1);
    expect(job.done).toHaveBeenCalled();
    expect(job.restore).not.toHaveBeenCalled();
  });

  it('Undo restores and sends nothing', async () => {
    const shown = presented();
    const result = TestBed.inject(UndoToastService).softDelete(job);
    await shown;
    end('cancel');
    expect(await result).toBe('undone');
    expect(job.restore).toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('a failed delete restores and shows the error', async () => {
    commit.and.returnValue(throwError(() => new Error('500')));
    const error = jasmine.createSpyObj<HTMLIonToastElement>('error', ['present']);
    error.present.and.resolveTo();
    toasts.create.and.returnValues(Promise.resolve(toast), Promise.resolve(error));
    const shown = presented();
    const result = TestBed.inject(UndoToastService).softDelete(job);
    await shown;
    end('timeout');
    expect(await result).toBe('failed');
    expect(job.restore).toHaveBeenCalled();
    expect(toasts.create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ message: "Couldn't delete the food", color: 'danger' }),
    );
  });

  it('a second delete sends the pending one at once', async () => {
    const service = TestBed.inject(UndoToastService);
    const shown = presented();
    const first = service.softDelete(job);
    await shown;

    const second = newToast();
    toasts.create.and.resolveTo(second);
    const secondShown = new Promise<void>((r) => second.present.and.callFake(async () => r()));
    const other = { ...job, commit: jasmine.createSpy('commit2').and.returnValue(of(null)) };
    const next = service.softDelete(other);
    expect(await first).toBe('deleted');
    expect(commit).toHaveBeenCalledTimes(1);
    await secondShown;
    expect(other.commit).not.toHaveBeenCalled();
    end('cancel');
    expect(await next).toBe('undone');
  });

  it('anchors above the buttons of a tab, which are above the tab bar', async () => {
    const tabs = document.createElement('ion-tabs');
    tabs.innerHTML = '<ion-footer></ion-footer><ion-tab-bar></ion-tab-bar>';
    tabs.style.cssText = 'display:block;position:static';
    const [footer, tabBar] = Array.from(tabs.children) as HTMLElement[];
    for (const el of [footer, tabBar]) el.style.cssText = 'display:block;height:50px';
    document.body.appendChild(tabs);
    try {
      // Ionic, when an earlier spec has loaded it, lays them out at its first render
      while (!footer.offsetHeight) await new Promise((r) => setTimeout(r));
      const shown = presented();
      const result = TestBed.inject(UndoToastService).softDelete(job);
      await shown;
      expect(toasts.create.calls.mostRecent().args[0]!.positionAnchor).toBe(footer);
      end('cancel');
      await result;
    } finally {
      tabs.remove();
    }
  });

  it('anchors above the tab bar', async () => {
    const tabBar = document.createElement('ion-tab-bar');
    tabBar.style.cssText = 'display:block;height:50px';
    document.body.appendChild(tabBar);
    try {
      const shown = presented();
      const result = TestBed.inject(UndoToastService).softDelete(job);
      await shown;
      expect(toasts.create.calls.mostRecent().args[0]!.positionAnchor).toBe(tabBar);
      end('cancel');
      await result;
    } finally {
      tabBar.remove();
    }
  });

  describe('when the page is hidden, as before the app is closed', () => {
    let visibility: jasmine.Spy;
    const becomes = (state: DocumentVisibilityState) => {
      visibility.and.returnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
    };
    // What still runs before a page that was hidden stops: no timers or frames
    const microtasks = async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };

    beforeEach(() => {
      visibility = spyOnProperty(document, 'visibilityState').and.returnValue('visible');
    });

    it('sends the delete at once, once, and takes the toast with its Undo away', async () => {
      const shown = presented();
      const result = TestBed.inject(UndoToastService).softDelete(job);
      await shown;
      becomes('visible');
      await microtasks();
      expect(commit).not.toHaveBeenCalled();

      // Hidden pages get no frames, so a toast that closes with an animation never ends there
      toast.dismiss.and.returnValue(new Promise(() => undefined));
      becomes('hidden');
      await microtasks();
      expect(commit).toHaveBeenCalledTimes(1);
      expect(toast.dismiss).toHaveBeenCalledOnceWith(undefined, 'timeout');
      expect(await result).toBe('deleted');

      becomes('hidden');
      end('cancel');
      await microtasks();
      expect(commit).toHaveBeenCalledTimes(1);
      expect(job.restore).not.toHaveBeenCalled();
    });

    it('sends the delete even if its toast was not up yet', async () => {
      let create!: (t: HTMLIonToastElement) => void;
      toasts.create.and.returnValue(new Promise((r) => (create = r)));
      const result = TestBed.inject(UndoToastService).softDelete(job);
      becomes('hidden');
      expect(await result).toBe('deleted');
      expect(commit).toHaveBeenCalledTimes(1);
      create(toast);
      await microtasks();
      expect(toast.dismiss).toHaveBeenCalled();
    });

    it('sends nothing after Undo', async () => {
      const shown = presented();
      const result = TestBed.inject(UndoToastService).softDelete(job);
      await shown;
      end('cancel');
      expect(await result).toBe('undone');
      becomes('hidden');
      await microtasks();
      expect(commit).not.toHaveBeenCalled();
    });
  });

  describe('when someone else signs in', () => {
    for (const [change, by] of [
      ['another user', () => auth.setSession(fakeToken({ id: 'u2' }), 'r2')],
      ['signing out', () => auth.logout()],
    ] as const) {
      it(`takes the toast away at once, and sends nothing, on ${change}`, async () => {
        spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
        const shown = presented();
        const result = TestBed.inject(UndoToastService).softDelete(job);
        await shown;
        TestBed.tick();
        expect(toast.dismiss).not.toHaveBeenCalled();
        by();
        TestBed.tick();
        expect(await result).toBe('undone');
        expect(toast.dismiss).toHaveBeenCalledOnceWith(undefined, 'timeout');
        expect(commit).not.toHaveBeenCalled();
      });
    }

    it('keeps the toast when the session is only renewed', async () => {
      const shown = presented();
      const result = TestBed.inject(UndoToastService).softDelete(job);
      await shown;
      auth.setSession(fakeToken({ jti: 'renewed' }), 'r2');
      TestBed.tick();
      expect(toast.dismiss).not.toHaveBeenCalled();
      end('timeout');
      expect(await result).toBe('deleted');
    });

    it('sends no delete in their name', async () => {
      const shown = presented();
      const result = TestBed.inject(UndoToastService).softDelete(job);
      await shown;
      auth.setSession(fakeToken({ id: 'u2' }), 'r2');
      end('timeout');
      expect(await result).toBe('undone');
      expect(commit).not.toHaveBeenCalled();
      expect(toasts.create).toHaveBeenCalledTimes(1);
    });

    it('ends quietly when the delete was already sent and its answer is dropped', async () => {
      commit.and.returnValue(EMPTY);
      const shown = presented();
      const result = TestBed.inject(UndoToastService).softDelete(job);
      await shown;
      end('timeout');
      expect(await result).toBe('deleted');
      expect(toasts.create).toHaveBeenCalledTimes(1);
    });
  });
});
