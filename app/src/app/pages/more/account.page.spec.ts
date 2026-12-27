import { TestBed } from '@angular/core/testing';
import { ToastController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { AccountPage } from './account.page';
import { ChangePasswordSheetComponent } from './change-password-sheet.component';
import { moreProviders } from './more.testing';

describe('AccountPage', () => {
  function create() {
    TestBed.configureTestingModule({ providers: moreProviders });
    TestBed.inject(AuthService).setSession(fakeToken({ email: 'jane@example.com' }), 'r1');
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    return pageDriver(fixture);
  }

  afterEach(clearStoredSession);

  it('has the address of the signed-in user', () => {
    expect(create().text('.email')).toBe('jane@example.com');
  });

  it('signs out', () => {
    const page = create();
    const logout = spyOn(TestBed.inject(AuthService), 'logout');
    expect(page.text('button.sign-out')).toBe('Sign out');
    page.click('button.sign-out');
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('opens a page of its own to delete the account', () => {
    const page = create();
    expect(page.text('a.danger')).toBe('Delete account');
    expect(page.el('a.danger')!.getAttribute('href')).toBe('/more/delete-account');
  });

  describe('changing the password', () => {
    // Opens the sheet from its row; it closes with this role
    async function changePassword(role: string) {
      const page = create();
      const open = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role });
      const present = jasmine.createSpy('present').and.resolveTo();
      const toast = spyOn(TestBed.inject(ToastController), 'create').and.resolveTo({
        present,
      } as unknown as HTMLIonToastElement);
      expect(page.text('button.change-password')).toBe('Change password');
      page.click('button.change-password');
      await new Promise((resolve) => setTimeout(resolve));
      expect(open).toHaveBeenCalledOnceWith(ChangePasswordSheetComponent, { label: 'Change password' });
      return { toast, present };
    }

    it('opens the sheet and says when the password is changed', async () => {
      const { toast, present } = await changePassword('confirm');
      expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({ message: 'Password changed' }));
      expect(present).toHaveBeenCalledTimes(1);
    });

    it('says nothing when the sheet is closed without a change', async () => {
      const { toast } = await changePassword('cancel');
      expect(toast).not.toHaveBeenCalled();
    });
  });
});
