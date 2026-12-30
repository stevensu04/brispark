import { Moon, Sun } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { BRAND } from "./config/brand.ts";
import { BRISPULSE } from "./domain/brispulse.ts";
import { useRoute } from "./lib/router.ts";
import { useTheme } from "./lib/theme.ts";
import { OPTIONS, readTrip, type Option, type Trip, type TripFrom } from "./lib/trip.ts";
import { About } from "./views/About.tsx";
import { Compare } from "./views/Compare.tsx";
import { RideDetails, TransitDetails } from "./views/Details.tsx";
import { Home } from "./views/Home.tsx";
import { Results, type Seen } from "./views/Results.tsx";

type Page = "home" | "about" | "broken" | "compare" | Option;

const TITLES: Record<"compare" | Option, string> = {
  compare: "Getting to",
  park: "Parking near",
  ride: "Park & ride to",
  transit: "Public transport to",
};

function pageOf(path: string, trip: Trip | null): Page {
  if (path === "/") return "home";
  if (path === "/about") return "about";
  const option = OPTIONS.find((name) => path === `/compare/${name}`);
  if (!trip || (path !== "/compare" && !option)) return "broken";
  // Without a starting point there is only parking to show.
  return trip.from ? (option ?? "compare") : "park";
}

export function App() {
  const { path, query } = useRoute();
  const [theme, toggleTheme] = useTheme();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const seen = useRef<Seen | null>(null);

  // Links are remembered by the page as one object, so its requests run once for each trip.
  const trip = useMemo(() => readTrip(query), [query]);
  const page = pageOf(path, trip);
  const title = page === "about" ? "About the data" : page === "home" || page === "broken" ? null : `${TITLES[page]} ${trip!.name}`;

  useEffect(() => {
    document.title = title ? `${title} · ${BRAND.name}` : BRAND.name;
    // A page change here is not a page load, so the focus is moved by hand for keyboard
    // and screen reader users. The very first page keeps the browser's own focus.
    if (first.current) first.current = false;
    else {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    }
  }, [path, query, title]);

  return (
    <div className="shell">
      <a className="skip-link" href="#main" onClick={(event) => (event.preventDefault(), main.current?.focus())}>
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="#/">
          <img src="./favicon.svg" alt="" width={32} height={32} />
          {BRAND.name}
        </a>
        <div className="topbar-end">
          <a className="nav-link" href="#/about" aria-current={path === "/about" ? "page" : undefined}>
            About the data
          </a>
          <button type="button" className="icon-button" onClick={toggleTheme} aria-label={theme === "dark" ? "Use light colours" : "Use dark colours"}>
            {theme === "dark" ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </button>
        </div>
      </header>
      <main ref={main} id="main" className="main" tabIndex={-1}>
        {page === "about" ? (
          <About />
        ) : page === "park" ? (
          <Results key={query} trip={trip!} theme={theme} seen={seen} />
        ) : page === "compare" ? (
          <Compare key={query} trip={trip as TripFrom} theme={theme} />
        ) : page === "ride" ? (
          <RideDetails key={query} trip={trip as TripFrom} theme={theme} />
        ) : page === "transit" ? (
          <TransitDetails key={query} trip={trip as TripFrom} />
        ) : (
          <Home brokenLink={page === "broken"} />
        )}
      </main>
      <footer className="footer small secondary">
        <p>
          Street parking data: <a href="https://data.brisbane.qld.gov.au/">Brisbane City Council</a> (CC BY 4.0). Places and
          map: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Trip times:{" "}
          <a href="https://transitous.org/sources/">Transitous and its sources</a>.
        </p>
        <p>
          Already on your way? <a href={BRISPULSE}>BrisPulse</a>, our companion site, shows where buses, trains, ferries and trams are right now.
        </p>
        <p>
          {BRAND.name} is independent, and not affiliated with the council, Translink or UQ. Source code and contact:{" "}
          <a href={BRAND.source}>GitHub</a>.
        </p>
      </footer>
    </div>
  );
}
