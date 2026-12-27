import { TestBed } from '@angular/core/testing';
import { Directory, Encoding } from '@capacitor/filesystem';
import { ExportFileService } from './export-file.service';
import { FILES, SHARE } from './native';

const NAME = 'liftbig-macros-2026-12-26.json';

describe('ExportFileService', () => {
  describe('in a browser', () => {
    it('downloads the file under its name', async () => {
      TestBed.configureTestingModule({});
      let blob: Blob | undefined;
      spyOn(URL, 'createObjectURL').and.callFake((made) => {
        blob = made as Blob;
        return 'blob:made-up';
      });
      const clicked: [string, string][] = [];
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        clicked.push([this.href, this.download]);
      });
      await TestBed.inject(ExportFileService).give(NAME, '{"name":"Skyr – 0 %"}');
      expect(clicked).toEqual([['blob:made-up', NAME]]);
      expect(blob!.type).toBe('application/json');
      expect(await blob!.text()).toBe('{"name":"Skyr – 0 %"}');
    });
  });

  describe('on the phone', () => {
    let calls: string[];
    let writeFile: jasmine.Spy;
    let rmdir: jasmine.Spy;
    let share: jasmine.Spy;
    let service: ExportFileService;

    beforeEach(() => {
      calls = [];
      const spy = (name: string, answer?: unknown) =>
        jasmine.createSpy(name).and.callFake(async () => {
          calls.push(name);
          return answer;
        });
      writeFile = spy('writeFile', { uri: `file:///cache/export/${NAME}` });
      rmdir = spy('rmdir');
      share = spy('share', { activityType: '' });
      TestBed.configureTestingModule({
        providers: [
          { provide: FILES, useValue: { writeFile, rmdir } },
          { provide: SHARE, useValue: { share } },
        ],
      });
      service = TestBed.inject(ExportFileService);
    });

    it('writes the file to the cache in place of the last one, and shares it', async () => {
      await service.give(NAME, '{}');
      expect(calls).toEqual(['rmdir', 'writeFile', 'share']);
      expect(rmdir).toHaveBeenCalledOnceWith({ path: 'export', directory: Directory.Cache, recursive: true });
      expect(writeFile).toHaveBeenCalledOnceWith({
        path: `export/${NAME}`,
        directory: Directory.Cache,
        data: '{}',
        encoding: Encoding.UTF8,
        recursive: true,
      });
      expect(share).toHaveBeenCalledOnceWith({ title: NAME, files: [`file:///cache/export/${NAME}`] });
    });

    it('goes on when there is no last one to remove', async () => {
      rmdir.and.rejectWith(new Error('Directory does not exist'));
      await service.give(NAME, '{}');
      expect(share).toHaveBeenCalledTimes(1);
    });

    it('is done when the share sheet is closed without a choice', async () => {
      share.and.rejectWith(new Error('Share canceled'));
      await expectAsync(service.give(NAME, '{}')).toBeResolved();
    });

    it('fails when the file could not be written or shared', async () => {
      share.and.rejectWith(new Error('only file urls are supported'));
      await expectAsync(service.give(NAME, '{}')).toBeRejected();
      writeFile.and.rejectWith(new Error('No space left'));
      await expectAsync(service.give(NAME, '{}')).toBeRejected();
    });

    it('removes the copy when asked to', async () => {
      service.clear();
      await new Promise((resolve) => setTimeout(resolve));
      expect(calls).toEqual(['rmdir']);
    });
  });
});
