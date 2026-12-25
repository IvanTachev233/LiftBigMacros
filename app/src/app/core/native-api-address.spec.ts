import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../environments/environment';
import { environment as local } from '../../environments/environment.native-local';
import { environment as staging } from '../../environments/environment.native-staging';
import { environment as production } from '../../environments/environment.native';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';

const builds = { production, staging, local };
const web = environment.apiUrl;

describe('The API address of each build', () => {
  it('the web build calls the address it is served from', () => {
    expect(web).toBe('/api');
  });

  it('a native build has no such address, so it names the API’s own', () => {
    expect(production.apiUrl).toBe('https://macros.liftbig.co/api');
    expect(staging.apiUrl).toBe('https://staging-macros.liftbig.co/api');
    expect(local.apiUrl).toBe('http://localhost:3100/api');
  });

  for (const [name, { apiUrl }] of Object.entries(builds)) {
    describe(`in the ${name} build`, () => {
      let http: HttpClient;
      let httpMock: HttpTestingController;

      beforeEach(() => {
        environment.apiUrl = apiUrl;
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(withInterceptors([authInterceptor])),
            provideHttpClientTesting(),
            provideRouter([]),
          ],
        });
        http = TestBed.inject(HttpClient);
        httpMock = TestBed.inject(HttpTestingController);
      });

      afterEach(() => {
        environment.apiUrl = web;
        httpMock.verify();
        clearStoredSession();
      });

      const tokenSentTo = (url: string) => {
        http.get(url).subscribe();
        const { request } = httpMock.expectOne(url);
        return request.headers.has('Authorization');
      };

      it('the token goes to that address and to no other', () => {
        TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
        expect(tokenSentTo(`${apiUrl}/foods`)).toBeTrue();

        const others = Object.values(builds).filter((build) => build.apiUrl !== apiUrl);
        for (const url of [
          ...others.map((build) => `${build.apiUrl}/foods`),
          '/api/foods',
          apiUrl.replace('/api', '.example.com/api/foods'),
          `${apiUrl}ary/foods`,
          'https://example.com/foods',
        ]) {
          expect(tokenSentTo(url)).withContext(url).toBeFalse();
        }
      });

      it('logging in sends no token, and an old one is renewed at that address', () => {
        const past = Math.floor(Date.now() / 1000) - 60;
        TestBed.inject(AuthService).setSession(fakeToken({ exp: past }), 'r1');
        expect(tokenSentTo(`${apiUrl}/auth/login`)).toBeFalse();

        http.get(`${apiUrl}/foods`).subscribe();
        httpMock
          .expectOne(`${apiUrl}/auth/refresh`)
          .flush({ access_token: fakeToken({ jti: 'fresh' }), refresh_token: 'r2' });
        httpMock.expectOne(`${apiUrl}/foods`).flush([]);
      });
    });
  }
});
