import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { EstimateState, ExpenditureDay } from '../../core/expenditure.service';
import { loadError } from '../../core/save-error';
import { ThemeService } from '../../core/theme.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { pageDriver } from '../../shared/page.testing';
import { contrast } from '../../../theme/colour.testing';
import { ExpenditureChartComponent } from './expenditure-chart.component';
import { ExpenditurePage } from './expenditure.page';
import { TODAY, expectEstimates, expectLoad, fakeEstimates, trendsProviders, weighIn } from './trends.testing';

const STATES: EstimateState[] = ['ON_PAUSE', 'UPDATING', 'CONFIDENT'];

describe('ExpenditurePage', () => {
  let fixture: ComponentFixture<ExpenditurePage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;

  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector), (el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const enter = () => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
  };
  const answer = (days: ExpenditureDay[]) => {
    expectLoad(http).answer([weighIn(TODAY, 73)]);
    expectEstimates(http).answer(days);
    fixture.detectChanges();
  };
  const open = (days: ExpenditureDay[]) => {
    enter();
    answer(days);
  };
  const choose = (range: string) => {
    page.el('ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value: range } }));
    fixture.detectChanges();
  };
  const config = () =>
    (
      fixture.debugElement.query(By.directive(ExpenditureChartComponent)).componentInstance as ExpenditureChartComponent
    ).config();
  const day = (x: number) => new Date(x).toISOString().slice(0, 10);
  /** What the chart was given to draw */
  const chart = () => {
    const { data, options } = config();
    const set = (label: string) => data.datasets.find((dataset) => dataset.label === label)!;
    const values = (label: string) => (set(label).data as { x: number; y: number }[]).map(({ y }) => y);
    const line = set('Expenditure');
    const x = options!.scales!['x']!;
    return {
      dates: (line.data as { x: number }[]).map(({ x }) => day(x)),
      estimate: values('Expenditure'),
      low: values('Low'),
      high: values('High'),
      line,
      band: set('High'),
      from: day(x.min as number),
      to: day(x.max as number),
      markers: (line.data as unknown[])
        .map((_, i) => ({
          shape: (line.pointStyle as string[])[i],
          fill: (line.pointBackgroundColor as string[])[i],
          radius: (line.pointRadius as number[])[i],
        })),
    };
  };
  const withThemes = (check: (theme: 'dark' | 'light') => void) => {
    const service = TestBed.inject(ThemeService);
    try {
      for (const theme of ['dark', 'light'] as const) {
        service.set(theme);
        fixture.detectChanges();
        check(theme);
      }
    } finally {
      service.set('dark');
      document.documentElement.removeAttribute('data-theme');
      document.documentElement.classList.remove('ion-palette-dark');
      localStorage.removeItem('macros-theme');
    }
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ExpenditurePage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  describe('the markers', () => {
    it('are an open square on pause, an open circle while updating and a filled one when confident', () => {
      open(fakeEstimates(STATES));
      const [paused, updating, confident] = chart().markers;
      const [accent, page_] = ['--accent-text', '--bg'].map(token);
      expect(paused).toEqual(jasmine.objectContaining({ shape: 'rect', fill: page_ }));
      expect(updating).toEqual(jasmine.objectContaining({ shape: 'circle', fill: page_ }));
      expect(confident).toEqual(jasmine.objectContaining({ shape: 'circle', fill: accent }));
      expect(chart().line.pointBorderColor as unknown).toBe(accent);
      expect(chart().markers.every(({ radius }) => radius > 0)).toBeTrue();
    });

    it('are on every day of a week', () => {
      open(fakeEstimates(Array(200).fill('CONFIDENT')));
      choose('1W');
      expect(chart().markers.length).toBe(7);
      expect(chart().markers.every(({ radius }) => radius > 0)).toBeTrue();
    });

    it('are evenly apart over a longer range, today always with one', () => {
      open(fakeEstimates(Array(200).fill('CONFIDENT')));
      const marked = chart()
        .markers.map(({ radius }, i) => (radius > 0 ? i : -1))
        .filter((i) => i >= 0);
      expect(chart().markers.length).toBe(92);
      expect(marked.length).toBeLessThanOrEqual(14);
      expect(marked[marked.length - 1]).toBe(91);
      expect(new Set(marked.slice(1).map((i, at) => i - marked[at])).size).toBe(1);
    });

    it('are explained next to the chart', () => {
      open(fakeEstimates(STATES));
      expect(texts('.legend li')).toEqual(['Range', 'Confident', 'Updating', 'On pause']);
      expect(page.el('.legend .on-pause')).toBeTruthy();
      expect(page.el('.legend .updating')).toBeTruthy();
      expect(page.el('.legend .confident')).toBeTruthy();
    });
  });

  describe('the range', () => {
    for (const [state, name] of [
      ['ON_PAUSE', 'On pause'],
      ['UPDATING', 'Updating'],
      ['CONFIDENT', 'Confident'],
    ] as const) {
      it(`is drawn and written when the estimate is: ${name}`, () => {
        open(fakeEstimates([state, state]));
        expect(chart().estimate).toEqual([2500, 2510]);
        expect(chart().low).toEqual([2200, 2210]);
        expect(chart().high).toEqual([2800, 2810]);
        // Filled down to the dataset after it, which is Low
        const { datasets } = config().data;
        expect(chart().band.fill).toBe('+1');
        expect(datasets[datasets.indexOf(chart().band) + 1].label).toBe('Low');
        expect(texts('.figure')).toEqual(['Average 2,505 kcal', 'Change +10 kcal']);
        expect(page.text('.state .with-unit')).toBe('2,510 kcal now');
        expect(page.text('.state-range')).toBe('Range 2,210 – 2,810 kcal');
        expect(page.text('.state-name')).toBe(name);
        expect(page.text('.state-meaning')).toBeTruthy();
      });
    }

    it('says what an estimate on pause stays at until there are logs again', () => {
      open(fakeEstimates(['ON_PAUSE']));
      expect(page.text('.state-meaning')).toContain('stays as it is until you log again');
    });

    it('fits on the scale', () => {
      open(fakeEstimates(STATES));
      const y = config().options!.scales!['y'] as { suggestedMin: number; suggestedMax: number };
      expect(y.suggestedMin).toBeLessThanOrEqual(2200);
      expect(y.suggestedMax).toBeGreaterThanOrEqual(2820);
    });
  });

  it('switches between the six ranges without asking the API again', () => {
    open(fakeEstimates(Array(500).fill('UPDATING')));
    expect(texts('ion-segment-button [aria-hidden]')).toEqual(['1W', '1M', '3M', '6M', '1Y', 'All']);
    const starts: Record<string, string> = { '3M': chart().from };
    for (const range of ['1W', '1M', '6M', '1Y', 'All']) {
      choose(range);
      starts[range] = chart().from;
      expect(chart().dates[0]).withContext(range).toBe(chart().from);
      expect(chart().to).toBe(TODAY);
      expect(page.el<HTMLIonSegmentElement>('ion-segment')!.value).toBe(range);
    }
    expect(starts).toEqual({
      '1W': '2026-12-19',
      '1M': '2026-11-25',
      '3M': '2026-09-25',
      '6M': '2026-06-25',
      '1Y': '2025-12-25',
      All: '2025-08-13',
    });
    choose('1W');
    expect(page.text('.period')).toBe('19 Dec 2026 – 25 Dec 2026');
  });

  it('draws the line in the accent and the band in the colour of the range of each theme, and follows a change', () => {
    open(fakeEstimates(STATES));
    const lines: string[] = [];
    withThemes((theme) => {
      const accent = token('--accent-text');
      expect(chart().line.borderColor).withContext(theme).toBe(accent);
      expect(chart().band.backgroundColor).withContext(theme).toBe(token('--expenditure-range'));
      expect(contrast(accent, token('--bg'))).withContext(theme).toBeGreaterThanOrEqual(3);
      expect(chart().markers[2].fill).withContext(theme).toBe(accent);
      lines.push(chart().line.borderColor as string);
    });
    expect(lines[0]).not.toBe(lines[1]);
  });

  it('lists the changes over the last days, as far back as there are estimates', () => {
    open(fakeEstimates(Array(9).fill('CONFIDENT')));
    expect(texts('.detail-row')).toEqual(['Last 3 days +30 kcal', 'Last 7 days +70 kcal']);
  });

  it('gives the figures of a touched day, with its range and state', () => {
    open(fakeEstimates(STATES));
    const tooltip = config().options!.plugins!.tooltip!;
    const items = config().data.datasets.map((dataset) => ({ dataset, dataIndex: 1, parsed: { x: 0, y: 0 } }));
    const shown = items.filter((item) => (tooltip.filter as (item: unknown) => boolean)(item));
    expect(shown.length).toBe(1);
    expect((tooltip.callbacks!.label as (item: unknown) => unknown)(shown[0])).toEqual([
      '2,510 kcal',
      '2,210 – 2,810 kcal',
      'Updating',
    ]);
  });

  it('says in words what it shows', () => {
    open(fakeEstimates(STATES));
    expect(page.el('canvas')!.getAttribute('aria-label')).toBe(
      'Expenditure with its range, 25 Sep 2026 to 25 Dec 2026. From 2,500 to 2,520 kcal; now between 2,220 and 2,820 kcal, confident.',
    );
  });

  it('shows the new estimate after a weigh-in is saved, without opening the page again', () => {
    open(fakeEstimates(['ON_PAUSE']));
    const saved = weighIn(TODAY, 72);
    TestBed.inject(WeighInsService).save(saved).subscribe();
    http.expectOne({ method: 'PUT', url: `/api/weigh-ins/${TODAY}` }).flush(saved);
    answer(fakeEstimates(['ON_PAUSE', 'UPDATING']));
    expect(chart().estimate).toEqual([2500, 2510]);
    expect(page.text('.state .with-unit')).toBe('2,510 kcal now');
    expect(page.text('.state-name')).toBe('Updating');
  });

  for (const [missing, text] of [
    ['WEIGH_IN', 'The estimate starts with your first weigh-in.'],
    ['BODY_DATA', 'The estimate needs your body data. Enter it in More.'],
  ] as const) {
    it(`says what is missing, without a chart: ${missing}`, () => {
      enter();
      expectLoad(http).answer([]);
      expectEstimates(http).answer([], missing);
      fixture.detectChanges();
      expect(page.text('.empty-note')).toBe(text);
      expect(page.el('canvas')).toBeNull();
      expect(page.el('ion-segment')).toBeNull();
    });
  }

  it('shows that it is loading, and offers to try again when that failed', () => {
    enter();
    expect(page.el('ion-spinner')).toBeTruthy();
    expectLoad(http).answer([]);
    expectEstimates(http).req.flush({}, { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();
    expect(page.el('ion-spinner')).toBeNull();
    expect(page.text('.load-error p')).toBe(loadError({ status: 500 } as never));
    page.click('.load-error ion-button');
    answer(fakeEstimates(STATES));
    expect(page.el('.load-error')).toBeNull();
    expect(page.el('canvas')).toBeTruthy();
  });
});
