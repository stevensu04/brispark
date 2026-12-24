import { ArrowUpRight } from "lucide-react";
import { mayBeOutOfDate, siteWalk, type NearbySite } from "../domain/checked.ts";
import { parkedFor } from "../domain/parking.ts";
import { brisbaneNow, sayMoney } from "../lib/time.ts";
import type { Trip } from "../lib/trip.ts";
import { sayParked } from "../lib/words.ts";
import { DataTag } from "./Labels.tsx";
import { directionsLink } from "./StreetCard.tsx";

const shortDate = (date: string) =>
  new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date));

export function CheckedCard({ site, trip }: { site: NearbySite; trip: Trip }) {
  const walk = siteWalk(site);
  const parked = parkedFor(trip.arrive, trip.stay, walk);
  const options = site.options(trip.date, parked.from, parked.minutes);
  const drivers = options?.[0]?.prices.map((price) => price.who) ?? [];
  const old = mayBeOutOfDate(site.checkedOn, brisbaneNow().date);
  return (
    <section className="card" aria-labelledby={site.id}>
      <h2 id={site.id}>{site.name}</h2>
      {!options && <p>Prices for public holidays are not published. Check the signs.</p>}
      {options?.length === 0 && <p>No casual parking here allows a stay this long.</p>}
      {options && options.length > 0 && (
        <table>
          <caption className="sr-only">Cost of this stay at {site.name}</caption>
          <thead>
            <tr>
              <th scope="col">Where</th>
              {drivers.map((who) => (
                <th key={who} scope="col" className="amount">
                  {who}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {options.map((option) => (
              <tr key={option.label}>
                <th scope="row">
                  {option.label}
                  <span className="small secondary">{option.note}</span>
                </th>
                {option.prices.map((price) => (
                  <td key={price.who} className="amount">
                    {sayMoney(price.dollars)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {options && options.length > 0 && walk > 0 && (
        <p className="small secondary">
          Prices are for {sayParked(parked)}, allowing {walk} min to walk each way.
        </p>
      )}
      <p className="small secondary">{site.how} There is no forecast of how full it will be.</p>
      <div className="card-end">
        <DataTag kind="Checked" detail={`${shortDate(site.checkedOn)}${old ? " · may be out of date" : ""}`} />
        <a href={site.source} target="_blank" rel="noreferrer">
          Official prices<span className="sr-only"> for {site.name}</span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
        <a href={directionsLink(site.point)} target="_blank" rel="noreferrer">
          Directions<span className="sr-only"> to {site.name} in Google Maps</span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
