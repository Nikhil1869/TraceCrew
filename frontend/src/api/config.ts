const env = import.meta.env;

/** Production always connects to the bundled engine. Development defaults to sample data. */
export const DATA_MODE: "demo" | "api" = env.PROD || env.VITE_DATA_MODE === "api" ? "api" : "demo";
export const API_BASE_URL = (env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
export const LIVE_TRANSPORT: "sse" | "poll" = env.VITE_LIVE_TRANSPORT === "poll" ? "poll" : "sse";
export const REQUEST_TIMEOUT_MS = 15_000;
export const POLL_INTERVAL_MS = 3_000;
