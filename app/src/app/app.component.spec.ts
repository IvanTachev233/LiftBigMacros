import { TestBed } from '@angular/core/testing';
import { IonicModule, NavController, Platform } from '@ionic/angular';
import { AppComponent } from './app.component';
import { NATIVE_APP } from './core/native';

type Handler = (processNextHandler: () => void) => unknown;

describe('The phone’s back button', () => {
  let minimizeApp: jasmine.Spy<() => Promise<void>>;
  let pop: jasmine.Spy<() => Promise<boolean>>;
  /** What Ionic's own overlays and pages add to the same press */
  let others: { priority: number; handler: jasmine.Spy }[];

  const start = (app: { minimizeApp: typeof minimizeApp } | null) => {
    TestBed.configureTestingModule({
      declarations: [AppComponent],
      imports: [IonicModule.forRoot()],
      providers: [{ provide: NATIVE_APP, useValue: app }],
    }).overrideTemplate(AppComponent, '');
    pop = spyOn(TestBed.inject(NavController), 'pop');
    TestBed.createComponent(AppComponent);
  };

  /** One press, as Ionic sends it: the highest priority runs, the last registered of equals */
  const press = async () => {
    const handlers: { priority: number; handler: Handler }[] = [...others];
    const register = (priority: number, handler: Handler) => handlers.push({ priority, handler });
    // Not as an event on the document, where the platforms of earlier specs still listen
    TestBed.inject(Platform).backButton.next({ register } as never);
    const first = handlers.reduce((best, next) => (next.priority >= best.priority ? next : best));
    await first.handler(() => undefined);
  };

  beforeEach(() => {
    others = [];
    minimizeApp = jasmine.createSpy('minimizeApp').and.resolveTo();
  });

  it('goes back one page when there is one', async () => {
    start({ minimizeApp });
    pop.and.resolveTo(true);
    await press();
    expect(pop).toHaveBeenCalledTimes(1);
    expect(minimizeApp).not.toHaveBeenCalled();
  });

  it('puts the app in the background from a page with none before it', async () => {
    start({ minimizeApp });
    pop.and.resolveTo(false);
    await press();
    expect(minimizeApp).toHaveBeenCalledTimes(1);
  });

  it('leaves an open sheet to Ionic, which closes it and nothing else', async () => {
    start({ minimizeApp });
    pop.and.resolveTo(false);
    const closeSheet = jasmine.createSpy('closeSheet');
    others = [{ priority: 100, handler: closeSheet }];
    await press();
    expect(closeSheet).toHaveBeenCalled();
    expect(pop).not.toHaveBeenCalled();
    expect(minimizeApp).not.toHaveBeenCalled();
  });

  it('stays Ionic’s in a browser', async () => {
    start(null);
    pop.and.resolveTo(true);
    await press();
    expect(pop).toHaveBeenCalledTimes(1);
  });
});
