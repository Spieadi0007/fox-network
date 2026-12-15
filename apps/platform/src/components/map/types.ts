export type MapPin = {
  id: string;
  lat: number | null;
  lng: number | null;
  /** The site behind the pin; used to look up coordinates it doesn't have yet. */
  locationId?: string | null;
  color: string;
  /** Radius in pixels; jobs are drawn bigger than plain sites. */
  size?: number;
  title: string;
  lines?: string[];
  href?: string;
  hrefLabel?: string;
  navigate?: string | null;
};
