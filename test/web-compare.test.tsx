// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { accessible, network, open, start, trip } from "./helpers/web.tsx";

vi.mock("../src/components/TripMap.tsx", () => ({
  default: ({ pins }: { pins: { label: string }[] }) => <div data-testid="map">{pins.map((p) => p.label).join("|")}</div>,
}));

const card = (name: string) => screen.findByRole("region", { name });
/** What the page says once every option has loaded: what to do, and why. */
const answered = async (what: string | RegExp = /^(Take public|Use park|Drive and)/) => {
  const said = await screen.findByText(what);
  return said.parentElement!.textContent!;
};
/** The five facts of a card, in the order they are shown. */
const facts = (region: HTMLElement) => [...region.querySelectorAll("dl > div")].map((row) => [...row.children].map((cell) => cell.textContent));

describe("the comparison", () => {
  it("answers the question first, then shows the same five facts for each option", async () => {
    const { container } = open(trip(start()));
    expect(await answered("Take public transport.")).toMatch(
      /It saves about \$\d+ and takes about .+ longer each way than driving all the way\. This counts an hour of your time as \$20, and fuel as 21 cents a km\. How we compare$/,
    );
    expect(within(await card("Transit all the way")).getByText("Suggested")).toBeTruthy();
    expect(screen.getAllByText("Suggested")).toHaveLength(1);
    for (const name of ["Park nearby", "Park & ride", "Transit all the way"]) {
      expect(facts(await card(name)).map(([label]) => label)).toEqual(["Total time", "Cost", "Walking", "Parking", "Data"]);
    }
    const [ride, transit, park] = await Promise.all([card("Park & ride"), card("Transit all the way"), card("Park nearby")]);
    expect(facts(ride)[1]![1]).toMatch(/^About \$\dFuel about \$\d, there and backFares \$1\.00 for 1 person$/);
    expect(facts(transit)[1]![1]).toBe("$1.00Fares there and back for 1 person");
    expect(facts(park)[1]![1]).toMatch(/^About \$\d\dFuel about \$13, there and backParking about \$\d+\.\d\d for 3 h \d+ min\. Confirm at the meter$/);
    expect(within(park).getByText("Fastest")).toBeTruthy();
    expect(within(transit).getByText("Cheapest")).toBeTruthy();
    expect(within(ride).queryByText("Cheapest")).toBeNull(); // the same fare, but it needs fuel
    expect(ride.textContent).toMatch(/Drive \d+ min and leave your car at .+, then 2 trainsOr park at .+, then 2 trains: 1 h \d+ min/);
    expect(container.textContent).toContain("Drive times don’t include traffic");
    expect((await screen.findByTestId("map")).textContent).toMatch(/Park nearby: .+\|Park & ride: /);
    await accessible(container);
  });

  it("counts a fare and the time for each person, but parking and fuel once", async () => {
    const from = start();
    const { unmount } = open(trip(from));
    expect(await answered()).toMatch(/^Take public transport\./);
    const alone = facts(await card("Park nearby"));
    unmount();
    const { container } = open(trip({ ...from, people: 4 }));
    expect(await answered()).toMatch(/^Drive and park nearby\..+This counts an hour of each person’s time as \$20,/);
    expect(facts(await card("Transit all the way"))[1]![1]).toBe("$4.00Fares there and back for 4 people");
    expect(facts(await card("Park & ride"))[1]![1]).toMatch(/there and backFares \$4\.00 for 4 people$/);
    expect(facts(await card("Park nearby"))).toEqual(alone);
    expect(container.querySelector(".trip-head")!.textContent).toContain("(3 hours), 4 people");
    // The details keep the number, and so does the form.
    const user = userEvent.setup();
    await user.click(screen.getByRole("link", { name: /^Transit details/ }));
    expect(await screen.findByText(/so \$4\.00 there and back for 4 people\./)).toBeTruthy();
    expect(screen.getByText(/^Children under 5 travel free\./)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Change trip" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "People" }), "2 people");
    await user.click(screen.getByRole("button", { name: "Update" }));
    expect(await screen.findByText(/so \$2\.00 there and back for 2 people\./)).toBeTruthy();
    expect(new URLSearchParams(window.location.hash.split("?")[1]).get("people")).toBe("2");
  });

  it("stays light on the volunteer trip planner", async () => {
    open(trip(start()));
    await answered();
    expect(network.asked).toHaveLength(4);
  });

  it("says beside each driving time that it is without traffic, and leads to a map that knows the traffic", async () => {
    const from = start();
    open(trip(from));
    await answered();
    const [park, ride, transit] = await Promise.all([card("Park nearby"), card("Park & ride"), card("Transit all the way")]);
    expect(facts(park)[0]![1]).toMatch(/Leave by \d+:\d\d am if there is no traffic$/);
    expect(facts(ride)[0]![1]).toMatch(/if there is no traffic$/);
    expect(facts(transit)[0]![1]).toMatch(/Leave by \d+:\d\d am$/);
    const link = new URL(within(park).getByRole("link", { name: "Check traffic in Google Maps" }).getAttribute("href")!);
    expect(link.searchParams.get("origin")).toMatch(/^-\d+\.\d{1,3},\d+\.\d{1,3}$/); // rounded, as everywhere else
  });

  it("suggests driving when that saves enough time, and says so on the card", async () => {
    network.drive = 8;
    const { container } = open(trip({ ...start(), stay: 60 }));
    expect(await answered("Drive and park nearby.")).toMatch(/It is about .+ quicker each way than public transport, and costs about \$\d+ more\./);
    expect(within(await card("Park nearby")).getByText("Suggested")).toBeTruthy();
    await accessible(container);
  });

  it("offers a street that may be free when nothing charges, and does not call it cheapest", async () => {
    // Sunday morning, when most meters are off.
    const { container } = open(trip({ ...start(), date: "2027-01-03", stay: 720 }));
    await waitFor(async () => expect(facts(await card("Park nearby"))[1]![1]).toBe("From $13Fuel about $13, there and backParking may be free: the meters do not charge then. Check the signs"));
    const park = await card("Park nearby");
    expect(facts(park)[3]![1]).toBe("UnknownNo forecast when meters are off");
    expect(facts(park)[4]![1]).toContain("Location only");
    expect(await answered()).toMatch(/^Drive and park nearby, if the signs say it is free\.It is about .+ quicker each way than public transport, and costs at least \$12 more\./);
    expect(within(park).queryByText("Cheapest")).toBeNull();
    await accessible(container);
  });

  it("warns before a late trip back, and not before others", async () => {
    const { unmount } = open(trip({ ...start(), stay: 780 }));
    expect(await screen.findByText(/^You leave late, when few services run\./)).toBeTruthy();
    unmount();
    open(trip(start()));
    await answered();
    expect(screen.queryByText(/^You leave late/)).toBeNull();
  });

  it("compares the other two where there is no parking data", async () => {
    open(trip({ name: "Southport", to: [-27.967, 153.414], from: start().from }));
    await screen.findByText(/^We don't know enough about parking there to say if you should drive\. Of the other options, public transport is the quickest, and no other option is cheaper\.$/);
    const park = await card("Park nearby");
    expect(park.textContent).toContain("We have no parking data here yet.");
    expect(facts(park).map(([, value]) => value)).toEqual(["30 min driveParking and walking not included", "Unknown", "Unknown", "Unknown", "No data"]);
    // Driving may well be faster, so nothing else may claim to be.
    expect(screen.queryByText(/^(Fastest|Cheapest|Suggested)$/)).toBeNull();
  });

  it("still shows parking when the trip planner is down, and can try again", async () => {
    network.planner = "down";
    open(trip(start()));
    const again = await screen.findByRole("button", { name: "Try again" });
    const park = await card("Park nearby");
    expect(facts(park)[0]![1]).toBe("Trip times are unavailable right now.");
    expect(facts(park)[1]![1]).toMatch(/^About \$\d+\.\d\dFuel not included/);
    expect((await card("Transit all the way")).textContent).toContain("Trip times are unavailable right now.");
    network.planner = "ok";
    await userEvent.setup().click(again);
    await answered();
  });

  it("suggests a later time when it is too late to leave, and not an option you may have missed", async () => {
    // It is 11 am on 24 December in these tests, and the ride planned here left hours ago.
    open(trip({ date: "2026-12-24", arrive: 690, ...start() }));
    expect(await screen.findByText(/^Some options needed an earlier start/)).toBeTruthy();
    expect((await card("Park nearby")).textContent).toMatch(/Leave by 10:\d\d am, which has passed/);
    expect(screen.queryByText("Suggested")).toBeNull();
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
    expect(await answered("Drive and park nearby.")).toContain("We found no public transport that arrives in time.");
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
    expect(container.textContent).toContain("$0.50 each way for each person, so $1.00 there and back for 1 person.");
    expect(container.textContent).toMatch(/Fuel for the drive to the car park is about \$\d more, there and back\./);
    await accessible(container);
    await userEvent.setup().click(screen.getByRole("link", { name: "Compare all options" }));
    expect(await screen.findByRole("heading", { name: "Getting to South Bank" })).toBeTruthy();
  });

  it("shows both car parks, and plans the whole trip for the one you choose", async () => {
    const { container } = open(trip(start()).replace("compare?", "compare/ride?"));
    const choice = await screen.findByRole("group", { name: "Where to leave your car" });
    const [first, second] = within(choice).getAllByRole("button");
    const lotOf = (button: HTMLElement) => /^\d(.+park 'n' ride)Drive \d+ min, then 2 trains: 1 h \d+ min/.exec(button.textContent!)![1]!;
    const pressed = () => [first, second].map((button) => button!.getAttribute("aria-pressed"));
    expect(pressed()).toEqual(["true", "false"]);
    expect(screen.getByRole("link", { name: `Directions to ${lotOf(first!)}` })).toBeTruthy();
    await userEvent.setup().click(second!);
    expect(pressed()).toEqual(["false", "true"]);
    expect(screen.getByText(`Drive to ${lotOf(second!)}`)).toBeTruthy();
    expect(screen.getByRole("link", { name: `Directions to ${lotOf(second!)}` })).toBeTruthy();
    // The way back is to that car park, and is only asked for once it is chosen.
    const back = screen.getByRole("region", { name: "The way back" });
    expect(await within(back).findByText(/^Leave at/)).toBeTruthy();
    const asked = network.asked.filter((url) => url.searchParams.get("arriveBy") === "false" && url.pathname.endsWith("plan"));
    expect(new Set(asked.map((url) => url.searchParams.get("toPlace"))).size).toBe(asked.length);
    expect(asked).toHaveLength(2);
    await accessible(container);
  });

  it("lists every step of the public transport trip", async () => {
    const { container } = open(trip(start()).replace("compare?", "compare/transit?"));
    expect(await screen.findByText("Train towards Ipswich")).toBeTruthy();
    expect(screen.getByText("Arrive at South Bank")).toBeTruthy();
    await accessible(container);
  });

  it("shows the way back, and later trips in case you miss it", async () => {
    const { container } = open(trip(start()).replace("compare?", "compare/transit?"));
    const back = await screen.findByRole("region", { name: "The way back" });
    expect((await within(back).findByText(/^Leave at/)).textContent).toMatch(/^Leave at 12:\d\d pm, arrive at 1:\d\d pm\.$/);
    expect(back.textContent).toContain("Your stay ends at 12:30 pm.");
    expect(within(back).getByText("Arrive at Kallangur")).toBeTruthy();
    expect(within(back).getByText(/^If you miss it, later ones leave at/)).toBeTruthy();
    const asked = network.asked.filter((url) => url.searchParams.get("time") === "2027-01-13T02:30:00.000Z");
    expect(asked.map((url) => url.searchParams.get("arriveBy"))).toEqual(["false"]);
    expect(network.asked).toHaveLength(5);
    await accessible(container);
  });

  it("goes back to the car, and then drives home", async () => {
    open(trip(start()).replace("compare?", "compare/ride?"));
    const back = await screen.findByRole("region", { name: "The way back" });
    await within(back).findByText(/^Leave at/);
    const steps = within(back).getAllByRole("listitem").map((step) => step.textContent!);
    expect(steps.at(-2)).toMatch(/Drive to KallangurWithout traffic · \d+ min$/);
    expect(steps.at(-1)).toMatch(/Arrive at Kallangur$/);
  });

  it("warns when nothing runs for hours, or at all", async () => {
    network.wait = 494;
    const { unmount } = open(trip({ ...start(), stay: 750 }).replace("compare?", "compare/transit?"));
    const back = await screen.findByRole("region", { name: "The way back" });
    expect(await within(back).findByText("We found no way back until 6:14 am the next day.")).toBeTruthy();
    expect(back.textContent).toContain("That is 8 h 14 min after your stay ends at 10 pm. We count walks of up to 20 min, so a service may still take you part of the way.");
    unmount();
    network.wait = null;
    open(trip(start()).replace("compare?", "compare/transit?"));
    expect(await screen.findByText("We found no way back to Kallangur after 12:30 pm.")).toBeTruthy();
  });

  it("shows only parking when a link has no starting point", async () => {
    open(trip().replace("compare?", "compare/transit?"));
    expect(await screen.findByRole("heading", { name: "Parking near South Bank" })).toBeTruthy();
    expect(network.asked).toHaveLength(0);
  });
});
