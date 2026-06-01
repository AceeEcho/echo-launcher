// Main-process data fetchers. These run in Node (Electron main), so they are not
// subject to the renderer's CORS / CSP — the renderer reaches them through the
// typed bridge (window.dashboardAPI.getWeather / getVlr → ipcRenderer.invoke).
//
// Sources (free, no API key):
//   - Open-Meteo            (weather forecast + geocoding)
//   - ip-api.com            (public-IP geolocation for "auto" weather location)
//   - vlrggapi.vercel.app   (unofficial VLR.gg API for live/upcoming matches)
import type { WeatherData, WeatherDay, VlrData, VlrMatch } from './types';

const AMARILLO = { lat: 35.222, lon: -101.8313, name: 'Amarillo, TX' };

// fetch with a hard timeout so a hung request can't wedge the IPC call.
async function getJSON(url: string, timeoutMs = 9000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'EchoLauncher/1.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

interface ResolvedLocation { lat: number; lon: number; name: string; }

async function resolveLocation(query?: string): Promise<ResolvedLocation> {
  const q = (query || '').trim();
  if (q) {
    // Explicit location → geocode it.
    try {
      const j = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`);
      const r = j?.results?.[0];
      if (r) {
        const region = r.admin1 ? `, ${r.admin1}` : (r.country_code ? `, ${r.country_code}` : '');
        return { lat: r.latitude, lon: r.longitude, name: `${r.name}${region}` };
      }
    } catch { /* fall through to IP / default */ }
  }
  // Auto: locate by the machine's public IP.
  try {
    const j = await getJSON('http://ip-api.com/json/?fields=status,city,regionName,lat,lon');
    if (j?.status === 'success' && typeof j.lat === 'number') {
      const region = j.regionName ? `, ${j.regionName}` : '';
      return { lat: j.lat, lon: j.lon, name: `${j.city || 'Current location'}${region}` };
    }
  } catch { /* fall through to default */ }
  return AMARILLO;
}

export async function fetchWeather(query?: string): Promise<WeatherData> {
  const loc = await resolveLocation(query);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
    `&current=temperature_2m,weather_code,is_day,relative_humidity_2m` +
    `&daily=temperature_2m_max,temperature_2m_min,weather_code` +
    `&temperature_unit=fahrenheit&timezone=auto&forecast_days=5`;
  const j = await getJSON(url);
  const times: string[] = j?.daily?.time ?? [];
  const days: WeatherDay[] = times.map((date, i) => ({
    date,
    hiF: Math.round(j.daily.temperature_2m_max[i]),
    loF: Math.round(j.daily.temperature_2m_min[i]),
    code: j.daily.weather_code[i],
  }));
  return {
    location: loc.name,
    tempF: Math.round(j?.current?.temperature_2m ?? 0),
    code: j?.current?.weather_code ?? 0,
    isDay: !!j?.current?.is_day,
    humidity: j?.current?.relative_humidity_2m ?? 0,
    hiF: days[0]?.hiF ?? 0,
    loF: days[0]?.loF ?? 0,
    days,
    updatedAt: Date.now(),
  };
}

function mapSegment(s: any): VlrMatch {
  return {
    team1: s?.team1 ?? 'TBD',
    team2: s?.team2 ?? 'TBD',
    score1: String(s?.score1 ?? ''),
    score2: String(s?.score2 ?? ''),
    event: s?.match_event ?? '',
    series: s?.match_series ?? '',
    map: s?.current_map && s.current_map !== 'Unknown' ? s.current_map : '',
    eta: s?.time_until_match ?? '',
  };
}

export async function fetchVlr(): Promise<VlrData> {
  let live: VlrMatch[] = [];
  let upcoming: VlrMatch[] = [];
  try {
    const j = await getJSON('https://vlrggapi.vercel.app/match?q=live_score');
    live = (j?.data?.segments ?? []).map(mapSegment);
  } catch { /* leave live empty */ }
  // Only spend a second request when nothing is live (keeps the common path cheap).
  if (live.length === 0) {
    try {
      const j = await getJSON('https://vlrggapi.vercel.app/match?q=upcoming');
      upcoming = (j?.data?.segments ?? []).map(mapSegment).slice(0, 8);
    } catch { /* leave upcoming empty */ }
  }
  return { live, upcoming, updatedAt: Date.now() };
}
