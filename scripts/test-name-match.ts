import { guessPersonFromFilename as guess } from "../src/lib/nameMatch";

let failures = 0;
function check(file: string, roster: string[], expected: string) {
  const got = guess(file, roster);
  if (got === expected) console.log(`  ✓ ${file} → ${got || "(none)"}`);
  else {
    console.log(`  ✗ ${file} → got ${got || "(none)"}, expected ${expected || "(none)"}`);
    failures++;
  }
}

// The real roster, which is where the tricky cases live.
const R = ["Adam","Amanda","Carson","Cat","Cole","David","Eduardo","Grace","Kennedy",
           "Mahmood","Mike","Muhammad","Nadin","Nikhil","Roland","Sang","Sheldon","Yumeno"];

console.log("\nCommon shapes people actually email");
check("September Schedule Requests - Amanda.xlsx", R, "Amanda");
check("amanda_sept.xlsx", R, "Amanda");
check("Sept Requests Mike.xlsx", R, "Mike");
check("requests.sheldon.2026.xlsx", R, "Sheldon");
check("KENNEDY september requests.xlsx", R, "Kennedy");

console.log("\nMust not misfire");
check("September Schedule Requests.xlsx", R, "");           // blank template, nobody
check("Catherine September.xlsx", R, "");                   // "Cat" must not claim "Catherine"
check("Sangeeta requests.xlsx", R, "");                     // "Sang" must not claim "Sangeeta"
check("Adamson sept.xlsx", R, "");                          // "Adam" must not claim "Adamson"

console.log("\nLongest match wins");
check("Sam Chen requests.xlsx", ["Sam", "Sam Chen"], "Sam Chen");
check("Sam requests.xlsx", ["Sam", "Sam Chen"], "Sam");

console.log(failures === 0 ? "\nAll name-match checks passed.\n" : `\n${failures} name-match check(s) FAILED.\n`);
process.exit(failures === 0 ? 0 : 1);
