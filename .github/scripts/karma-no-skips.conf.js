// The app's own Karma settings, and a run fails when a spec is skipped (xit,
// pending) or left out by another one's fit or fdescribe. Karma would pass it.
const { join } = require('node:path');

const app = join(__dirname, '../../app');

module.exports = function (config) {
  require(join(app, 'karma.conf.js'))(config);
  // Karma takes an empty basePath to be the folder of this file
  config.set({ basePath: app, failOnSkippedTests: true });
};
