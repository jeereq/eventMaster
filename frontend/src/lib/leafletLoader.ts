const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';

let leafletPromise: Promise<any> | null = null;

/**
 * Fond de carte utilisé par toutes les cartes Leaflet de l'application.
 *
 * Les tuiles CARTO (basemaps.cartocdn.com) exigent désormais une clé API et
 * renvoient sinon une mosaïque « API KEY REQUIRED ». Par défaut on utilise donc
 * les tuiles OpenStreetMap standard, sans clé ; le thème sombre est obtenu par
 * un filtre CSS (`.em-tiles-dark` dans globals.css).
 *
 * Pour brancher un fournisseur avec clé (CARTO, MapTiler, Stadia…), définir
 * NEXT_PUBLIC_MAP_TILES_LIGHT et NEXT_PUBLIC_MAP_TILES_DARK (URL de tuiles
 * Leaflet avec {z}/{x}/{y}) et éventuellement NEXT_PUBLIC_MAP_TILES_ATTRIBUTION.
 */
const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export interface LeafletBasemapSpec {
  url: string;
  attribution: string;
  maxZoom: number;
  className: string;
}

export function leafletBasemap(theme: 'light' | 'dark'): LeafletBasemapSpec {
  const custom =
    theme === 'dark'
      ? process.env.NEXT_PUBLIC_MAP_TILES_DARK?.trim()
      : process.env.NEXT_PUBLIC_MAP_TILES_LIGHT?.trim();
  if (custom) {
    return {
      url: custom,
      attribution: process.env.NEXT_PUBLIC_MAP_TILES_ATTRIBUTION?.trim() || OSM_ATTRIBUTION,
      maxZoom: 19,
      className: '',
    };
  }
  return {
    url: OSM_TILES,
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
    className: theme === 'dark' ? 'em-tiles-dark' : '',
  };
}

/** Ajoute le fond de carte à `map` et renvoie la couche (pour pouvoir la retirer). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function addLeafletBasemap(L: any, map: any, theme: 'light' | 'dark' = documentMapTheme()) {
  const spec = leafletBasemap(theme);
  return L.tileLayer(spec.url, {
    attribution: spec.attribution,
    maxZoom: spec.maxZoom,
    className: spec.className,
  }).addTo(map);
}

export function documentMapTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function loadLeaflet(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Leaflet is browser-only'));
  }
  const existing = (window as any).L;
  if (existing) return Promise.resolve(existing);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => {
      const L = (window as any).L;
      if (!L) {
        leafletPromise = null;
        reject(new Error('Leaflet introuvable'));
        return;
      }
      try {
        delete L.Icon.Default.prototype._getIconUrl;
        L.Icon.Default.mergeOptions({
          iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
          iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
          shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
        });
      } catch {
        /* ignore */
      }
      resolve(L);
    };
    script.onerror = () => {
      leafletPromise = null;
      reject(new Error('Impossible de charger la carte'));
    };
    document.body.appendChild(script);
  });

  return leafletPromise;
}

export interface GeoPlace {
  lat: number;
  lng: number;
  label: string;
}

function readPlace(item: { lat?: string; lon?: string; display_name?: string }): GeoPlace | null {
  const lat = parseFloat(String(item.lat || ''));
  const lng = parseFloat(String(item.lon || ''));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, label: item.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}` };
}

export async function searchPlaces(
  query: string,
  limit = 5,
  options?: { viewbox?: string; bounded?: boolean },
): Promise<GeoPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({
    format: 'json',
    addressdetails: '1',
    limit: String(limit),
    q,
  });
  if (options?.viewbox) {
    params.set('viewbox', options.viewbox);
    if (options.bounded !== false) params.set('bounded', '1');
  }
  const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  const places: GeoPlace[] = [];
  for (const item of data) {
    const place = readPlace(item);
    if (place) places.push(place);
  }
  return places;
}

export async function geocodeLocation(query: string): Promise<{ lat: number; lng: number } | null> {
  const [place] = await searchPlaces(query, 1);
  return place ? { lat: place.lat, lng: place.lng } : null;
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data?.display_name === 'string' ? data.display_name : null;
}
