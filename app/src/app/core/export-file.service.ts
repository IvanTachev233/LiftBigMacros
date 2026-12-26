import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Directory, Encoding } from '@capacitor/filesystem';
import { FILES, SHARE } from './native';

/** The app's cache, the one folder whose files Android's share sheet may read */
const FOLDER = { path: 'export', directory: Directory.Cache };

/** What the plugin says, on both phones, when the share sheet is closed without a choice */
const CANCELED = 'Share canceled';

/**
 * Gives the user a file: a download in a browser, and on the phone, where a web
 * view can't download, the system's share sheet (ADR 0007). The app that takes
 * the file reads it when the sheet has long closed, so the phone's copy stays
 * until the next one, or until the session ends.
 */
@Injectable({ providedIn: 'root' })
export class ExportFileService {
  private files = inject(FILES);
  private sharing = inject(SHARE);
  private document = inject(DOCUMENT);
  private lastChange: Promise<void> = Promise.resolve();

  /** Resolves when the user has the file or closed the share sheet; rejects when it couldn't be made */
  async give(name: string, json: string): Promise<void> {
    const { files, sharing } = this;
    if (!files || !sharing) return this.download(name, json);
    this.clear();
    await this.lastChange;
    const { uri } = await files.writeFile({
      ...FOLDER,
      path: `${FOLDER.path}/${name}`,
      data: json,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    try {
      await sharing.share({ title: name, files: [uri] });
    } catch (error) {
      if ((error as Error | null)?.message !== CANCELED) throw error;
    }
  }

  /** Removes the phone's copy */
  clear() {
    // It fails when there is none
    this.lastChange = this.lastChange
      .then(() => this.files?.rmdir({ ...FOLDER, recursive: true }))
      .catch(() => undefined);
  }

  private download(name: string, json: string) {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    // The browser has to have read it first
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
