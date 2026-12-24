// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { accessible, open, trip } from "./helpers/web.tsx";

// jsdom has no WebGL. The map is checked in a real browser.
vi.mock("../src/components/TripMap.tsx", () => ({
  default: ({ pins }: { pins: { label: string }[] }) => <div data-testid="map">{pins.map((p) => p.label).join("|")}</div>,
}));

describe("places without street data", () => {
  it("shows UQ prices for students and visitors", async () => {
    const { container } = open(trip({ name: "UQ", to: [-27.4975, 153.0137], arrive: 540, stay: 480 }));
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("row", { name: /Blue zone/ }).textContent).toContain("$6.15$11.00");
    expect(screen.getByText(/Checked/).textContent).toContain("24 Dec 2026");
    expect(await screen.findByText(/no paid street parking within a short walk/)).toBeTruthy();
    await accessible(container);
  });

  it("says so on the Gold Coast, instead of showing nothing or zero", async () => {
    const { container } = open(trip({ name: "Robina", to: [-28.077, 153.385] }));
    expect(await screen.findByText(/We have no parking data here yet/)).toBeTruthy();
    expect(container.querySelector(".results")!.textContent).not.toContain("$");
  });

  it("covers only South East Queensland, and only the future", () => {
    open(trip({ name: "Sydney", to: [-33.87, 151.2] }));
    expect(screen.getByText(/covers South East Queensland/)).toBeTruthy();
    cleanup();
    open(trip({ date: "2026-12-01" }));
    expect(screen.getByText(/in the past/)).toBeTruthy();
  });
});
