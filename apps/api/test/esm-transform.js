const ts = require("typescript");

/** Chuyển gói ESM trong node_modules sang CommonJS cho Jest, kể cả `import.meta.url`. */
module.exports = {
  process(source, filename) {
    const patched = source.replace(/\bimport\.meta\.url\b/g, 'require("url").pathToFileURL(__filename).href');
    const { outputText } = ts.transpileModule(patched, {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, allowJs: true, esModuleInterop: true }
    });
    return { code: outputText };
  }
};
