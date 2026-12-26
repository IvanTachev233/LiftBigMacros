import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ToastController, ToastOptions } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { NoticeService } from './notice.service';

describe('NoticeService', () => {
  let notices: NoticeService;
  let auth: AuthService;
  let toasts: { options: ToastOptions; present: jasmine.Spy; dismiss: jasmine.Spy; remove: jasmine.Spy }[];

  beforeEach(() => {
    toasts = [];
    const create = async (options: ToastOptions) => {
      const toast = {
        options,
        present: jasmine.createSpy('present').and.resolveTo(),
        dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
        remove: jasmine.createSpy('remove'),
      };
      toasts.push(toast);
      return toast;
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ToastController, useValue: { create } },
      ],
    });
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken({ id: 'u1' }), 'r1');
    notices = TestBed.inject(NoticeService);
    TestBed.inject(ApplicationRef).tick();
  });

  afterEach(() => clearStoredSession());

  it('says what was added, with Undo, clear of what it must not cover', async () => {
    const undo = jasmine.createSpy('undo');
    const footer = document.createElement('div');
    await notices.added('Oats', undo, footer);
    const { options, present } = toasts[0];
    expect(options.header).toBe('Added Oats');
    expect(options.cssClass).toBe('undo-toast');
    expect(options.positionAnchor).toBe(footer);
    expect(present).toHaveBeenCalledTimes(1);
    expect(undo).not.toHaveBeenCalled();
    const [button] = options.buttons as { text: string; handler: () => void }[];
    expect(button.text).toBe('Undo');
    button.handler();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('says what was copied in the same way', async () => {
    const undo = jasmine.createSpy('undo');
    await notices.copied('2 entries copied to tomorrow', undo);
    expect(toasts[0].options.header).toBe('2 entries copied to tomorrow');
    (toasts[0].options.buttons as { handler: () => void }[])[0].handler();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('has no Undo for what cannot be undone', async () => {
    await notices.added('Oats', null);
    expect(toasts[0].options.buttons).toEqual([]);
  });

  it('shows only the last of several adds', async () => {
    await notices.added('Oats', () => undefined);
    await Promise.all([notices.added('Bread', () => undefined), notices.added('Soup', () => undefined)]);
    expect(toasts.map(({ options, present }) => [options.header, present.calls.count()])).toEqual([
      ['Added Oats', 1],
      ['Added Bread', 0],
      ['Added Soup', 1],
    ]);
    expect(toasts[0].dismiss).toHaveBeenCalledTimes(1);
    // Ionic has put it on the page already
    expect(toasts[1].remove).toHaveBeenCalledTimes(1);
  });

  it('can be taken away, also while it is being made', async () => {
    await notices.added('Oats', () => undefined);
    const next = notices.added('Bread', () => undefined);
    notices.clear();
    await next;
    expect(toasts[0].dismiss).toHaveBeenCalledTimes(1);
    expect(toasts[1].present).not.toHaveBeenCalled();
  });

  it('goes when another user signs in', async () => {
    await notices.added('Oats', () => undefined);
    auth.setSession(fakeToken({ id: 'u2' }), 'r2');
    TestBed.inject(ApplicationRef).tick();
    expect(toasts[0].dismiss).toHaveBeenCalledTimes(1);
  });
});
