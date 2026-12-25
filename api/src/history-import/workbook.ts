import { strToU8, Unzip, UnzipInflate, zipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { ExportLayoutError, NOT_A_WORKBOOK } from './export-sheet';

// The library that reads the sheets has no limits of its own. A crafted file of
// one kilobyte can make it use up all memory, or never finish. So a file is
// unpacked and checked here first, and the library only gets what was checked.

/**
 * The most that a file's parts unpack to together. The library reads them on the
 * thread that answers requests, so this also limits how long the others wait.
 * (draft — Ivan to confirm)
 */
const MAX_UNPACKED_MB = 10;

/** (draft — Ivan to confirm) */
const MAX_PARTS = 1_000;

/** (draft — Ivan to confirm) */
const MAX_ROWS = 100_000;

/**
 * The most cells of a sheet, its last row times its last column, as the library
 * fills up every row to the last column. (draft — Ivan to confirm)
 */
const MAX_CELLS = 1_000_000;

/** So little at a time that what it unpacks to, at most 1,000 times as much, is small. */
const CHUNK_BYTES = 4 * 1024;

declare const checked: unique symbol;

/** The bytes of a workbook that is safe to hand to the library. */
export type Workbook = Buffer & { readonly [checked]: true };

/**
 * @param input the path of the `.xlsx` file, or its bytes
 * @throws {ExportLayoutError} when the file is broken, or too big once unpacked
 */
export async function openWorkbook(input: string | Buffer): Promise<Workbook> {
  const file = typeof input === 'string' ? await readFile(input) : input;
  const parts: Record<string, Uint8Array> = {};
  for (const [path, data] of unpack(file)) {
    parts[path] = checkedPart(data);
  }
  // Packed again, so that the library can't find anything in the file that the
  // check did not see. Level 0 stores the parts as they are.
  return Buffer.from(zipSync(parts, { level: 0 })) as Workbook;
}

/** The file's XML parts, by path. The library reads no others. */
function unpack(file: Buffer): Map<string, Buffer> {
  const parts = new Map<string, Buffer>();
  let count = 0;
  let unpackedBytes = 0;

  const unzip = new Unzip((part) => {
    count++;
    if (count > MAX_PARTS) {
      throw new ExportLayoutError(
        `The file has too many parts: the most is ${shown(MAX_PARTS)}.`,
      );
    }
    if (!/\.xml(\.rels)?$/.test(part.name)) {
      return;
    }
    const chunks: Uint8Array[] = [];
    // The size that the file gives for a part can be false, so what comes out is
    // counted.
    part.ondata = (error, chunk, final) => {
      if (error) {
        throw error;
      }
      unpackedBytes += chunk.length;
      if (unpackedBytes > MAX_UNPACKED_MB * 1024 * 1024) {
        throw new ExportLayoutError(
          `The file is too big once unpacked: the most is ${MAX_UNPACKED_MB} MB.`,
        );
      }
      chunks.push(chunk);
      if (final) {
        parts.set(part.name, Buffer.concat(chunks));
      }
    };
    part.start();
  });
  unzip.register(UnzipInflate);

  try {
    for (let start = 0; start < file.length; start += CHUNK_BYTES) {
      const end = start + CHUNK_BYTES;
      unzip.push(file.subarray(start, end), end >= file.length);
    }
  } catch (error) {
    throw error instanceof ExportLayoutError
      ? error
      : new ExportLayoutError(NOT_A_WORKBOOK, { cause: error });
  }
  return parts;
}

/**
 * The next piece of a sheet's XML: text, the end of an element, its start, a
 * declaration or a comment. Narrower than XML, and than the library, so that both
 * can only see the same elements in what it matches. Without the limit on
 * attributes, a tag with millions of them overflows the stack.
 */
const XML_PIECE =
  /[^<]+|<\/([\w:.-]+)[ \t\r\n]*>|<([\w:.-]+)((?:[ \t\r\n]+[\w:.-]+=(?:"[^"<]*"|'[^'<]*')){0,100})[ \t\r\n]*(\/?)>|<\?[^<>]*\?>|<!--[^<>]*-->/y;

/** The `r` of a row or cell, also with a prefix, as the library drops those. */
const ADDRESS = /[\s:]r=(?:"([^"]*)"|'([^']*)')/g;

/**
 * The part as it is, or up to where a sheet's XML can't be followed. The library
 * then finds the sheet cut off, which does no harm when it isn't one that is read.
 */
function checkedPart(data: Buffer): Uint8Array {
  if (!data.includes('sheetData')) {
    return data;
  }
  const xml = new TextDecoder().decode(data);
  const size = new SheetSize();
  let hasRows = false;

  XML_PIECE.lastIndex = 0;
  let end = 0;
  while (end < xml.length) {
    const piece = XML_PIECE.exec(xml);
    if (!piece) {
      break;
    }
    const [, closed, opened, attributes, closedAtOnce] = piece;
    const name = withoutPrefix(opened ?? closed ?? '');
    if (opened && name === 'sheetData') {
      // The library starts counting rows again at a second one.
      if (hasRows) {
        break;
      }
      hasRows = true;
    }
    if (opened && (name === 'row' || name === 'c')) {
      const addresses = [...attributes.matchAll(ADDRESS)].map(
        ([, double, single]) => double ?? single,
      );
      if (name === 'row') {
        size.openRow(addresses);
      } else {
        size.addCell(addresses);
      }
    }
    if (name === 'row' && (closed || closedAtOnce)) {
      size.closeRow();
    }
    end = XML_PIECE.lastIndex;
  }
  return end < xml.length ? strToU8(xml.slice(0, end)) : data;
}

function withoutPrefix(name: string): string {
  return name.slice(name.indexOf(':') + 1);
}

/**
 * How far a sheet reaches, counted as the library places its rows and cells. One
 * without an address comes after the one before it.
 */
class SheetSize {
  private rows = 0;
  private columns = 0;
  /** The last row that the open row or its cells name. */
  private namedRow = 0;
  private column = 0;

  openRow(addresses: readonly string[]): void {
    for (const address of addresses) {
      this.nameRow(/^\d{1,9}$/.exec(address)?.[0]);
    }
    this.check();
  }

  addCell(addresses: readonly string[]): void {
    if (addresses.length === 0) {
      this.column++;
    }
    for (const address of addresses) {
      const [, letters = '', row] =
        /^([A-Z]{1,3})(\d{1,9})$/.exec(address) ?? [];
      this.nameRow(row);
      this.column = columnNumber(letters);
    }
    this.columns = Math.max(this.columns, this.column);
    this.check();
  }

  closeRow(): void {
    this.rows = Math.max(this.rows + 1, this.namedRow);
    this.namedRow = 0;
    this.column = 0;
    this.check();
  }

  /** @param row `undefined` when the address is none that a sheet can have */
  private nameRow(row: string | undefined): void {
    this.namedRow = Math.max(this.namedRow, Number(row ?? Infinity));
  }

  private check(): void {
    const rows = Math.max(this.rows, this.namedRow);
    if (rows > MAX_ROWS || rows * this.columns > MAX_CELLS) {
      throw new ExportLayoutError(
        `A sheet in the file is too big: the most is ${shown(MAX_ROWS)} rows and ${shown(MAX_CELLS)} cells, with the empty ones between them.`,
      );
    }
  }
}

/** 1 for `A`, 27 for `AA`. */
function columnNumber(letters: string): number {
  return [...letters].reduce(
    (number, letter) => number * 26 + letter.charCodeAt(0) - 64,
    0,
  );
}

function shown(count: number): string {
  return count.toLocaleString('en-GB');
}
