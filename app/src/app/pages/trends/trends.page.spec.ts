import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { loadError } from '../../core/save-error';
import { WeighIn } from '../../core/weigh-ins.service';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { TODAY, expectLoad, trendsProviders, weighIn } from './trends.testing';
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

  it('has its title as a large title', () => {
    expect(page.text('app-tab-header ion-title')).toBe('Trends');
    expect(page.text('ion-content.screen-tab app-large-title ion-title')).toBe('Trends');
  });

  it('opens the weigh-in sheet on today', () => {
    const openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    page.click('app-large-title .add-weigh-in');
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
      fixture.detectChanges();
      expect(page.el('ion-spinner')).toBeNull();
      expect(page.text('.load-error p')).toBe(loadError({ status: 0 } as never));
      page.click('.load-error ion-button');
      expectLoad(http).answer([weighIn(TODAY, 73)]);
      fixture.detectChanges();
      expect(page.el('.load-error')).toBeNull();
      expect(page.el('.weight-card')).toBeTruthy();
    });
  });
});
