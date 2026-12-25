import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { saveError } from '../../core/save-error';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { BottomSheetResult, BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { SoftDelete, UndoToastService } from '../../shared/ui/undo-toast.service';
import { TODAY, expectLoad, trendsProviders, weighIn } from './trends.testing';
import { WeighInActionsService } from './weigh-in-actions.service';
import { WeighInSheetComponent } from './weigh-in-sheet.component';

describe('WeighInActionsService', () => {
  let actions: WeighInActionsService;
  let weighIns: WeighInsService;
  let http: HttpTestingController;
  let openSheet: jasmine.Spy;
  let added: jasmine.Spy;
  let error: jasmine.Spy;
  let softDelete: jasmine.Spy;
  const old = weighIn('2026-12-24', 73);
  const today = weighIn(TODAY, 72.8);
  const noContent = { status: 204, statusText: 'No Content' };
  const at = (date: string) => `/api/weigh-ins/${date}`;

  const load = (...list: WeighIn[]) => {
    weighIns.refresh();
    expectLoad(http).answer(list);
  };
  const saved = (result: { saved: WeighIn; replaced?: WeighIn | null }) =>
    openSheet.and.resolveTo({ role: 'confirm', data: result });
  const undo = () => (added.calls.mostRecent().args[1] as () => void)();
  const job = () => softDelete.calls.mostRecent().args[0] as SoftDelete;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    added = spyOn(TestBed.inject(NoticeService), 'added').and.resolveTo();
    error = spyOn(TestBed.inject(NoticeService), 'error').and.resolveTo();
    softDelete = spyOn(TestBed.inject(UndoToastService), 'softDelete').and.resolveTo('deleted');
    weighIns = TestBed.inject(WeighInsService);
    actions = TestBed.inject(WeighInActionsService);
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  describe('adding', () => {
    const openedOn = () => openSheet.calls.mostRecent().args[1].props;

    it('opens the sheet on today, or on the day it is given', async () => {
      await actions.add();
      expect(openSheet).toHaveBeenCalledOnceWith(WeighInSheetComponent, {
        label: 'Add weigh-in',
        props: { date: TODAY },
      });
      await actions.add('2026-12-20');
      expect(openedOn()).toEqual({ date: '2026-12-20' });
    });

    it('opens it on today for a day still to come', async () => {
      await actions.add('2026-12-26');
      expect(openedOn()).toEqual({ date: TODAY });
    });

    it('opens one sheet however often it is tapped, and another once it is closed', async () => {
      let close!: (result: BottomSheetResult<unknown>) => void;
      openSheet.and.returnValue(new Promise((resolve) => (close = resolve)));
      const first = actions.add();
      await actions.add();
      expect(openSheet).toHaveBeenCalledTimes(1);
      close({ role: 'cancel' });
      await first;
      openSheet.and.resolveTo({ role: 'cancel' });
      await actions.add();
      expect(openSheet).toHaveBeenCalledTimes(2);
      expect(added).not.toHaveBeenCalled();
    });

    it('says what was added, and Undo takes it away again', async () => {
      load(old, today);
      saved({ saved: today, replaced: null });
      await actions.add();
      expect(added.calls.mostRecent().args[0]).toBe('72.8 kg');
      undo();
      expect(weighIns.weighIns()).toEqual([old]);
      http.expectOne({ method: 'DELETE', url: at(TODAY) }).flush(null, noContent);
      expectLoad(http).answer([old]);
    });

    it('Undo puts back the weigh-in that was replaced', async () => {
      const heavier = weighIn(TODAY, 74);
      load(today);
      saved({ saved: today, replaced: heavier });
      await actions.add();
      undo();
      const req = http.expectOne({ method: 'PUT', url: at(TODAY) });
      expect(req.request.body).toEqual({ weightKg: 74 });
      req.flush(heavier);
      expect(weighIns.weighIns()).toEqual([heavier]);
      expectLoad(http).answer([heavier]);
    });

    it('says so when it could not be undone, and keeps the weigh-in', async () => {
      load(today);
      saved({ saved: today, replaced: null });
      await actions.add();
      undo();
      http.expectOne(at(TODAY)).error(new ProgressEvent('offline'));
      expect(weighIns.weighIns()).toEqual([today]);
      expect(error).toHaveBeenCalledOnceWith(saveError({ status: 0 } as never));
    });

    it('says what was added without an Undo when it is not known what was replaced', async () => {
      saved({ saved: today, replaced: undefined });
      await actions.add();
      expect(added.calls.mostRecent().args.slice(0, 2)).toEqual(['72.8 kg', null]);
    });
  });

  describe('editing', () => {
    it('opens the sheet for that weigh-in', async () => {
      saved({ saved: old, replaced: old });
      await actions.edit(old);
      expect(openSheet).toHaveBeenCalledOnceWith(WeighInSheetComponent, {
        label: 'Edit weigh-in',
        props: { date: old.date, weighIn: old },
      });
      // The list shows the change
      expect(added).not.toHaveBeenCalled();
      expect(softDelete).not.toHaveBeenCalled();
    });

    it('deletes it when the sheet is closed with Delete', async () => {
      openSheet.and.resolveTo({ role: 'delete' });
      await actions.edit(old);
      expect(job().sub).toBe('73.0 kg, Thursday, 24 December 2026');
    });
  });

  describe('deleting', () => {
    it('takes it off the list at once, and Undo puts it back', () => {
      load(old, today);
      actions.delete(old);
      expect(job().title).toBe('Weigh-in deleted');
      job().hide();
      expect(weighIns.weighIns()).toEqual([today]);
      job().restore();
      expect(weighIns.weighIns()).toEqual([old, today]);
    });

    it('is sent when the notice ends', () => {
      load(old, today);
      actions.delete(old);
      job().hide();
      job().commit().subscribe();
      http.expectOne({ method: 'DELETE', url: at(old.date) }).flush(null, noContent);
      expectLoad(http).answer([today]);
      expect(weighIns.weighIns()).toEqual([today]);
    });
  });
});
