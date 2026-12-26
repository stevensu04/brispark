import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// The worker must be a file the bundler knows about, or the map stays blank once built.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useRef, useState } from "react";
import type { Point } from "../domain/geo.ts";
import { BASEMAP_URL, recolourBasemap } from "../lib/basemap.ts";
import type { Theme } from "../lib/theme.ts";

setWorkerUrl(workerUrl);

export interface Pin {
  label: string;
  text: string;
  point: Point;
  /** The id of the card this pin belongs to. */
  card?: string;
}

const lngLat = ([lat, lon]: Point): [number, number] => [lon, lat];

interface Props {
  to: Point;
  name: string;
  pins: Pin[];
  theme: Theme;
  from?: { name: string; point: Point };
}

export default function TripMap({ to, name, pins, theme, from }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const credit = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const moved = useRef(false);
  const fit = useRef(() => {});
  const pinKey = pins.map((pin) => `${pin.text}${pin.point}`).join();

  useEffect(() => {
    if (!container.current) return;
    // Under the map rather than on it, where it would cover pins on a phone. OpenStreetMap
    // allows that, and asks that a credit on the map stays open for its first five seconds.
    const credits = new AttributionControl({ compact: false });
    try {
      const made = new MapLibreMap({
        container: container.current,
        style: BASEMAP_URL[theme],
        transformStyle: (_previous, next) => recolourBasemap(next, theme),
        center: lngLat(to),
        zoom: 14,
        // On a phone, one finger scrolls the page and two fingers move the map.
        cooperativeGestures: true,
        attributionControl: false,
      });
      credit.current?.append(credits.onAdd(made));
      made.addControl(new NavigationControl({ showCompass: false }), "top-right");
      // Turning a phone changes the map's shape, so the pins are fitted again, unless the
      // person has already moved the map to look at something.
      const own = (event: { originalEvent?: unknown }) => {
        if (event.originalEvent) moved.current = true;
      };
      made.on("dragstart", own);
      made.on("zoomstart", own);
      made.on("resize", () => {
        if (!moved.current) fit.current();
      });
      made.on("error", (event) => console.error("map:", event.error?.message ?? event));
      map.current = made;
    } catch {
      // No WebGL. The list says everything the map does.
      setFailed(true);
    }
    return () => {
      if (map.current) credits.onRemove();
      map.current?.remove();
      map.current = null;
    };
    // The map is made once; the theme and pins are handled below.
  }, []);

  const shownTheme = useRef(theme);
  useEffect(() => {
    if (theme === shownTheme.current) return;
    shownTheme.current = theme;
    map.current?.setStyle(BASEMAP_URL[theme], { transformStyle: (_previous, next) => recolourBasemap(next, theme) });
  }, [theme]);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    const place = document.createElement("div");
    place.className = "pin-destination";
    place.title = name;
    const markers = [new Marker({ element: place }).setLngLat(lngLat(to)).addTo(current)];
    const bounds = new LngLatBounds(lngLat(to), lngLat(to));
    if (from) {
      const start = document.createElement("div");
      start.className = "pin-start";
      start.title = `From ${from.name}`;
      markers.push(new Marker({ element: start }).setLngLat(lngLat(from.point)).addTo(current));
      bounds.extend(lngLat(from.point));
    }
    for (const [i, pin] of pins.entries()) {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "pin";
      element.textContent = pin.text;
      // Where pins overlap, the first in the list is the one to see.
      element.style.zIndex = String(pins.length - i);
      element.addEventListener("click", () => {
        const card = document.getElementById(pin.card ?? "");
        card?.scrollIntoView({ block: "center" });
        card?.focus({ preventScroll: true });
      });
      const marker = new Marker({ element }).setLngLat(lngLat(pin.point)).addTo(current);
      // Set last: the map library writes its own generic label when a marker is added.
      element.setAttribute("aria-label", pin.label);
      markers.push(marker);
      bounds.extend(lngLat(pin.point));
    }
    // Room for a pin's own size, and on the right for the zoom buttons, without using up a
    // short map on a phone.
    const padding = { top: 28, bottom: 28, left: 28, right: 56 };
    fit.current = () => current.fitBounds(bounds, { padding, maxZoom: 16, animate: false });
    moved.current = false;
    fit.current();
    return () => markers.forEach((marker) => marker.remove());
  }, [pinKey, name, from?.point.join()]);

  if (failed) return <p className="map-missing small secondary">The map cannot be shown in this browser.</p>;
  return (
    <div className="map">
      <div ref={container} className="map-view" role="region" aria-label={`Map of ${from ? "your trip to" : "parking near"} ${name}`} />
      <div ref={credit} className="map-credit" />
    </div>
  );
}
