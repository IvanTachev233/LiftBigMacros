import {
  strFromU8,
  strToU8,
  unzipSync,
  Zip,
  ZipDeflate,
  zipSync,
} from 'fflate';

/** The unpacked parts of a workbook, by path. */
type Parts = Record<string, Uint8Array>;

/** The workbook with some of its parts changed or added. */
export function withParts(file: Buffer, changed: Parts): Buffer {
  return Buffer.from(zipSync({ ...unzipSync(file), ...changed }));
}

/** The workbook with the XML of one part changed. */
export function withXml(
  file: Buffer,
  part: string,
  change: (xml: string) => string,
): Buffer {
  const xml = change(strFromU8(unzipSync(file)[part]));
  return withParts(file, { [part]: strToU8(xml) });
}

/** The workbook with other content between the `sheetData` tags of a sheet. */
export function withRows(file: Buffer, sheet: number, rows: string): Buffer {
  return withXml(file, `xl/worksheets/sheet${sheet}.xml`, (xml) =>
    xml.replace(
      /<sheetData>[\s\S]*<\/sheetData>/,
      () => `<sheetData>${rows}</sheetData>`,
    ),
  );
}

/** The workbook with a false unpacked size written in front of one part. */
export function withDeclaredSize(
  file: Buffer,
  part: string,
  bytes: number,
): Buffer {
  const changed = Buffer.from(file);
  // A part's own header is 30 bytes, then its name. The size is at byte 22.
  changed.writeUInt32LE(bytes, changed.indexOf(part) - 30 + 22);
  return changed;
}

/** The workbook as a program writes it that learns the sizes only afterwards. */
export function asStream(file: Buffer): Buffer {
  const chunks: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) {
      throw error;
    }
    chunks.push(chunk);
  });
  for (const [path, data] of Object.entries(unzipSync(file))) {
    const part = new ZipDeflate(path);
    zip.add(part);
    part.push(data, true);
  }
  zip.end();
  return Buffer.concat(chunks);
}
