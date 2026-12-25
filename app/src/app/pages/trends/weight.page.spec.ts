import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { loadError } from '../../core/save-error';
import { ThemeService } from '../../core/theme.service';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { SoftDelete, UndoToastService } from '../../shared/ui/undo-toast.service';
import { addDays } from '../log/days';
import { TODAY, expectLoad, trendsProviders, weighIn } from './trends.testing';
import { WeighInSheetComponent } from './weigh-in-sheet.component';
import { WeightChartComponent } from './weight-chart.component';
import { WeightPage } from './weight.page';

describe('WeightPage', () => {
  let fixture: ComponentFixture<WeightPage>;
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
    return { scale: points('Scale'), trend: points('Trend'), from: day(x.min as number), to: day(x.max as number), data };
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    softDelete = spyOn(TestBed.inject(UndoToastService), 'softDelete').and.resolveTo('deleted');
    fixture = TestBed.createComponent(WeightPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  describe('the chart', () => {
    it('draws scale weight and trend weight over three months at first', () => {
      open(old, before, latest);
      expect(chart().scale).toEqual([[before.date, 73.4], [TODAY, 73]]);
      expect(chart().trend.length).toBe(92);
      expect([chart().from, chart().to]).toEqual(['2026-09-25', TODAY]);
      expect(texts('.legend li')).toEqual(['Trend weight', 'Scale weight']);
    });

    it('switches between the six ranges without asking the API again', () => {
      open(old, before, latest);
      expect(texts('ion-segment-button [aria-hidden]')).toEqual(['1W', '1M', '3M', '6M', '1Y', 'All']);
      expect(texts('ion-segment-button .visually-hidden')).toEqual([
        '1 week',
        '1 month',
        '3 months',
        '6 months',
        '1 year',
        'Everything',
      ]);
      const starts: Record<string, string> = {};
      for (const range of ['1W', '1M', '6M', '1Y', 'All', '3M']) {
        choose(range);
        starts[range] = chart().from;
        expect(chart().trend[0][0]).withContext(range).toBe(chart().from);
        expect(chart().to).toBe(TODAY);
        expect((page.el('ion-segment') as HTMLIonSegmentElement).value).toBe(range);
      }
      expect(starts).toEqual({
        '1W': '2026-12-19',
        '1M': '2026-11-25',
        '3M': '2026-09-25',
        '6M': '2026-06-25',
        '1Y': '2025-12-25',
        All: old.date,
      });
      choose('All');
      expect(chart().scale.map(([date]) => date)).toEqual([old.date, before.date, TODAY]);
    });

    it('shows the trend now and its change over the range', () => {
      open(old, before, latest);
      // 655 days after the first weigh-in
      expect(texts('.figure')).toEqual(['Trend weight 76.6 kg', 'Change +0.9 kg']);
      choose('1W');
      expect(texts('.figure')[1]).toBe('Change +0.1 kg');
      expect(page.text('.period')).toBe('19 Dec 2026 – 25 Dec 2026');
    });

    it('says in words what it shows', () => {
      open(old, before, latest);
      choose('1W');
      const label = page.el('canvas')!.getAttribute('aria-label');
      expect(label).toBe('Scale weight and trend weight, 19 Dec 2026 to 25 Dec 2026. Trend 76.5 to 76.6 kg.');
    });

    it('keeps a range that is longer than the history', () => {
      open(before, latest);
      choose('1Y');
      expect(chart().from).toBe('2025-12-25');
      expect(chart().trend[0][0]).toBe(before.date);
      choose('All');
      expect(chart().from).toBe(before.date);
    });

    it('gives a steady weight a scale of at least 1 kg', () => {
      open(weighIn(TODAY, 70));
      const component = fixture.debugElement.query(By.directive(WeightChartComponent)).componentInstance as WeightChartComponent;
      const y = component.config().options!.scales!['y'] as { suggestedMin: number; suggestedMax: number };
      expect([y.suggestedMin, y.suggestedMax]).toEqual([69.5, 70.5]);
    });

    it('has axis labels that can be read in both themes', () => {
      const root = document.documentElement;
      const token = (name: string) => getComputedStyle(root).getPropertyValue(name).trim();
      open(before, latest);
      const { options } = (
        fixture.debugElement.query(By.directive(WeightChartComponent)).componentInstance as WeightChartComponent
      ).config();
      // Which colour it is; its contrast on the page is checked in theme.spec.ts
      for (const axis of ['x', 'y']) expect(options!.scales![axis]!.ticks!.color).toBe(token('--text-2'));
    });

    it('takes its colours from the tokens of the theme, also when it changes', () => {
      const theme = TestBed.inject(ThemeService);
      const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const colours = () => chart().data.datasets.map((set) => set.borderColor);
      try {
        theme.set('dark');
        open(before, latest);
        const dark = colours();
        expect(dark).toEqual([token('--text'), token('--text-3')]);
        theme.set('light');
        fixture.detectChanges();
        expect(colours()).toEqual([token('--text'), token('--text-3')]);
        expect(colours()).not.toEqual(dark);
      } finally {
        theme.set('dark');
        document.documentElement.removeAttribute('data-theme');
        document.documentElement.classList.remove('ion-palette-dark');
        localStorage.removeItem('macros-theme');
      }
    });
  });

  describe('a weigh-in saved in the sheet', () => {
    it('is on the chart and in the list without opening the page again', () => {
      open(before);
      const added = weighIn(TODAY, 72.6);
      TestBed.inject(WeighInsService).save(added).subscribe();
      http.expectOne({ method: 'PUT', url: `/api/weigh-ins/${TODAY}` }).flush(added);
      fixture.detectChanges();
      expect(rows()[0]).toBe('Friday, 25 December 2026 72.6 kg');
      expect(chart().scale.slice(-1)[0]).toEqual([TODAY, 72.6]);
      expectLoad(http).answer([weighIn('2026-12-01', 74), before, added]);
      fixture.detectChanges();
      expect(chart().trend[0][0]).toBe('2026-12-01');
    });
  });

  describe('the list', () => {
    it('has the newest first, whatever the range, one still to come included', () => {
      open(old, latest, weighIn('2026-12-26', 72));
      choose('1W');
      expect(rows()).toEqual([
        'Saturday, 26 December 2026 72.0 kg',
        'Friday, 25 December 2026 73.0 kg',
        'Monday, 10 March 2025 75.0 kg',
      ]);
      expect(chart().to).toBe(TODAY);
    });

    it('starts with thirty, and shows more on a tap', () => {
      open(...Array.from({ length: 200 }, (_, i) => weighIn(addDays('2026-01-01', i), 73)));
      expect(rows().length).toBe(30);
      page.click('.show-more');
      expect(rows().length).toBe(120);
      page.click('.show-more');
      expect(rows().length).toBe(200);
      expect(page.el('.show-more')).toBeNull();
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
      expect(rows()).toEqual(['Sunday, 20 December 2026 73.4 kg']);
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
