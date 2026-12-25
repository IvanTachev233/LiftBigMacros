// The e2e tests' own settings, set before database.config.ts fills in the rest
// from .env: nothing from a developer's file (a mail key, other lifetimes)
// reaches them. Empty means unset.
process.env.JWT_SECRET = 'e2e-only-secret';
process.env.MAIL_PROVIDER_KEY = '';
process.env.MAIL_FROM = '';
process.env.JWT_ACCESS_TTL = '';
process.env.REFRESH_IDLE_DAYS = '';
process.env.REFRESH_ABSOLUTE_DAYS = '';
process.env.REGISTRATION_OPEN = '';
// No built app, so that a path outside /api is a 404; client.e2e-spec.ts sets
// its own folder. Empty would mean the default, api/client, which can hold one;
// nothing can be inside this file.
process.env.CLIENT_DIR = `${__filename}/no-app`;
