/** The day to dress for: a forecast from Open-Meteo, through the local server, or set by hand. */
import { getJson } from "./api.js";
import { emit } from "./events.js";
import { state } from "./state.js";

const FRESH_MS = 30 * 60 * 1000;

/** WMO weather codes, each entry covering everything up to its number: [code, words, icon]. */
const SKY = [
  [0, "Clear", "sun"],
  [1, "Mostly clear", "sun-dim"],
  [2, "Partly cloudy", "cloud-sun"],
  [3, "Cloudy", "cloud"],
  [48, "Fog", "cloud-fog"],
  [57, "Drizzle", "cloud-rain"],
  [67, "Rain", "cloud-rain"],
  [77, "Snow", "cloud-snow"],
  [82, "Showers", "cloud-rain"],
  [86, "Snow showers", "cloud-snow"],
  [99, "Thunderstorms", "cloud-lightning"],
];

let days = null; // { today, tomorrow }, once loaded
let loadedAt = 0;
let failed = false;

export const forecastFailed = () => failed;

/** Sums up the hours of one date that someone is likely to be out. */
function summarise(hourly, date, fromHour, toHour) {
  const hours = hourly.time.flatMap((time, i) => {
    const hour = Number(String(time).slice(11, 13));
    return String(time).startsWith(date) && hour >= fromHour && hour <= toHour ? [i] : [];
  });
  const values = (name) =>
    hours.map((i) => hourly[name] && hourly[name][i]).filter((v) => typeof v === "number");
  const feels = values("apparent_temperature");
  const temperatures = values("temperature_2m");
  if (!feels.length || !temperatures.length) return null;
  const rain = Math.max(0, ...values("precipitation_probability"));
  const codes = values("weather_code").sort((a, b) => a - b);
  // On a rainy day show the worst of it, otherwise what most of the day is like.
  const code = codes.length ? codes[rain >= 50 ? codes.length - 1 : Math.floor(codes.length / 2)] : 0;
  return {
    feel: Math.max(...feels),
    low: Math.min(...feels),
    high: Math.max(...temperatures),
    uv: Math.max(0, ...values("uv_index")),
    rain,
    code,
  };
}

/** Turns Open-Meteo's answer into today and tomorrow. Null when it isn't what we expect. */
export function readForecast(answer) {
  if (!answer || !answer.current || !answer.hourly || !Array.isArray(answer.hourly.time)) return null;
  const now = String(answer.current.time); // local time in the chosen town
  const tomorrow = String((answer.daily && answer.daily.time && answer.daily.time[1]) || "none");
  const hour = Number(now.slice(11, 13));
  return {
    today: summarise(answer.hourly, now.slice(0, 10), Math.min(20, Math.max(7, hour)), 22), // what is left of it
    tomorrow: summarise(answer.hourly, tomorrow, 7, 22),
  };
}

export async function loadForecast(force = false) {
  if (!state.place) {
    days = null;
    return;
  }
  if (!force && Date.now() - loadedAt < FRESH_MS) return;
  loadedAt = Date.now();
  try {
    const { lat, lon } = state.place;
    days = readForecast(await getJson(`api/weather?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`));
    failed = !days;
  } catch {
    failed = true;
    loadedAt = 0; // try again next time
  }
  emit("refresh");
}

export function forgetForecast() {
  days = null;
}

/** The forecast for the chosen day, or null when the day is set by hand or not loaded yet. */
export const forecast = () => (state.when !== "own" && state.place && days ? days[state.when] : null);

/** The day in the shape the rules expect. */
export function chosenDay() {
  const me = { ...state.me, cover: state.me.cover === "yes" };
  const weather = forecast() || { feel: state.own_t, low: null, uv: 0, rain: state.own_r ? 80 : 0 };
  return { ...weather, occ: state.occ, me };
}

export const describeSky = (code) => SKY.find(([upTo]) => code <= upTo) || SKY[3];
