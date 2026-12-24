// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { accessible, network, open } from "./helpers/web.tsx";

// jsdom has no WebGL. The map is checked in a real browser.
vi.mock("../src/components/TripMap.tsx", () => ({
  default: ({ pins }: { pins: { label: string }[] }) => <div data-testid="map">{pins.map((p) => p.label).join("|")}</div>,
}));

const area = (name: string, adminLevel: number) => ({ name, adminLevel });
const MUSEUM = {
  type: "PLACE", name: "Queensland Museum", lat: -27.4728, lon: 153.018,
  areas: [area("Australia", 2), area("Queensland", 4), area("City of Brisbane", 6), area("South Brisbane", 9)],
};

describe("the form", () => {
  it("finds a place by keyboard and opens its results", async () => {
    network.places = [MUSEUM, { ...MUSEUM, type: "STOP", name: "Museum stop", modes: ["BUS"] }];
    const user = userEvent.setup();
    open("#/");
    await user.type(screen.getByRole("combobox", { name: "Where to?" }), "museum");
    expect(await screen.findAllByRole("option", { name: /Museum/ })).toHaveLength(1);
    await user.keyboard("{ArrowDown}{Enter}{Enter}");
    expect(await screen.findByRole("heading", { name: "Parking near Queensland Museum" })).toBeTruthy();
  });

  it("tells places with the same name apart, and leaves out the rest of the world", async () => {
    const street = (suburb: string, lat = -27.47) => ({ type: "ADDRESS", name: "Hope Street", lat, lon: 153.02, areas: [area("City of Brisbane", 6), area(suburb, 9)] });
    network.places = [
      street("Spring Hill"), street("Spring Hill"), street("Norman Park"), street("Gordon", -33.7),
      { type: "STOP", name: "Hope Island station", lat: -27.87, lon: 153.33, modes: ["REGIONAL_RAIL", "BUS"], areas: [area("Gold Coast City", 6), area("Hope Island", 9)] },
      { type: "PLACE", name: "Hope Island", lat: -27.86, lon: 153.36, areas: [area("Gold Coast City", 6), area("Hope Island", 9)] },
    ];
    open("#/");
    await userEvent.setup().type(screen.getByRole("combobox", { name: "Where to?" }), "hope");
    await screen.findByRole("option", { name: /Norman Park/ });
    const found = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => [...o.children].map((c) => c.textContent).join(" | "));
    expect(found).toEqual([
      "Hope St | South Brisbane, City of Brisbane",
      "Hope Street | Spring Hill, City of Brisbane",
      "Hope Street | Norman Park, City of Brisbane",
      "Hope Island | Gold Coast City",
      "Hope Island station | Hope Island, Gold Coast City",
    ]);
  });

  it("takes a whole name without a click on the list", async () => {
    network.places = [MUSEUM];
    const user = userEvent.setup();
    open("#/");
    await user.type(screen.getByRole("combobox", { name: "Where to?" }), "queensland museum");
    await screen.findByRole("option", { name: /Queensland Museum/ });
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByRole("heading", { name: "Parking near Queensland Museum" })).toBeTruthy();
  });

  it("does not guess when several places have the name", async () => {
    const user = userEvent.setup();
    open("#/");
    await user.type(screen.getByRole("combobox", { name: "Where to?" }), "qut");
    expect(await screen.findAllByRole("option", { name: /QUT/ })).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByText("Choose a place from the list.")).toBeTruthy();
  });

  it("still finds common places when the search service is down, and does not point to a list that is not there", async () => {
    network.places = null;
    const user = userEvent.setup();
    open("#/");
    const box = screen.getByRole("combobox", { name: "Where to?" });
    await user.type(box, "uq");
    expect(await screen.findByRole("option", { name: /UQ St Lucia/ })).toBeTruthy();
    await user.clear(box);
    await user.type(box, "zzzz");
    expect(await screen.findByText(/Place search is unavailable/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.queryByText("Choose a place from the list.")).toBeNull();
    expect(box.getAttribute("aria-invalid")).toBe("true");
  });

  it("compares only when a starting point is given, and rounds it", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: -27.251234, longitude: 152.992788 } }) },
    });
    network.places = [MUSEUM];
    const user = userEvent.setup();
    open("#/");
    await user.type(screen.getByRole("combobox", { name: "Where to?" }), "museum");
    await user.click(await screen.findByRole("option", { name: /Queensland Museum/ }));
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    expect((screen.getByRole("combobox", { name: "From" }) as HTMLInputElement).value).toBe("My location");
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByRole("heading", { name: "Getting to Queensland Museum" })).toBeTruthy();
    expect(new URLSearchParams(window.location.hash.split("?")[1]).get("from")).toBe("-27.251,152.993");
  });

  it("explains when the location is refused, and does not ignore a half-typed start", async () => {
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition: (_: unknown, no: () => void) => no() } });
    const user = userEvent.setup();
    open("#/");
    await user.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByText(/Your location is not available/)).toBeTruthy();
    await user.type(screen.getByRole("combobox", { name: "From" }), "ab");
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByText("Choose a place from the list, or clear this box.")).toBeTruthy();
  });

  it("is accessible while suggestions are open", async () => {
    network.places = [MUSEUM];
    const { container } = open("#/");
    await userEvent.setup().type(screen.getByRole("combobox", { name: "Where to?" }), "mus");
    await screen.findByRole("option", { name: /Queensland Museum/ });
    await accessible(container);
  });

  it("asks for a place from the list, not free text", async () => {
    const user = userEvent.setup();
    open("#/");
    await user.type(screen.getByRole("combobox", { name: "Where to?" }), "zzzz");
    expect(await screen.findByText(/No match in South East Queensland/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(screen.getByText("Choose a place from the list.")).toBeTruthy();
    expect(window.location.hash).toBe("#/");
  });
});

it("has an accessible About page", async () => {
  await accessible(open("#/about").container);
});

it("tells the visitor when a link is broken", () => {
  open("#/compare?name=A");
  expect(screen.getByRole("alert").textContent).toMatch(/link is incomplete/);
});
