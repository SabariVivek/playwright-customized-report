/**
 * Turns a captured parameterised DB query ({ text, values }) into SQL that runs as-is in a client:
 * `$n` placeholders replaced by their literal values, laid out one clause per line. No dependency —
 * covers the SELECT/INSERT/UPDATE/DELETE shapes in src/utils/db/dbQueries.ts.
 */

/** Splits SQL into quoted literals and everything else, so keyword handling never touches literal text. */
function segments(sql) {
  return sql.match(/'(?:[^']|'')*'|"(?:[^"]|"")*"|[^'"]+/g) || [];
}

const isQuoted = (seg) => seg[0] === "'" || seg[0] === '"';

const CLAUSE =
  /\b(SELECT|FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|UNION ALL|UNION|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|RETURNING|(?:(?:LEFT|RIGHT|FULL|INNER|CROSS)(?: OUTER)? )?JOIN)\b/gi;

function literal(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const text = Array.isArray(value)
    ? `{${value.join(",")}}`
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);
  return `'${text.replace(/'/g, "''")}'`;
}

function inlineParams(text, values = []) {
  return segments(text)
    .map((seg) =>
      isQuoted(seg)
        ? seg
        : seg.replace(/\$(\d+)/g, (m, n) => (Number(n) <= values.length ? literal(values[n - 1]) : m)),
    )
    .join("");
}

function layout(sql) {
  let depth = 0;
  const breaks = segments(sql.replace(/\s+/g, " ").trim())
    .map((seg) => {
      if (isQuoted(seg)) return seg;
      return seg
        .replace(CLAUSE, (m) => (depth === 0 ? "\n" : "") + m.toUpperCase())
        .replace(/\b(AND|OR)\b/gi, (m) => (depth === 0 ? "\n  " : "") + m.toUpperCase())
        .replace(/[()]/g, (c) => {
          depth += c === "(" ? 1 : -1;
          return c;
        });
    })
    .join("")
    .trim();

  // a SELECT list of several columns goes one per line
  return breaks
    .split("\n")
    .map((line) => {
      if (!line.startsWith("SELECT ") || !line.includes(",")) return line;
      let d = 0;
      let cols = "";
      for (const seg of segments(line.slice("SELECT ".length))) {
        if (isQuoted(seg)) {
          cols += seg;
          continue;
        }
        for (const c of seg) {
          if (c === "(") d++;
          if (c === ")") d--;
          cols += c === "," && d === 0 ? ",\n  " : c;
        }
      }
      return `SELECT\n  ${cols.replace(/,\n {2}\s+/g, ",\n  ").trim()}`;
    })
    .join("\n")
    .replace(/[ \t]+$/gm, "");
}

/** Runnable, formatted SQL for a "DB Query" attachment body; "" when it isn't one. */
function sqlFromQueryAttachment(name, body) {
  if (!/^DB Query/.test(name || "")) return "";
  try {
    const query = JSON.parse(body);
    if (typeof query.text !== "string") return "";
    return `${layout(inlineParams(query.text, query.values))};`;
  } catch {
    return "";
  }
}

module.exports = { sqlFromQueryAttachment, layout, inlineParams };
