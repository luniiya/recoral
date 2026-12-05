// Imported first by main.tsx so its mark fires as soon as the bundle starts
// evaluating, before any other module's top-level code runs.
import { startupMark } from "$lib/startupMark";
startupMark("bundle-start");
