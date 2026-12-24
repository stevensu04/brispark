// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { accessible, network, open } from "./helpers/web.tsx";

// jsdom has no WebGL. The map is checked in a real browser.
vi.mock("../src/components/TripMap.tsx", () => ({
  default: ({ pins }: { pins: { label: string }[] }) => <div data-testid="map">{pins.map((p) => p.label).join("|")}</div>,
}));

describe("the form", () => {
  it("finds a place by keyboard and opens its results", async () => {
    network.photon = {
      features: [
        { geometry: { coordinates: [153.018, -27.4728] }, properties: { name: "Queensland Museum", street: "Grey Street", district: "South Brisbane" } },
        { geometry: { coordinates: [153.018, -27.4728] }, properties: { name: "Museum stop", osm_value: "bus_stop" } },
      ],
    };
    const user = userEvent.setup();
    open("#/");
    await user.type(screen.getByRole("combobox", { name: "Where to?" }), "museum");
    expect(await screen.findAllByRole("option", { name: /Museum/ })).toHaveLength(1);
    await user.keyboard("{ArrowDown}{Enter}{Enter}");
    expect(await screen.findByRole("heading", { name: "Parking near Queensland Museum" })).toBeTruthy();
  });

  it("compares only when a starting point is given, and rounds it", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: -27.251234, longitude: 152.992788 } }) },
    });
    network.photon = { features: [{ geometry: { coordinates: [153.018, -27.4728] }, properties: { name: "Queensland Museum" } }] };
    const user = userEvent.setup();
    open("#/");
    await user.type(screen.getByRole("combobox", { name: "Where to?" }), "museum");
    await user.click(await screen.findByRole("option", { name: "Queensland Museum" }));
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
    network.photon = { features: [{ geometry: { coordinates: [153.018, -27.4728] }, properties: { name: "Queensland Museum" } }] };
    const { container } = open("#/");
    await userEvent.setup().type(screen.getByRole("combobox", { name: "Where to?" }), "mus");
    await screen.findByRole("option", { name: "Queensland Museum" });
    await accessible(container);
  });

  it("asks for a place from the list, not free text", async () => {
    network.photon = { features: [] };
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
