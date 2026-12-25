/**
 * Generates simple text only pdf file (A4, Helvetica) from given plain text.
 *
 * Created for cover letters generated during job application automation: a few paragraphs of plain text,
 * nothing more. That is why there is no pdf library behind it - pdf is written by hand, which is the lightest
 * possible option (zero dependencies). It is possible because Helvetica is one of the 14 standard pdf fonts:
 * every pdf reader has it built in, so nothing has to be embedded, only glyph widths are needed for wrapping.
 *
 * Limitations (deliberate, to stay tiny):
 * - one font, one size, left aligned, no bold/italic
 * - characters limited to latin1 (WinAnsiEncoding), typographic quotes and dashes are converted to ascii,
 *   anything else is replaced with "?"
 * - leading spaces of the line are not preserved
 *
 * Main steps:
 * 1. normalize text to characters available in the font
 * 2. wrap paragraphs to the width of the page (empty lines are preserved as vertical space)
 * 3. split lines into pages
 * 4. serialize pdf objects with xref table and save in var/pdf
 *
 * Usage:
 *
 *   import generate from "./automation/pdf/generate.ts";
 *
 *   // file name generated from current time: var/pdf/cover_letter_2026-12-25T10-11-12-123Z.pdf
 *   const file = await generate("Hi,\n\nI'm excited to apply...\n\nBest regards");
 *
 *   // explicit file name (overrides existing file): var/pdf/ayrshare.pdf
 *   const file = await generate(text, { filename: "ayrshare.pdf" });
 *
 * Both calls return absolute path to the generated file.
 *
 * Usage from the shell (text from stdin, surrounding whitespace trimmed, path of the pdf printed to stdout):
 *
 *   # file name generated from current time
 *   cat <<EEE | node automation/pdf/generate.ts
 *   stuff to pdf
 *   EEE
 *
 *   # explicit file name as first argument: var/pdf/ayrshare.pdf
 *   cat letter.txt | node automation/pdf/generate.ts ayrshare.pdf
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { text as streamToText } from "node:stream/consumers";

const OUTPUT_DIR = path.resolve(import.meta.dirname, "..", "..", "var", "pdf");

// all dimensions in pdf points (1/72 inch), page is A4
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;
const FONT_SIZE = 11;
const LEADING = 16;

// width used for characters outside of the table below (latin1 accented letters) - good enough for wrapping
const FALLBACK_WIDTH = 556;

// Helvetica glyph widths (units of 1/1000 of font size) for ascii codes 32..126, from Adobe Helvetica.afm
// prettier-ignore
const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // space ! " # $ % & ' ( ) * + , - . /
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556,                               // 0-9
  278, 278, 584, 584, 584, 556, 1015,                                             // : ; < = > ? @
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,                // A-M
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,                // N-Z
  278, 278, 278, 469, 556, 333,                                                   // [ \ ] ^ _ `
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833,                // a-m
  556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,                // n-z
  334, 260, 334, 584,                                                             // { | } ~
];

export type GenerateOptions = {
  // name of the file in var/pdf, by default generated from current time
  filename?: string;
};

function normalize(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\t]/g, " ")
    .replace(/[^\n\x20-\x7E\xA1-\xFF]/g, "?");
}

function textWidth(text: string): number {
  let units = 0;

  for (let i = 0; i < text.length; i += 1) {
    units += WIDTHS[text.charCodeAt(i) - 32] ?? FALLBACK_WIDTH;
  }

  return (units * FONT_SIZE) / 1000;
}

function wrap(text: string, maxWidth: number): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(" ").filter(Boolean);

    let line = "";

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;

      if (line && textWidth(candidate) > maxWidth) {
        lines.push(line);

        line = word;
      } else {
        line = candidate;
      }
    }

    // also pushes empty string for empty paragraph - that is vertical space between paragraphs
    lines.push(line);
  }

  return lines;
}

function escapePdfString(text: string): string {
  return text.replace(/[\\()]/g, "\\$&");
}

function pageStream(lines: string[]): string {
  const top = PAGE_HEIGHT - MARGIN - FONT_SIZE;

  const body = lines.map((line) => `(${escapePdfString(line)}) Tj T*`).join("\n");

  return `BT\n/F1 ${FONT_SIZE} Tf\n${LEADING} TL\n${MARGIN} ${top} Td\n${body}\nET`;
}

function buildPdf(pages: string[][]): Buffer {
  // object numbers: 1 catalog, 2 pages, 3 font, then pair for each page: page + its content stream
  const pageObjectNumbers = pages.map((_, i) => 4 + i * 2);

  const kids = pageObjectNumbers.map((n) => `${n} 0 R`).join(" ");

  const objects: string[] = [
    `<< /Type /Catalog /Pages 2 0 R >>`,
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`,
  ];

  for (const [i, lines] of pages.entries()) {
    const stream = pageStream(lines);

    const contentObjectNumber = pageObjectNumbers[i] + 1;

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`,
    );

    // all characters are latin1 (see normalize()), so string length equals byte length
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }

  let pdf = "%PDF-1.4\n";

  const offsets: number[] = [];

  for (const [i, object] of objects.entries()) {
    offsets.push(pdf.length);

    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }

  const xrefOffset = pdf.length;

  // each xref entry has to be exactly 20 bytes long
  const entries = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");

  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`;

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

export default async function generate(text: string, options: GenerateOptions = {}): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  const filename = options.filename ?? `cover_letter_${stamp}.pdf`;

  const lines = wrap(normalize(text), PAGE_WIDTH - MARGIN * 2);

  const linesPerPage = Math.floor((PAGE_HEIGHT - MARGIN * 2) / LEADING);

  const pages: string[][] = [];

  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }

  const file = path.join(OUTPUT_DIR, filename);

  await mkdir(OUTPUT_DIR, { recursive: true });

  await writeFile(file, buildPdf(pages));

  return file;
}

// executed only when script is called directly (node automation/pdf/generate.ts), not when imported
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const input = await streamToText(process.stdin);

  const trimmed = input.trim();

  if (trimmed) {
    const filename = process.argv[2];

    const file = await generate(trimmed, filename ? { filename } : {});

    console.log(file);
  } else {
    console.error("generate.ts error: no text given on stdin");

    process.exit(1);
  }
}
