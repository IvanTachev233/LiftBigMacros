// The web build: one service serves the app and the API from one address, the
// API under /api. For `ng serve`, proxy.conf.json sends /api to the local API.
// The native builds have files of their own.
export const environment = {
  apiUrl: '/api',
};
