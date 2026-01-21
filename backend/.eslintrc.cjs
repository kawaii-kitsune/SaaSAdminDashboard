module.exports = {
  root: true,
  env: { node: true, es2020: true },
  extends: ["eslint:recommended"],
  parserOptions: { ecmaVersion: "latest", sourceType: "module" },
  ignorePatterns: ["node_modules", "prisma", "dist"],
  rules: {
    "no-unused-vars": ["warn", { argsIgnorePattern: "^_" }]
  }
};
