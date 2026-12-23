export default [
  {
    files: ["**/*.js", "**/*.jsx"],
    ignores: ["dist/**", ".data/**"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-constant-condition": "error",
      "no-unsafe-finally": "error",
      "no-async-promise-executor": "error",
      "no-fallthrough": "error",
      "no-dupe-args": "error",
      "no-self-assign": "error",
    },
  },
];
