// Android builds against the API on this Mac: `npm run native:local`. The
// phone's localhost is itself until `adb reverse tcp:3100 tcp:3100`
export const environment = {
  apiUrl: 'http://localhost:3100/api',
};
