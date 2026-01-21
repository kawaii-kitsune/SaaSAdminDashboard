export function toCsv(rows, headers) {
  const escapeValue = (value) => {
    if (value === null || value === undefined) return "";
    const str = String(value);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headerLine = headers.join(",");
  const lines = rows.map((row) => headers.map((h) => escapeValue(row[h])).join(","));
  return [headerLine, ...lines].join("\n");
}
