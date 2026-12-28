import { DataTag, EaseLabel } from "../components/Labels.tsx";
import { BRAND } from "../config/brand.ts";
import { BRISPULSE } from "../domain/brispulse.ts";
import { FUEL_PER_KM, HOUR_WORTH } from "../domain/options.ts";
import { CHANGE_MINUTES, FARE_SOURCE } from "../domain/journey.ts";

export function About() {
  return (
    <div className="stack measure prose">
      <h1>About the data</h1>
      <p>{BRAND.name} helps you decide before you drive. It does not know which spaces are empty right now.</p>

      <h2>Where the numbers come from</h2>
      <dl>
        <dt>
          <DataTag kind="Forecast" />
        </dt>
        <dd>
          Brisbane City Council&rsquo;s own model of how busy each paid zone usually is, hour by hour. It covers paid street
          parking in inner Brisbane. Prices, limits and hours come from the council&rsquo;s parking meter list.
        </dd>
        <dt>
          <DataTag kind="Checked" />
        </dt>
        <dd>Prices copied by hand from an official page, with the date we checked. After 90 days we say they may be out of date.</dd>
        <dt>
          <DataTag kind="Location only" />
        </dt>
        <dd>
          Park &amp; ride sites from OpenStreetMap, and streets whose meters do not charge during your stay. We know where they are, and
          sometimes how many spaces they have, but not how full they get.
        </dd>
        <dt>
          <DataTag kind="Timetable" />
        </dt>
        <dd>
          Translink&rsquo;s published timetable, through the trip planner <a href="https://transitous.org/">Transitous</a>. It does not
          include delays or cancellations: for those, we link to <a href={BRISPULSE}>BrisPulse</a>, our companion site.
        </dd>
        <dt>
          <DataTag kind="No data" />
        </dt>
        <dd>We know nothing about parking there, and we say so instead of guessing.</dd>
      </dl>

      <h2>How the options are compared</h2>
      <ul>
        <li>
          <strong>Park nearby</strong> is the street where parking is usually easiest, or a car park whose prices we checked if that costs
          less. Its details may list cheaper streets that are harder to park on. If no street has a price, it is the closest one that may be
          free.
        </li>
        <li>
          <strong>Park &amp; ride</strong> looks only at sites in the first half of your drive. Without that rule, the quickest answer is
          always to drive nearly all the way. We check timetables for the two most promising sites, and put first the one that is better overall, counting
          time, fuel and changes. The details show both.
        </li>
        <li>
          <strong>Transit all the way</strong> includes walking, waiting and changing.
        </li>
        <li>
          When we choose between services or car parks, each change counts as {CHANGE_MINUTES} minutes longer, because you might miss the next
          service. The times we show do not include that.
        </li>
        <li>
          Times are door to door, and drives are timed on empty roads. In traffic, leave earlier than the time we give. Both ways of driving allow 5 minutes to park. At UQ, where the walk depends on your zone, we allow 10
          minutes for it.
        </li>
        <li>
          Fares are Translink&rsquo;s <a href={FARE_SOURCE}>50 cents a trip</a> for each person, there and back. Children under 5 travel
          free. Children aged 5 to 14 travel free on weekends with an orange child go card, but we count their fares every day. The airport train has its own, higher
          fare, so we show no total for it.
        </li>
        <li>
          Fuel is our estimate: {Math.round(FUEL_PER_KM * 100)} cents a km, there and back. That is{" "}
          <a href="https://www.abs.gov.au/statistics/industry/tourism-and-transport/survey-motor-vehicle-use-australia/latest-release">
            the average Australian car
          </a>{" "}
          at about $1.90 a litre. A small or electric car costs less. Tolls and the cost of owning a car are not included.
        </li>
        <li>
          <strong>Our suggestion</strong> is the option that costs least, there and back, when time counts too, at ${HOUR_WORTH} an hour for each person. That is about
          40% of average full-time pay, <a href="https://www.atap.gov.au/parameter-values/road-transport/3-travel-time">as transport planners count it</a>.
          Fares and time grow with the number of people. Parking and fuel do not, because we expect everyone to share one car. If heavy traffic, with the drive taking half as long again, would change the answer, we say so.
        </li>
        <li>We make no suggestion when a time or price is missing, or when it is too late to leave for one of the options.</li>
      </ul>

      <h2>How hard it is to park</h2>
      <p>
        The council rates each hour from 1 (low occupancy) to 5 (high). It does not define the steps between, so these groups
        are our own:
      </p>
      <ul className="plain">
        <li>
          <EaseLabel ease="easy" /> 1 or 2
        </li>
        <li>
          <EaseLabel ease="tight" /> 3
        </li>
        <li>
          <EaseLabel ease="hard" /> 4 or 5
        </li>
      </ul>

      <h2>What we leave out</h2>
      <ul>
        <li>Zones where parking is banned for any part of the time you would be parked, such as an afternoon clearway.</li>
        <li>Zones with a time limit shorter than your stay plus the walk there and back.</li>
        <li>Zones whose signs or prices we could not fully understand.</li>
        <li>All forecasts and street prices on public holidays, because the council does not say what applies.</li>
      </ul>

      <h2>Estimates</h2>
      <ul>
        <li>
          Walking time is the straight-line distance plus 30%, at 80 metres a minute. Trips over the river go by way of a bridge
          you can walk on. Hills and railway lines are not counted, so some walks take a few minutes longer. We list parking up to about 13 minutes away.
        </li>
        <li>
          &ldquo;Stay for&rdquo; means time at your destination. We add the walk there and back, so 3 hours at a place 11 minutes away
          needs 3 h 22 min of parking.
        </li>
        <li>Prices count only the hours a meter charges, up to any daily cap. Card or app fees are not included.</li>
        <li>
          A street &ldquo;may be free&rdquo; when the council&rsquo;s list shows no charge at any time in your stay. The list does not have
          every rule on the signs, so the signs decide.
        </li>
        <li>The forecast is for the hour you park.</li>
      </ul>

      <h2>Privacy</h2>
      <p>
        There are no accounts and no tracking. What you type in the place box goes to{" "}
        <a href="https://transitous.org/">Transitous</a>, a free service run by volunteers, and the map comes from{" "}
        <a href="https://openfreemap.org/">OpenFreeMap</a>. Your trip stays in the page address, after the #, which browsers do
        not send to our host. A link you share includes your starting point.
      </p>
      <p>
        When you compare options, your starting point, destination and time go to <a href="https://transitous.org/api/">Transitous</a> to
        work out routes. The starting point is rounded to about 100 metres first. Your browser shares your location only if you press
        &ldquo;Use my location&rdquo;. The traffic link gives Google Maps your destination and the same rounded starting point, but only if you
        press it.
      </p>
      <p>
        If you leave within the hour, the page sends BrisPulse one empty request, so it is awake when you need it. It says nothing about
        your trip. A BrisPulse link names only the route.
      </p>

      <h2>Sources and licences</h2>
      <ul>
        <li>
          <a href="https://data.brisbane.qld.gov.au/explore/dataset/parking-occupancy-forecasting">Parking occupancy forecasting</a> and{" "}
          <a href="https://data.brisbane.qld.gov.au/explore/dataset/brisbane-parking-meters">parking meters</a>, Brisbane City
          Council, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. We corrected swapped dates and
          combined meters into zones.
        </li>
        <li>
          Trip times: <a href="https://transitous.org/sources/">Transitous and its sources</a>, including Translink&rsquo;s timetable.
        </li>
        <li>
          Places, park &amp; ride sites and map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL.
        </li>
        <li>
          <a href="https://about.uq.edu.au/campuses-facilities/parking-transport-and-maps/parking-zones-rates-and-permits/parking-st-lucia">
            UQ St Lucia
          </a>{" "}
          and <a href="https://toowongvillage.com.au/centre-information/parking">Toowong Village</a> parking pages.
        </li>
      </ul>

      <h2>Contact</h2>
      <p>
        {BRAND.name} is an open-source, non-commercial project. The code is on <a href={BRAND.source}>GitHub</a>, which is also where to reach its maker.
      </p>
    </div>
  );
}
