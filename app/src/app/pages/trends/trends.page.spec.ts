import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { EstimateState, ExpenditureDay } from '../../core/expenditure.service';
import { loadError } from '../../core/save-error';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { TODAY, expectEstimates, expectLoad, fakeEstimates, trendsProviders, weighIn } from './trends.testing';
import { TrendsPage } from './trends.page';
import { WeighInSheetComponent } from './weigh-in-sheet.component';

describe('TrendsPage', () => {
  let fixture: ComponentFixture<TrendsPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;

  const enter = () => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
  };
  const open = (...weighIns: WeighIn[]) => {
    enter();
    expectLoad(http).answer(weighIns);
    expectEstimates(http).answer([], 'WEIGH_IN');
    fixture.detectChanges();
  };
  /** Opens the page on these estimates */
  const openEstimates = (days: ExpenditureDay[]) => {
    enter();
    expectLoad(http).answer([weighIn(TODAY, 73)]);
    expectEstimates(http).answer(days);
    fixture.detectChanges();
  };
  /** The heights of the line's points in the card, 0 at the top */
  const line = () =>
    page
      .el('.weight-card polyline')!
      .getAttribute('points')!
      .split(' ')
      .map((point) => point.split(',').map(Number));

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TrendsPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('has its title in the header, and goes back to More', () => {
    expect(page.text('ion-header ion-title')).toBe('Trends');
    expect(page.el('ion-back-button')!.getAttribute('defaultHref')).toBe('/more');
  });

  it('opens the weigh-in sheet on today', () => {
    const openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    page.click('ion-header .add-weigh-in');
    expect(openSheet).toHaveBeenCalledOnceWith(WeighInSheetComponent, jasmine.objectContaining({ props: { date: TODAY } }));
  });

  describe('the weight card', () => {
    it('has the trend weight of the last seven days and now, and opens the chart', () => {
      open(weighIn('2026-12-01', 73));
      expect(page.text('.weight-card h2')).toBe('Weight trend');
      expect(page.text('.weight-card .card-period')).toBe('Last 7 days');
      expect(page.text('.weight-card .card-figure')).toBe('70.2 kg');
      expect(line().length).toBe(7);
      // Rising, from the left edge to the right one
      expect(line()[0][0]).toBeLessThan(line()[6][0]);
      expect(line()[0][1]).toBeGreaterThan(line()[6][1]);
      expect(page.el('.weight-card')!.getAttribute('href')).toBe('/trends/weight');
    });

    it('draws the first day as a dot', () => {
      open(weighIn(TODAY, 73));
      expect(line().length).toBe(2);
      expect(line()[0]).toEqual(line()[1]);
    });

    it('says that there is nothing yet', () => {
      open();
      expect(page.text('.weight-card')).toContain('No weigh-ins yet');
      expect(page.el('.weight-card polyline')).toBeNull();
    });

    it('shows that it is loading, and offers to try again when that failed', () => {
      enter();
      expect(page.el('ion-spinner')).toBeTruthy();
      expectLoad(http).series.error(new ProgressEvent('offline'));
      expectEstimates(http).answer([], 'WEIGH_IN');
      fixture.detectChanges();
      expect(page.el('ion-spinner')).toBeNull();
      expect(page.text('.load-error p')).toBe(loadError({ status: 0 } as never));
      page.click('.load-error ion-button');
      expectLoad(http).answer([weighIn(TODAY, 73)]);
      expectEstimates(http).answer([], 'WEIGH_IN');
      fixture.detectChanges();
      expect(page.el('.load-error')).toBeNull();
      expect(page.el('.weight-card')).toBeTruthy();
    });
  });

  describe('the expenditure card', () => {
    const states: [EstimateState, string, string][] = [
      ['ON_PAUSE', 'On pause', 'on-pause'],
      ['UPDATING', 'Updating', 'updating'],
      ['CONFIDENT', 'Confident', 'confident'],
    ];
    for (const [state, name, marker] of states) {
      it(`has the estimate now with its range and marker: ${name}`, () => {
        openEstimates(fakeEstimates(Array(10).fill(state)));
        expect(page.text('.expenditure-card h2')).toBe('Expenditure');
        expect(page.text('.expenditure-card .card-period')).toBe('Last 7 days');
        expect(page.text('.expenditure-card .card-figure')).toBe('2,590 kcal');
        expect(page.text('.expenditure-card .estimate-state')).toBe(`${name} 2,290 – 2,890 kcal`);
        expect(page.el(`.expenditure-card .marker.${marker}`)).toBeTruthy();
        expect(page.el('.expenditure-card')!.getAttribute('href')).toBe('/trends/expenditure');
      });
    }

    it('comes first, with the energy balance last', () => {
      openEstimates(fakeEstimates(['UPDATING']));
      const headings = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('h2'), (h) => h.textContent);
      expect(headings).toEqual(['Expenditure', 'Weight trend', 'Energy balance']);
    });

    for (const [missing, text] of [
      ['WEIGH_IN', 'Starts with your first weigh-in'],
      ['BODY_DATA', 'Needs your body data, in More'],
    ] as const) {
      it(`says what the estimate waits for: ${missing}`, () => {
        enter();
        expectLoad(http).answer([]);
        expectEstimates(http).answer([], missing);
        fixture.detectChanges();
        for (const card of ['.expenditure-card', '.energy-balance-card']) {
          expect(page.text(card)).toContain(text);
          expect(page.el(`${card} polyline`)).toBeNull();
        }
      });
    }
  });

  describe('the energy balance card', () => {
    const balances = (...kcal: (number | null)[]) =>
      fakeEstimates(kcal.map(() => 'CONFIDENT')).map((day, i) => ({ ...day, energyBalanceKcal: kcal[i] }));
    const figure = () => page.text('.energy-balance-card .card-figure');

    it('names a deficit, a surplus and neither', () => {
      openEstimates(balances(-200, -412.4));
      expect(page.text('.energy-balance-card h2')).toBe('Energy balance');
      expect(figure()).toBe('412 kcal deficit');
      enter();
      expectLoad(http).answer([weighIn(TODAY, 73)]);
      expectEstimates(http).answer(balances(366));
      fixture.detectChanges();
      expect(figure()).toBe('366 kcal surplus');
      enter();
      expectLoad(http).answer([weighIn(TODAY, 73)]);
      expectEstimates(http).answer(balances(-0.4));
      fixture.detectChanges();
      expect(figure()).toBe('0 kcal');
    });

    it('draws a deficit below the line of zero, and leaves out a day without one', () => {
      openEstimates(balances(-300, null, -500));
      const y = (selector: string) => Number(page.el(`.energy-balance-card ${selector}`)!.getAttribute('y1'));
      const points = page
        .el('.energy-balance-card polyline')!
        .getAttribute('points')!
        .split(' ')
        .map((point) => Number(point.split(',')[1]));
      expect(points.length).toBe(2);
      expect(points[0]).toBeGreaterThan(y('.zero'));
      expect(points[1]).toBeGreaterThan(points[0]);
    });

    it('says when no day of the last seven counts', () => {
      openEstimates(balances(-300, null));
      expect(page.text('.energy-balance-card')).toContain('No fully logged day in the last 7');
      expect(page.el('.energy-balance-card polyline')).toBeNull();
    });
  });

  it('shows the new estimate on the cards after a weigh-in is saved, without opening the page again', () => {
    openEstimates(fakeEstimates(Array(8).fill('ON_PAUSE')));
    expect(page.text('.expenditure-card .card-figure')).toBe('2,570 kcal');
    const saved = weighIn(TODAY, 72);
    TestBed.inject(WeighInsService).save(saved).subscribe();
    http.expectOne({ method: 'PUT', url: `/api/weigh-ins/${TODAY}` }).flush(saved);
    expectLoad(http).answer([saved]);
    // Until the new one is there, the one before stays
    fixture.detectChanges();
    expect(page.text('.expenditure-card .card-figure')).toBe('2,570 kcal');
    const [day] = fakeEstimates(['UPDATING']);
    expectEstimates(http).answer([{ ...day, estimateKcal: 2612, lowKcal: 2300, highKcal: 2924, energyBalanceKcal: 120 }]);
    fixture.detectChanges();
    expect(page.text('.expenditure-card .card-figure')).toBe('2,612 kcal');
    expect(page.text('.expenditure-card .estimate-state')).toBe('Updating 2,300 – 2,924 kcal');
    expect(page.text('.energy-balance-card .card-figure')).toBe('120 kcal surplus');
  });

  it('says when only the estimate could not be loaded, and still shows the weight', () => {
    enter();
    expectLoad(http).answer([weighIn(TODAY, 73)]);
    expectEstimates(http).req.flush({}, { status: 500, statusText: 'Internal Server Error' });
    fixture.detectChanges();
    expect(page.text('.load-error p')).toBe(loadError({ status: 500 } as never));
    expect(page.el('.weight-card')).toBeTruthy();
    expect(page.el('.expenditure-card')).toBeNull();
  });
});
