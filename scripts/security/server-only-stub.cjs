// Lets check scripts import server-side lib files outside Next.js. The real
// "server-only" package throws on import anywhere but a React server build;
// in a script that's the point, so it's swapped for an empty module.
// A --require preload runs as CommonJS, so require() is the only way in.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Module = require("module");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("path");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require("fs");
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === "server-only" ? {} : load.call(this, request, ...rest);
};

// The invoice PDF's text layout loads "@react-pdf/hyphenate/en-us". That package
// lists its files for import only, and tsx loads the library through require,
// so Node refuses the lookup and receipts sent by the scripts lost their PDF.
// Point it at the file itself; Next.js resolves it on its own, so the app is
// untouched.
const resolve = Module._resolveFilename;
const HYPHENATE = /^@react-pdf\/hyphenate\/([a-z]{2,3}(?:-[a-z]{2,4})?)$/;
Module._resolveFilename = function (request, ...rest) {
  const lang = HYPHENATE.exec(request)?.[1];
  if (lang) {
    // Its exports hide package.json too, so look where Node would: up the folders from whoever asks.
    const from = rest[0]?.filename ? path.dirname(rest[0].filename) : process.cwd();
    for (const dir of Module._nodeModulePaths(from)) {
      const file = path.join(dir, "@react-pdf", "hyphenate", "lib", `${lang}.js`);
      if (fs.existsSync(file)) return file;
    }
  }
  return resolve.call(this, request, ...rest);
};

// tsx compiles .tsx with the classic JSX transform, which expects a global React
// (Next.js uses the automatic one, so app files don't import it). Only the PDF
// code in lib/ is JSX that scripts run.
// eslint-disable-next-line @typescript-eslint/no-require-imports
globalThis.React ??= require("react");
