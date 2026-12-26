import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { loadError } from './save-error';
import { UserResource, userResource } from './user-resource';

describe('userResource', () => {
  let requests: Subject<string>[];
  let resource: UserResource<string>;
  const signIn = (id: string) => TestBed.inject(AuthService).setSession(fakeToken({ id }), 'r1');
  const answer = (request: Subject<string>, value: string) => {
    request.next(value);
    request.complete();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    signIn('u1');
    requests = [];
    resource = TestBed.runInInjectionContext(() =>
      userResource(() => {
        requests.push(new Subject<string>());
        return requests[requests.length - 1];
      }),
    );
  });

  afterEach(clearStoredSession);

  it('asks for nothing by itself, and has the answer to a refresh', () => {
    expect(requests.length).toBe(0);
    resource.refresh();
    expect(resource.value()).toBeNull();
    answer(requests[0], 'one');
    expect(resource.value()).toBe('one');
  });

  it('takes only the latest answer, and keeps what is there until then', () => {
    resource.refresh();
    answer(requests[0], 'one');
    resource.refresh();
    resource.refresh();
    answer(requests[1], 'late');
    expect(resource.value()).toBe('one');
    answer(requests[2], 'two');
    expect(resource.value()).toBe('two');
  });

  it('says why it failed until the next refresh, which can work', () => {
    resource.refresh();
    requests[0].error({ status: 500 });
    expect(resource.error()).toBe(loadError({ status: 500 } as never));
    resource.refresh();
    expect(resource.error()).toBe('');
    answer(requests[1], 'one');
    expect(resource.value()).toBe('one');
  });

  it('is empty for someone else, who never gets an answer that was still to come', () => {
    resource.refresh();
    answer(requests[0], 'one');
    resource.refresh();
    signIn('u2');
    expect(resource.value()).toBeNull();
    answer(requests[1], 'of u1');
    expect(resource.value()).toBeNull();
    const ended = jasmine.createSpy('ended');
    const save = new Subject<string>();
    resource.forUser(save).subscribe({ next: ended, error: ended });
    signIn('u3');
    save.error({ status: 401 });
    expect(ended).not.toHaveBeenCalled();
  });

  it('takes over a change only once there is something to change', () => {
    resource.update((value) => `${value}!`);
    expect(resource.value()).toBeNull();
    resource.refresh();
    answer(requests[0], 'one');
    resource.update((value) => `${value}!`);
    expect(resource.value()).toBe('one!');
  });
});
