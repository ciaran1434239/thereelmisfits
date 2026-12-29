// The old trending sync used separate title guessing and description scoring.
// Keep the endpoint, but make every import use the same fail-closed pipeline.
export { GET } from "../deep-sync/route";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
