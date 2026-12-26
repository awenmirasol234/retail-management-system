import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = path.resolve(import.meta.dirname, "..", "src");

function collectSourceFiles(directory) {
  const collected = [];
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const nestedFiles = collectSourceFiles(entryPath);
      for (let nestedIndex = 0; nestedIndex < nestedFiles.length; nestedIndex++) {
        collected.push(nestedFiles[nestedIndex]);
      }
    } else if (entry.name.endsWith(".js")) {
      collected.push(entryPath);
    }
  }
  return collected;
}

function readImportSpecifiers(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const specifiers = [];
  const importPattern = /(?:from|import)\s+["']([^"']+)["']/g;
  let match = importPattern.exec(content);
  while (match !== null) {
    specifiers.push(match[1]);
    match = importPattern.exec(content);
  }
  return specifiers;
}

function findForbiddenImports(files, matchesLayer, forbiddenPatterns) {
  const violations = [];
  for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
    const filePath = files[fileIndex];
    const normalizedPath = filePath.replace(/\\/g, "/");
    if (!matchesLayer(normalizedPath)) {
      continue;
    }
    const specifiers = readImportSpecifiers(filePath);
    for (let specifierIndex = 0; specifierIndex < specifiers.length; specifierIndex++) {
      const specifier = specifiers[specifierIndex];
      for (let patternIndex = 0; patternIndex < forbiddenPatterns.length; patternIndex++) {
        if (specifier.includes(forbiddenPatterns[patternIndex])) {
          const relativePath = path.relative(SRC_DIR, filePath);
          violations.push(relativePath + " imports " + specifier);
        }
      }
    }
  }
  return violations;
}

function isDomainFile(filePath) {
  return filePath.includes("/domain/");
}

function isUseCaseFile(filePath) {
  return filePath.includes("/application/");
}

function isRouteFile(filePath) {
  return filePath.includes("/presentation/");
}

const SOURCE_FILES = collectSourceFiles(SRC_DIR);

describe("Architecture boundaries", function () {
  it("keeps domain files free of framework and infrastructure imports", function () {
    const violations = findForbiddenImports(SOURCE_FILES, isDomainFile, [
      "express",
      "node:sqlite",
      "sqlite-repo",
      "/application/",
      "/infrastructure/",
      "/presentation/",
      "/db/"
    ]);
    expect(violations).toEqual([]);
  });

  it("keeps use-case files free of HTTP and infrastructure imports", function () {
    const violations = findForbiddenImports(SOURCE_FILES, isUseCaseFile, [
      "express",
      "node:sqlite",
      "sqlite-repo",
      "../infrastructure/",
      "/presentation/",
      "/db/"
    ]);
    expect(violations).toEqual([]);
  });

  it("keeps route files free of database imports", function () {
    const violations = findForbiddenImports(SOURCE_FILES, isRouteFile, [
      "node:sqlite",
      "sqlite-repo",
      "/db/"
    ]);
    expect(violations).toEqual([]);
  });
});
