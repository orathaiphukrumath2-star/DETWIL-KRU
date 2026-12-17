// A small reader and writer for .xlsx files: text cells, column widths and drop-down lists.
// An .xlsx file is a ZIP archive of XML parts. Nothing here needs a library or a server.

const maxPartBytes = 40 * 1024 * 1024;
export class SpreadsheetError extends Error {}
const unreadable = () =>
  new SpreadsheetError("อ่านไฟล์นี้ไม่ได้ กรุณาบันทึกจาก Excel เป็นชนิด .xlsx แล้วลองใหม่");

async function inflate(data: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxPartBytes) {
      await reader.cancel();
      throw new SpreadsheetError("ไฟล์นี้มีข้อมูลมากเกินไป กรุณาแบ่งเป็นหลายไฟล์");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    result.set(chunk, at);
    at += chunk.length;
  }
  return result;
}

/** Opens the archive and returns a function that reads one part as text, or "" when it is missing. */
function openZip(bytes: Uint8Array<ArrayBuffer>) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The directory of the archive is at the end, after an optional comment.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw unreadable();
  const entries = new Map<
    string,
    { method: number; size: number; at: number }
  >();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw unreadable();
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(
      bytes.subarray(at + 46, at + 46 + nameLength),
    );
    entries.set(name, {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    });
    at +=
      46 +
      nameLength +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
  return async (name: string) => {
    const entry = entries.get(name);
    if (!entry) return "";
    const start =
      entry.at +
      30 +
      view.getUint16(entry.at + 26, true) +
      view.getUint16(entry.at + 28, true);
    const data = bytes.slice(start, start + entry.size);
    if (entry.method !== 0 && entry.method !== 8) throw unreadable();
    return new TextDecoder().decode(
      entry.method === 0 ? data : await inflate(data),
    );
  };
}

const named: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
function unescapeXml(text: string) {
  return text
    .replace(
      /&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi,
      (whole, code: string) => {
        if (code[0] !== "#") return named[code.toLowerCase()] ?? whole;
        const point =
          code[1].toLowerCase() === "x"
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return point > 0 && point <= 0x10ffff
          ? String.fromCodePoint(point)
          : "";
      },
    )
    .replace(/_x000D_/g, "");
}
function attribute(tag: string, name: string) {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return match ? unescapeXml(match[1]) : "";
}
// Text runs of one string; phonetic guides (rPh) are not part of the text.
function plainText(xml: string) {
  return [
    ...xml
      .replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "")
      .matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g),
  ]
    .map((match) => unescapeXml(match[1]))
    .join("");
}
function columnIndex(reference: string) {
  let index = 0;
  for (const letter of reference.replace(/[^A-Z]/g, ""))
    index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

/**
 * The cells of one worksheet as text. Row and column positions match the spreadsheet,
 * so the first inner list is row 1. The sheet called sheetName is used, or else the first one.
 */
export async function readXlsx(
  bytes: Uint8Array<ArrayBuffer>,
  sheetName = "",
): Promise<string[][]> {
  let read: (name: string) => Promise<string>;
  try {
    read = openZip(bytes);
  } catch {
    throw unreadable();
  }
  const workbook = await read("xl/workbook.xml");
  const sheets = [...workbook.matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map(
    (match) => ({
      name: attribute(match[0], "name"),
      id: attribute(match[0], "r:id"),
    }),
  );
  const sheet = sheets.find((item) => item.name === sheetName) || sheets[0];
  if (!sheet) throw unreadable();
  const relation = [
    ...(await read("xl/_rels/workbook.xml.rels")).matchAll(
      /<(?:\w+:)?Relationship\s[^>]*>/g,
    ),
  ].find((match) => attribute(match[0], "Id") === sheet.id);
  const target = relation ? attribute(relation[0], "Target") : "";
  const xml = await read(
    target.startsWith("/") ? target.slice(1) : `xl/${target}`,
  );
  if (!xml) throw unreadable();
  const shared = [
    ...(await read("xl/sharedStrings.xml")).matchAll(
      /<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g,
    ),
  ].map((match) => plainText(match[1]));

  const table: string[][] = [];
  const rows = xml.matchAll(
    /<(?:\w+:)?row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g,
  );
  for (const row of rows) {
    const number = Number(attribute(row[1] || "", "r")) || table.length + 1;
    if (number > 100000) break;
    const cells: string[] = [];
    const found = (row[2] || "").matchAll(
      /<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g,
    );
    for (const cell of found) {
      const reference = attribute(cell[1] || "", "r");
      const column = reference ? columnIndex(reference) : cells.length;
      if (column > 200) continue;
      const type = attribute(cell[1] || "", "t");
      const body = cell[2] || "";
      const value = unescapeXml(
        body.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] ||
          "",
      );
      while (cells.length < column) cells.push("");
      cells[column] = (
        type === "s"
          ? (shared[Number(value)] ?? "")
          : type === "inlineStr"
            ? plainText(body)
            : type === "e"
              ? ""
              : value
      ).trim();
    }
    while (table.length < number - 1) table.push([]);
    table[number - 1] = cells;
  }
  return table;
}

/** CSV as Excel writes it. Thai Excel may still save it in the old Windows Thai encoding. */
export function readCsv(bytes: Uint8Array): string[][] {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-874").decode(bytes);
  }
  text = text.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0];
  const separator = firstLine.includes("\t")
    ? "\t"
    : firstLine.split(";").length > firstLine.split(",").length
      ? ";"
      : ",";
  const table: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    table[table.length - 1].push(cell.trim());
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (letter === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (letter === separator) endCell();
    else if (letter === "\n") {
      endCell();
      table.push([]);
    } else if (letter !== "\r") cell += letter;
  }
  endCell();
  return table;
}

export type SheetDefinition = {
  name: string;
  widths: number[];
  rows: (string | number)[][];
  // The first row is a colored heading that stays visible while scrolling.
  heading?: boolean;
  // Columns (from 0) whose cells under the heading offer a list, such as "'รายการ'!$A$2:$A$5".
  lists?: { column: number; source: string; rows: number; strict: boolean }[];
};

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function escapeXml(text: string) {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
export function columnLetter(index: number): string {
  return (
    (index >= 26 ? columnLetter(Math.floor(index / 26) - 1) : "") +
    String.fromCharCode(65 + (index % 26))
  );
}

// Files are stored without compression: a template is small, and every spreadsheet app reads it.
function zip(files: [string, string][]) {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  const header = (size: number, write: (view: DataView) => void) => {
    const bytes = new Uint8Array(size);
    write(new DataView(bytes.buffer));
    return bytes;
  };
  for (const [path, text] of files) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const crc = crc32(data);
    const common = (view: DataView, at: number) => {
      view.setUint16(at, 20, true);
      // 0x21 is 1 January 1980, the first date a ZIP file can hold.
      view.setUint16(at + 8, 0x21, true);
      view.setUint32(at + 10, crc, true);
      view.setUint32(at + 14, data.length, true);
      view.setUint32(at + 18, data.length, true);
      view.setUint16(at + 22, name.length, true);
    };
    const local = header(30, (view) => {
      view.setUint32(0, 0x04034b50, true);
      common(view, 4);
    });
    const start = offset;
    directory.push(
      header(46, (view) => {
        view.setUint32(0, 0x02014b50, true);
        view.setUint16(4, 20, true);
        common(view, 6);
        view.setUint32(42, start, true);
      }),
      name,
    );
    parts.push(local, name, data);
    offset += local.length + name.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = header(22, (view) => {
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(8, files.length, true);
    view.setUint16(10, files.length, true);
    view.setUint32(12, size, true);
    view.setUint32(16, offset, true);
  });
  return new Blob([...parts, ...directory, end], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const office =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelations =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const types = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function sheetXml(sheet: SheetDefinition) {
  const rows = sheet.rows
    .map((row, index) => {
      const style = sheet.heading && index === 0 ? 1 : 2;
      const cells = row
        .map((value, column) => {
          if (value === "") return "";
          const reference = `${columnLetter(column)}${index + 1}`;
          return typeof value === "number"
            ? `<c r="${reference}" s="${style}"><v>${value}</v></c>`
            : `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${index + 1}">${cells}</row>`;
    })
    .join("");
  const lists = (sheet.lists || [])
    .map(({ column, source, rows: count, strict }) => {
      const letter = columnLetter(column);
      return `<dataValidation type="list" errorStyle="${strict ? "stop" : "warning"}" allowBlank="1" showErrorMessage="1" errorTitle="ไม่อยู่ในรายการ" error="กรุณาเลือกจากรายการ" sqref="${letter}2:${letter}${count + 1}"><formula1>${escapeXml(source)}</formula1></dataValidation>`;
    })
    .join("");
  return `${xmlHead}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0">${sheet.heading ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews><cols>${sheet.widths
    .map(
      (width, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${width}" style="2" customWidth="1"/>`,
    )
    .join(
      "",
    )}</cols><sheetData>${rows}</sheetData>${lists ? `<dataValidations count="${sheet.lists?.length}">${lists}</dataValidations>` : ""}</worksheet>`;
}

export function writeXlsx(sheets: SheetDefinition[]): Blob {
  return zip([
    [
      "[Content_Types].xml",
      `${xmlHead}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${types}.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="${types}.worksheet+xml"/>`).join("")}</Types>`,
    ],
    [
      "_rels/.rels",
      `${xmlHead}<Relationships xmlns="${packageRelations}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${xmlHead}<workbook xmlns="${main}" xmlns:r="${office}"><sheets>${sheets.map((sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${xmlHead}<Relationships xmlns="${packageRelations}">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${office}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      "xl/styles.xml",
      `${xmlHead}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF047857"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`,
    ],
    ...sheets.map((sheet, index): [string, string] => [
      `xl/worksheets/sheet${index + 1}.xml`,
      sheetXml(sheet),
    ]),
  ]);
}
