import { describe, expect, it } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import { checkForAppUpdate, UpdatePrompt } from "../src/App.jsx";

describe("Browser update detection", function () {
  it("returns false when currentBuildId is missing", async function () {
    const result = await checkForAppUpdate(null);
    expect(result).toBe(false);
  });

  it("returns false when server buildId matches current buildId", async function () {
    const mockFetch = async function () {
      return {
        ok: true,
        async json() {
          return { buildId: "build-1" };
        }
      };
    };
    const result = await checkForAppUpdate("build-1", mockFetch);
    expect(result).toBe(false);
  });

  it("returns true when server buildId differs from current buildId", async function () {
    const mockFetch = async function () {
      return {
        ok: true,
        async json() {
          return { buildId: "build-2" };
        }
      };
    };
    const result = await checkForAppUpdate("build-1", mockFetch);
    expect(result).toBe(true);
  });

  it("returns false when fetch fails or returns non-ok status", async function () {
    const failingFetch = async function () {
      throw new Error("Network error");
    };
    const notFoundFetch = async function () {
      return { ok: false };
    };
    expect(await checkForAppUpdate("build-1", failingFetch)).toBe(false);
    expect(await checkForAppUpdate("build-1", notFoundFetch)).toBe(false);
  });

  it("renders UpdatePrompt only when visible is true", function () {
    const hiddenHtml = renderToString(React.createElement(UpdatePrompt, { visible: false }));
    expect(hiddenHtml).toBe("");

    const visibleHtml = renderToString(React.createElement(UpdatePrompt, { visible: true }));
    expect(visibleHtml).toContain("New update available");
    expect(visibleHtml).toContain("Refresh");
  });
});
