import { InjectionToken } from '@angular/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { App, AppPlugin } from '@capacitor/app';
import { Capacitor, SystemBars } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';

// What only the installed app has; null in a browser. Behind tokens, because
// Capacitor's plugins are proxies that a spec can't spy on.

/** The phone's status bar and navigation bar */
export const SYSTEM_BARS = new InjectionToken<Pick<typeof SystemBars, 'setStyle'> | null>('SystemBars', {
  factory: () => (Capacitor.isNativePlatform() ? SystemBars : null),
});

/**
 * Whether the page is drawn under the bars. Before version 140 of Android's web
 * view Capacitor keeps the page between them, and they show the window's
 * graphite in both themes (SystemBars, `insetsHandling`).
 */
export function pageReachesUnderBars(userAgent: string): boolean {
  const chrome = /Chrome\/(\d+)/.exec(userAgent);
  return !chrome || Number(chrome[1]) >= 140;
}

export type SecureStorageLike = Pick<typeof SecureStorage, 'getItem' | 'setItem' | 'removeItem'>;

/** Android's Keystore or the iOS Keychain, through LiftBig's plugin */
export const SECURE_STORAGE = new InjectionToken<SecureStorageLike | null>('SecureStorage', {
  factory: () => (Capacitor.isNativePlatform() ? SecureStorage : null),
});

export type PreferencesLike = Pick<typeof Preferences, 'get' | 'set' | 'remove'>;

/** Plain storage that the phone, unlike `localStorage`, doesn't clear by itself */
export const PREFERENCES = new InjectionToken<PreferencesLike | null>('Preferences', {
  factory: () => (Capacitor.isNativePlatform() ? Preferences : null),
});

/** Files of the app's own on the phone */
export const FILES = new InjectionToken<Pick<typeof Filesystem, 'writeFile' | 'rmdir'> | null>('Files', {
  factory: () => (Capacitor.isNativePlatform() ? Filesystem : null),
});

/** The phone's share sheet */
export const SHARE = new InjectionToken<Pick<typeof Share, 'share'> | null>('Share', {
  factory: () => (Capacitor.isNativePlatform() ? Share : null),
});

/** The app as the phone sees it */
export const NATIVE_APP = new InjectionToken<Pick<AppPlugin, 'minimizeApp' | 'getInfo'> | null>('NativeApp', {
  factory: () => (Capacitor.isNativePlatform() ? App : null),
});
