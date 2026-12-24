import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { routePage, serviceName } from "../src/domain/brispulse.ts";
import type { Step } from "../src/domain/journey.ts";

const step = (over: Partial<Step>): Step => ({ vehicle: "Bus", line: "444", route: "444-4", towards: "City", from: "A", to: "B", start: 500, minutes: 20, ...over });

describe("links to BrisPulse", () => {
  const known = new Set(["444-4", "BDCL-5"]);
  it("opens the page of the route", () => {
    expect(routePage(step({}), known)).toEqual({ url: "https://brispulse.onrender.com/#/routes/444-4", exact: true });
  });
  it("opens the list of routes when the code is not one BrisPulse knew", () => {
    expect(routePage(step({ route: "444-9" }), known)).toEqual({ url: "https://brispulse.onrender.com/#/routes", exact: false });
    expect(routePage(step({ route: null }), known).exact).toBe(false);
  });
  it("names a bus by its number and a train by where it goes", () => {
    expect(serviceName(step({}))).toBe("444 bus");
    expect(serviceName(step({ vehicle: "Train", line: null, towards: "Cleveland station" }))).toBe("Cleveland train");
    expect(serviceName(step({ vehicle: "Train", line: null, towards: null }))).toBe("train");
  });
  it("has a full list of routes to check against", () => {
    const routes = JSON.parse(readFileSync("public/data/brispulse/routes.json", "utf8")) as string[];
    expect(routes.length).toBeGreaterThan(300);
    expect(new Set(routes).size).toBe(routes.length);
  });
});

it("uses the main colour of the site in the logo", () => {
  const accent = /--accent: (#\w+)/.exec(readFileSync("src/styles/tokens.css", "utf8"))![1]!;
  expect(readFileSync("public/favicon.svg", "utf8")).toContain(`<rect width="64" height="64" rx="15" fill="${accent}"/>`);
});
