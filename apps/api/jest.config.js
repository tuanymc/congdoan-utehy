/** fontkit (phụ thuộc của pdfkit) và các gói nó dùng chỉ phát hành ESM; Jest cần biên dịch sang CommonJS. */
const ESM_PACKAGES = [
  "fontkit",
  "restructure",
  "unicode-properties",
  "unicode-trie",
  "dfa",
  "brotli",
  "linebreak",
  "png-js",
  "@noble\\+hashes",
  "@noble\\+ciphers"
];

/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: "src",
  testRegex: ".*\\.spec\\.ts$",
  transform: {
    "[\\\\/]node_modules[\\\\/].+\\.js$": "<rootDir>/../test/esm-transform.js",
    "^.+\\.(t|j)s$": "ts-jest"
  },
  transformIgnorePatterns: [`^(?!.*[\\\\/]\\.pnpm[\\\\/](${ESM_PACKAGES.join("|")})@).*[\\\\/]node_modules[\\\\/]`],
  collectCoverageFrom: ["**/*.(t|j)s"],
  coverageDirectory: "../coverage",
  testEnvironment: "node",
  moduleNameMapper: {
    "^@congdoan/types$": "<rootDir>/../../../packages/types/src/index.ts"
  }
};
