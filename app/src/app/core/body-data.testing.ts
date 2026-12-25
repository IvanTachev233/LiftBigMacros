import { HttpTestingController } from '@angular/common/http/testing';
import { BodyData } from './body-data.service';

export const BODY_DATA_URL = '/api/users/me/body-data';

/** Made up */
export const BODY_DATA: BodyData = {
  sex: 'FEMALE',
  yearOfBirth: 1986,
  heightCm: 165.5,
  activityLevel: 'LIGHTLY_ACTIVE',
};

export const NO_BODY_DATA = { status: 404, statusText: 'Not Found' };

export const expectBodyData = (http: HttpTestingController, method: 'GET' | 'PUT' = 'GET') =>
  http.expectOne({ method, url: BODY_DATA_URL });

/** Answers the guard's request where a spec is about something else */
export const answerBodyData = (http: HttpTestingController) =>
  http.match({ method: 'GET', url: BODY_DATA_URL }).forEach((req) => req.flush(BODY_DATA));
