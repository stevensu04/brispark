// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { accessible, network, open, start, trip } from "./helpers/web.tsx";

vi.mock("../src/components/TripMap.tsx", () => ({ default: () => null }));

const card = (name: string) => screen.findByRole("region", { name });
/** 8 am in Brisbane on the day of the trip. The transit option leaves at 8:15. */
const MORNING_OF = new Date("2027-01-12T22:00:00Z");

describe("the way to BrisPulse", () => {
  it("does not promise live services for a trip on another day, and does not wake BrisPulse", async () => {
    open(trip(start()));
    const transit = await card("Transit all the way");
    const link = await within(transit).findByRole("link", { name: /^Before you leave, check the .+ train on BrisPulse$/ });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/brispulse\.onrender\.com\/#\/routes\/[A-Z]{4}-5$/);
    expect(within(await card("Park nearby")).queryByRole("link", { name: /BrisPulse/ })).toBeNull();
    expect(network.woken).toEqual([]);
  });

  it("offers live services within the hour, and wakes BrisPulse once with nothing about the trip", async () => {
    vi.setSystemTime(MORNING_OF);
    const { container, unmount } = open(trip(start()));
    await within(await card("Transit all the way")).findByRole("link", { name: /^See the .+ train live on BrisPulse$/ });
    await within(await card("Park & ride")).findByRole("link", { name: /^See the .+ train live on BrisPulse$/ });
    await accessible(container);
    unmount();
    open(trip(start()));
    await within(await card("Transit all the way")).findByRole("link", { name: /live on BrisPulse$/ });
    expect(network.woken).toEqual(["https://brispulse.onrender.com/api/v1/status"]);
  });

  it("links to every service of the trip on its details page", async () => {
    const { container } = open(trip(start()).replace("#/compare", "#/compare/transit"));
    const live = await screen.findByRole("region", { name: "Right now, on BrisPulse" });
    expect((await within(live).findAllByRole("link")).length).toBe(2);
    await accessible(container);
  });

  it("goes to the list of routes when its own list cannot be loaded", async () => {
    const real = fetch;
    vi.stubGlobal("fetch", (url: string) => (url.includes("brispulse/routes.json") ? Promise.reject(new TypeError("offline")) : real(url)));
    vi.resetModules();
    const { App } = await import("../src/App.tsx");
    open(trip(start()), App);
    const link = await within(await card("Transit all the way")).findByRole("link", { name: /^Find the .+ train on BrisPulse$/ });
    expect(link.getAttribute("href")).toBe("https://brispulse.onrender.com/#/routes");
  });
});
