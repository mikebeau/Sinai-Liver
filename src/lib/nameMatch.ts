// Working out whose request form a file is, from its name.
//
// The forms carry no identity inside them, so the filename is all there is.
// People send back things like "September Requests - Amanda.xlsx" or
// "amanda_sept.xlsx". A wrong guess files someone's availability under another
// person's name, so this only matches on word boundaries and prefers the
// longest match — otherwise "Sam" would claim a file belonging to "Sam Chen".

/** The roster name this filename refers to, or "" when nothing matches cleanly. */
export function guessPersonFromFilename(fileName: string, roster: string[]): string {
  const base = fileName
    .replace(/\.xlsx$/i, "")
    .toLowerCase()
    .replace(/[_\-.]+/g, " ");
  const padded = ` ${base.replace(/\s+/g, " ").trim()} `;

  const hits = roster.filter((name) => {
    const needle = name.toLowerCase().trim();
    if (!needle) return false;
    // Word-boundary match, so "Sang" doesn't match inside "Sangeeta".
    return padded.includes(` ${needle} `);
  });

  // Longest wins: a file naming "Sam Chen" should not be claimed by "Sam".
  return hits.sort((a, b) => b.length - a.length)[0] ?? "";
}
