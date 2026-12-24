// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { accessible, network, open, start, trip } from "./helpers/web.tsx";

vi.mock("../src/components/TripMap.tsx", () => ({
  default: ({ pins }: { pins: { label: string }[] }) => <div data-testid="map">{pins.map((p) => p.label).join("|")}</div>,
}));

const card = (name: string) => screen.findByRole("region", { name });
/** The five facts of a card, in the order they are shown. */
const facts = (region: HTMLElement) => [...region.querySelectorAll("dl > div")].map((row) => [...row.children].map((cell) => cell.textContent));

describe("the comparison", () => {
  it("shows the same five facts for each option, and one sentence about the choice", async () => {
    const { container } = open(trip(start()));
    await screen.findByText(/^Public transport saves about \$\d+\.\d\d and takes about .+ longer than parking nearby\.$/);
    for (const name of ["Park nearby", "Park & ride", "Transit all the way"]) {
      expect(facts(await card(name)).map(([label]) => label)).toEqual(["Total time", "Cost", "Walking", "Parking", "Data"]);
    }
    const [ride, transit, park] = await Promise.all([card("Park & ride"), card("Transit all the way"), card("Park nearby")]);
    expect(facts(ride)[1]![1]).toMatch(/^\$1\.00/);
    expect(facts(transit)[1]![1]).toMatch(/^\$1\.00/);
    expect(facts(park)[1]![1]).toMatch(/^About \$\d+\.\d\d3 h \d+ min parked\. Confirm at the meter$/);
    expect(within(park).getByText("Fastest")).toBeTruthy();
    expect(within(ride).getByText("Cheapest")).toBeTruthy();
    expect(container.textContent).toContain("Drive times don’t include traffic");
    expect((await screen.findByTestId("map")).textContent).toMatch(/Park nearby: .+\|Park & ride: /);
    await accessible(container);
  });

  it("stays light on the volunteer trip planner", async () => {
    open(trip(start()));
    await screen.findByText(/^Public transport saves/);
    expect(network.asked).toHaveLength(4);
  });

  it("compares the other two where there is no parking data", async () => {
    open(trip({ name: "Southport", to: [-27.967, 153.414], from: start().from }));
    await screen.findByText(/^Of the options we can compare, public transport is the quickest/);
    const park = await card("Park nearby");
    expect(park.textContent).toContain("We have no parking data here yet.");
    expect(facts(park).map(([, value]) => value)).toEqual(["30 min driveParking and walking not included", "Unknown", "Unknown", "Unknown", "No data"]);
    // Driving may well be faster, so nothing else may claim to be.
    expect(screen.queryByText(/^(Fastest|Cheapest)$/)).toBeNull();
  });

  it("still shows parking when the trip planner is down, and can try again", async () => {
    network.planner = "down";
    open(trip(start()));
    const again = await screen.findByRole("button", { name: "Try again" });
    const park = await card("Park nearby");
    expect(facts(park)[0]![1]).toBe("Trip times are unavailable right now.");
    expect(facts(park)[1]![1]).toMatch(/^About \$\d+\.\d\d/);
    expect((await card("Transit all the way")).textContent).toContain("Trip times are unavailable right now.");
    network.planner = "ok";
    await userEvent.setup().click(again);
    await screen.findByText(/^Public transport saves/);
  });

  it("suggests a later time when it is too late to leave", async () => {
    // It is 11 am on 24 December in these tests, and the ride planned here left hours ago.
    open(trip({ date: "2026-12-24", arrive: 690, ...start() }));
    expect(await screen.findByText(/^Some options needed an earlier start/)).toBeTruthy();
    expect((await card("Park nearby")).textContent).toMatch(/Leave by 10:\d\d am, which has passed/);
  });

  it("says when there is no timetable, or no service in time", async () => {
    network.planner = "no-timetable";
    const { unmount } = open(trip(start()));
    await waitFor(async () => expect((await card("Park & ride")).textContent).toContain("There is no timetable for this date yet."));
    unmount();
    network.planner = "no-service";
    open(trip(start()));
    await waitFor(async () => expect((await card("Park & ride")).textContent).toMatch(/No service from .+ or .+ arrives in time\./));
    expect((await card("Transit all the way")).textContent).toContain("No service we found arrives in time.");
  });

  it("shows no price or forecast on a public holiday, but still shows public transport", async () => {
    open(trip({ date: "2027-01-01", ...start() }));
    await waitFor(async () => expect((await card("Park nearby")).textContent).toContain("Public holiday. Check the signs."));
    expect((await card("Park nearby")).textContent).not.toMatch(/\$|Usually/);
  });
});

describe("option details", () => {
  it("lists every step of park & ride, the other site, and what is not known", async () => {
    const { container } = open(trip(start()).replace("compare?", "compare/ride?"));
    expect((await screen.findAllByText(/^Drive to /)).length).toBeGreaterThan(0);
    expect(container.textContent).toMatch(/No live space count exists for this car park\. Popular ones fill early on weekdays\./);
    expect(screen.getByText(/^If it is full: /)).toBeTruthy();
    expect(container.textContent).toContain("$0.50 each way, so $1.00 there and back");
    await accessible(container);
    await userEvent.setup().click(screen.getByRole("link", { name: "Compare all options" }));
    expect(await screen.findByRole("heading", { name: "Getting to South Bank" })).toBeTruthy();
  });

  it("lists every step of the public transport trip", async () => {
    const { container } = open(trip(start()).replace("compare?", "compare/transit?"));
    expect(await screen.findByText("Train towards Ipswich")).toBeTruthy();
    expect(screen.getByText("Arrive at South Bank")).toBeTruthy();
    await accessible(container);
  });

  it("shows only parking when a link has no starting point", async () => {
    open(trip().replace("compare?", "compare/transit?"));
    expect(await screen.findByRole("heading", { name: "Parking near South Bank" })).toBeTruthy();
    expect(network.asked).toHaveLength(0);
  });
});
