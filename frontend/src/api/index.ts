import type { TraceCrewApi } from "./client";
import { DATA_MODE } from "./config";
import { DemoApi } from "./demo/demo-api";
import { EngineApi } from "./engine-api";

export const api: TraceCrewApi = DATA_MODE === "api" ? new EngineApi() : new DemoApi();

export * from "./schemas";
export { ApiError, type LiveStatus } from "./client";
export { API_BASE_URL } from "./config";
