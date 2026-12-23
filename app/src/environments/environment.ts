// The same in every configuration: one service serves the app and the API from
// one address, the API under /api. For `ng serve`, proxy.conf.json sends /api
// to the local API.
export const environment = {
  apiUrl: '/api',
};
