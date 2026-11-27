// Values starting with these are run as formulas by spreadsheet programs. Names and notes can come from
// the public registration form, so such values are turned into plain text with a leading tab.
const FORMULA_START = /^[=+\-@\t\r]/;

const cell = (value) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (typeof value !== 'number' && FORMULA_START.test(text)) text = `\t${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

// columns: [[key, heading], ...]
export const toCsv = (columns, rows) => [
  columns.map(([, heading]) => cell(heading)).join(','),
  ...rows.map((row) => columns.map(([key]) => cell(row[key])).join(','))
].join('\r\n');

export const downloadCsv = (fileName, columns, rows) => {
  // The leading byte-order mark makes Excel read the file as UTF-8
  const blob = new Blob([`﻿${toCsv(columns, rows)}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
};
