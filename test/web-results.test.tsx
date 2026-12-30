// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BRAND } from "../src/config/brand.ts";
import { accessible, network, open, start, trip } from "./helpers/web.tsx";

// jsdom has no WebGL. The map is checked in a real browser.
vi.mock("../src/components/TripMap.tsx", () => ({
  default: ({ pins }: { pins: { label: string }[] }) => <div data-testid="map">{pins.map((p) => p.label).join("|")}</div>,
}));

describe("results", () => {
  it("lists three streets with price, difficulty, limit and source", async () => {
    const { container } = open(trip());
    const cards = await screen.findAllByRole("listitem", { name: "" }).then(() => container.querySelectorAll(".card"));
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.textContent).toMatch(/About \$\d+\.\d\d/);
      expect(card.textContent).toMatch(/Usually easy|Can be tight|Usually hard/);
      expect(card.textContent).toMatch(/-(hour|minute) limit/);
      expect(card.textContent).toMatch(/Price is for 9(:\d\d)? am to 12:\d\d pm, with the walk there and back\./);
      expect(card.textContent).toMatch(/Forecast/);
    }
    expect(document.title).toBe(`Parking near South Bank · ${BRAND.name}`);
    await accessible(container);
  });

  it("sorts, shows every street, and keeps the map in step", async () => {
    const user = userEvent.setup();
    const { container } = open(trip());
    await user.click(await screen.findByRole("button", { name: "Cheapest" }));
    await user.click(screen.getByRole("button", { name: /Show all \d+ streets/ }));
    const prices = [...container.querySelectorAll(".price")].map((p) => Number(p.textContent!.replace(/[^\d.]/g, "")));
    expect(prices.length).toBeGreaterThan(3);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect((await screen.findByTestId("map")).textContent!.split("|")).toHaveLength(prices.length);
  });

  it("warns about a parking ban that starts after the stay", async () => {
    const user = userEvent.setup();
    const { container } = open(trip({ name: "City", to: [-27.4727, 153.03], arrive: 780, stay: 60 }));
    await user.click(await screen.findByRole("button", { name: /Show all/ }));
    expect(container.textContent).toMatch(/Leave before \d pm\. (Cars are towed|Parking is banned) after that\./);
    // Kangaroo Point is across the river from here, over one footbridge.
    expect(container.textContent).toContain("Brisbane City");
  });

  it("names the streets that may be free on a Sunday, and puts them on the map", async () => {
    const user = userEvent.setup();
    const { container } = open(trip({ date: "2027-01-03", arrive: 600, stay: 240 }));
    const free = await screen.findByRole("region", { name: "Streets that may be free" });
    const cards = () => [...free.querySelectorAll(".card")];
    expect(cards()).toHaveLength(3);
    for (const card of cards()) expect(card.textContent).toMatch(/May be freeAbout \d+ min walk\d+ spaces? /);
    expect(free.textContent).not.toMatch(/\$/);
    expect(free.textContent).toContain("always read the signs");
    await user.click(within(free).getByRole("button", { name: /^Show all \d+ streets that may be free$/ }));
    expect(cards().length).toBeGreaterThan(3);
    const pins = (await screen.findByTestId("map")).textContent!.split("|").filter((label) => label.startsWith("May be free"));
    expect(pins).toHaveLength(cards().length);
    await accessible(container);
  });

  it("says when the meter stops charging, so a low price does not look wrong", async () => {
    const { container } = open(trip({ arrive: 1020, stay: 120 }));
    await screen.findByText(/streets fit this trip/);
    expect(container.querySelector("#street-1")!.textContent).toMatch(/with the walk there and back\. The meter stops charging at 7 pm, so you pay for 2 h \d+ min\.|The meter stops charging at/);
  });

  it("shows no price or forecast when the stay touches a public holiday", async () => {
    const { container } = open(trip({ date: "2026-12-24", arrive: 1020, stay: 120 }));
    expect(await screen.findByText("Public holiday. Check the signs.")).toBeTruthy();
    expect(container.querySelector(".results")!.textContent).not.toMatch(/\$|Usually/);
  });

  it("says when the council has no forecast yet", async () => {
    open(trip({ date: "2027-12-01" }));
    expect(await screen.findByText(/No forecast for this date yet/)).toBeTruthy();
  });

  it("explains why nothing fits", async () => {
    open(trip({ date: "2027-01-13", arrive: 570, stay: 1200 }));
    expect(await screen.findByText(/None of the \d+ paid zones within a short walk fits this trip/)).toBeTruthy();
    expect(screen.getAllByText(/^(Parking banned for part|Time limit shorter).+: \d+ zones?\.$/).length).toBeGreaterThan(0);
  });

  it("names the other streets nearby, with the time limits that rule them out", async () => {
    const { container } = open(trip());
    const summary = await screen.findByText(/^Why \d+ other streets are not listed$/);
    const listed = summary.parentElement!.textContent!;
    expect(listed).toMatch(/Time limit shorter than your stay plus the walk there and back: [\w ]+ \(\d+ hours?\), /);
    await userEvent.setup().click(screen.getByRole("button", { name: /Show all/ }));
    for (const heading of container.querySelectorAll(".card h3")) expect(listed).not.toContain(`${heading.textContent!.split(",")[0]} (`);
  });

  describe("changing the trip", () => {
    const change = async (user: ReturnType<typeof userEvent.setup>, box: string, option: string, button: string) => {
      await user.click(screen.getByRole("button", { name: "Change trip" }));
      await user.selectOptions(screen.getByRole("combobox", { name: box }), option);
      await user.click(screen.getByRole("button", { name: button }));
    };
    const path = () => window.location.hash.split("?")[0];

    it("stays on the parking page, and says why a street has gone", async () => {
      const user = userEvent.setup();
      const { container } = open(trip({ ...start(), stay: 180 }).replace("compare?", "compare/park?"));
      const first = (await screen.findByText(/streets fit this trip/)) && container.querySelector("#street-1 h3")!.textContent!;
      await change(user, "Stay for", "4 hours", "Update");
      const notice = (await screen.findByText(/no longer listed\.$/)).closest("div")!;
      expect(path()).toBe("#/compare/park");
      expect(container.querySelector(".trip-head")!.textContent).toContain("(4 hours)");
      expect(notice.textContent).toMatch(/^\d streets? you saw before (is|are) no longer listed\./);
      expect(notice.textContent).toContain(`${first}: 4-hour limit, but you would park for 4 h `);
      expect([...container.querySelectorAll(".card h3")].map((heading) => heading.textContent)).not.toContain(first);
      await accessible(container);
      // Going back to the shorter stay loses nothing, so there is nothing to explain.
      await change(user, "Stay for", "3 hours", "Update");
      await screen.findByText(/streets fit this trip/);
      expect(container.querySelector("#street-1 h3")!.textContent).toBe(first);
      expect(screen.queryByText(/no longer listed/)).toBeNull();
    });

    it("closes the form when nothing was changed", async () => {
      const user = userEvent.setup();
      open(trip(start()).replace("compare?", "compare/park?"));
      await user.click(screen.getByRole("button", { name: "Change trip" }));
      await user.click(screen.getByRole("button", { name: "Update" }));
      expect(screen.queryByRole("form", { name: "Your trip" })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Change trip" }));
      expect(path()).toBe("#/compare/park");
    });

    it("says nothing about streets near another place", async () => {
      open(trip(start()).replace("compare?", "compare/park?"));
      await screen.findByText(/streets fit this trip/);
      window.location.hash = trip({ to: [-27.4569, 153.0337], stay: 240 });
      expect(await screen.findByText(/\(4 hours\)/)).toBeTruthy();
      await screen.findByText(/streets fit this trip/);
      expect(screen.queryByText(/no longer listed/)).toBeNull();
    });

    it("leads to the comparison once there is a starting point", async () => {
      network.places = [{ type: "PLACE", name: "Kallangur", lat: -27.25, lon: 152.99, areas: [{ name: "City of Moreton Bay", adminLevel: 6 }] }];
      const user = userEvent.setup();
      open(trip({ to: start().to }));
      await user.click(screen.getByRole("button", { name: "Change trip" }));
      await user.type(screen.getByRole("combobox", { name: "From" }), "kallangur");
      await user.click(await screen.findByRole("option", { name: /Kallangur/ }));
      await user.click(screen.getByRole("button", { name: "Compare" }));
      expect(await screen.findByRole("heading", { name: "Getting to South Bank" })).toBeTruthy();
      expect(path()).toBe("#/compare");
    });
  });

  it("offers another try when the data cannot be loaded", async () => {
    vi.resetModules();
    const { App: Fresh } = await import("../src/App.tsx");
    network.offline = true;
    open(trip(), Fresh);
    const again = await screen.findByRole("button", { name: "Try again" });
    network.offline = false;
    await userEvent.setup().click(again);
    expect(await screen.findByText(/streets fit this trip/)).toBeTruthy();
  });
});
