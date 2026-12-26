import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { loadError } from '../../core/save-error';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { SoftDelete, UndoToastService } from '../../shared/ui/undo-toast.service';
import { addDays } from '../log/days';
import { TODAY, expectLoad, trendsProviders, weighIn } from './trends.testing';
import { WeighInSheetComponent } from './weigh-in-sheet.component';
import { WeightChartComponent } from './weight-chart.component';
import { ScaleWeightPage } from './scale-weight.page';

describe('ScaleWeightPage', () => {
  let fixture: ComponentFixture<ScaleWeightPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let openSheet: jasmine.Spy;
  let softDelete: jasmine.Spy;
  const [old, before, latest] = [weighIn('2025-03-10', 75), weighIn('2026-12-20', 73.4), weighIn(TODAY, 73)];

  const all = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  const texts = (selector: string) => all(selector).map((el) => el.textContent!.replace(/\s+/g, ' ').trim());
  const rows = () => texts('.weigh-in');
  const enter = () => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
  };
  const open = (...weighIns: WeighIn[]) => {
    enter();
    expectLoad(http).answer(weighIns);
    fixture.detectChanges();
  };
  const choose = (range: string) => {
    page.el('ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value: range } }));
    fixture.detectChanges();
  };
  /** What the chart was given to draw */
  const chart = () => {
    const component = fixture.debugElement.query(By.directive(WeightChartComponent))
      .componentInstance as WeightChartComponent;
    const { data, options } = component.config();
    const day = (x: number) => new Date(x).toISOString().slice(0, 10);
    const points = (label: string) =>
      (data.datasets.find((set) => set.label === label)!.data as { x: number; y: number | null }[])
        .filter(({ y }) => y !== null)
        .map(({ x, y }) => [day(x), y] as const);
    const x = options!.scales!['x']!;
    return { scale: points('Scale'), from: day(x.min as number), to: day(x.max as number), data };
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    softDelete = spyOn(TestBed.inject(UndoToastService), 'softDelete').and.resolveTo('deleted');
    fixture = TestBed.createComponent(ScaleWeightPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  describe('the chart', () => {
    it('draws scale weight alone over three months at first, with a dot for each', () => {
      open(old, before, latest);
      expect(chart().scale).toEqual([[before.date, 73.4], [TODAY, 73]]);
      expect(chart().data.datasets.map(({ label }) => label)).toEqual(['Scale']);
      expect(chart().data.datasets[0].pointRadius as number).toBeGreaterThan(0);
      expect([chart().from, chart().to]).toEqual(['2026-09-25', TODAY]);
      expect(texts('.legend li')).toEqual(['Scale weight']);
    });

    it('has a line without dots once they would run into each other', () => {
      open(...Array.from({ length: 60 }, (_, i) => weighIn(addDays('2026-10-27', i), 73)));
      expect(chart().data.datasets[0].pointRadius as number).toBe(0);
    });

    it('shows the average and the change of the weigh-ins in the range', () => {
      open(old, before, latest);
      expect(texts('.figure')).toEqual(['Average 73.2 kg', 'Change −0.4 kg']);
      choose('All');
      expect(texts('.figure')).toEqual(['Average 73.8 kg', 'Change −2.0 kg']);
    });

    it('shows no figures for a range without a weigh-in', () => {
      open(old);
      expect(texts('.figure')).toEqual(['Average – kg', 'Change – kg']);
    });

    it('says in words what it shows', () => {
      open(old, before, latest);
      const label = page.el('canvas')!.getAttribute('aria-label');
      expect(label).toBe('Scale weight, 25 Sep 2026 to 25 Dec 2026. From 73.4 to 73.0 kg.');
    });
  });

  describe('a weigh-in saved in the sheet', () => {
    it('is on the chart and in the list without opening the page again', () => {
      open(before);
      const added = weighIn(TODAY, 72.6);
      TestBed.inject(WeighInsService).save(added).subscribe();
      http.expectOne({ method: 'PUT', url: `/api/weigh-ins/${TODAY}` }).flush(added);
      fixture.detectChanges();
      expect(rows()[0]).toBe('Friday 25 December 72.6 kg');
      expect(chart().scale.slice(-1)[0]).toEqual([TODAY, 72.6]);
      expectLoad(http).answer([weighIn('2026-12-01', 74), before, added]);
      fixture.detectChanges();
      expect(chart().scale[0]).toEqual(['2026-12-01', 74]);
    });
  });

  describe('the list', () => {
    it('has the newest first by month, whatever the range, one still to come included', () => {
      open(old, latest, weighIn('2026-12-26', 72));
      choose('1W');
      expect(texts('h2')).toEqual(['December 2026', 'March 2025']);
      expect(rows()).toEqual([
        'Saturday 26 December 72.0 kg',
        'Friday 25 December 73.0 kg',
        'Monday 10 March 75.0 kg',
      ]);
      expect(chart().to).toBe(TODAY);
    });

    it('starts with two months, and shows three more on a tap', () => {
      open(...Array.from({ length: 200 }, (_, i) => weighIn(addDays('2026-01-01', i), 73)));
      expect(texts('h2')).toEqual(['July 2026', 'June 2026']);
      page.click('.show-earlier');
      expect(texts('h2').length).toBe(5);
      page.click('.show-earlier');
      expect(rows().length).toBe(200);
      expect(page.el('.show-earlier')).toBeNull();
    });

    it('opens a tapped weigh-in in the sheet', () => {
      open(before, latest);
      all('.weigh-in')[1].click();
      expect(openSheet).toHaveBeenCalledOnceWith(WeighInSheetComponent, {
        label: 'Edit weigh-in',
        props: { date: before.date, weighIn: before },
      });
    });

    it('takes a swiped one off the list and the chart at once, and Undo puts it back', () => {
      open(before, latest);
      page.click('ion-item-option[aria-label="Delete the weigh-in of Friday, 25 December 2026"]');
      const job = softDelete.calls.mostRecent().args[0] as SoftDelete;
      expect(job.title).toBe('Weigh-in deleted');
      job.hide();
      fixture.detectChanges();
      expect(rows()).toEqual(['Sunday 20 December 73.4 kg']);
      expect(chart().scale).toEqual([[before.date, 73.4]]);
      job.restore();
      fixture.detectChanges();
      expect(rows().length).toBe(2);
      expect(chart().scale.length).toBe(2);
    });
  });

  it('opens the sheet from its header', () => {
    open();
    page.click('ion-header .add-weigh-in');
    expect(openSheet).toHaveBeenCalledOnceWith(WeighInSheetComponent, jasmine.objectContaining({ props: { date: TODAY } }));
  });

  it('says that there is nothing yet, without a chart', () => {
    open();
    expect(page.text('.empty-note')).toBe('No weigh-ins yet. Tap Add to enter your first.');
    expect(page.el('canvas')).toBeNull();
    expect(page.el('ion-segment')).toBeNull();
  });

  it('shows that it is loading, and offers to try again when that failed', () => {
    enter();
    expect(page.el('ion-spinner')).toBeTruthy();
    expectLoad(http).list.flush({}, { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();
    expect(page.el('ion-spinner')).toBeNull();
    expect(page.text('.load-error p')).toBe(loadError({ status: 500 } as never));
    page.click('.load-error ion-button');
    expectLoad(http).answer([latest]);
    fixture.detectChanges();
    expect(page.el('.load-error')).toBeNull();
    expect(rows().length).toBe(1);
  });
});
