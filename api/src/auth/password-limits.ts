// Wrong passwords in a row before login locks (confirmed by Ivan, 2026-12-24).
// Those when changing the password count too, and the lock holds for both
// (confirmed by Ivan, 2026-12-24)
export const MAX_LOGIN_ATTEMPTS = 5;
// How long it stays locked (confirmed by Ivan, 2026-12-24)
export const LOGIN_LOCK_MINUTES = 15;
