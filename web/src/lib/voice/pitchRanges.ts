import { state } from "$lib/reactivity";
// The coloured pitch bands drawn behind the Voice tab's pitch graph.
// Editable in Settings > Features, since where "feminine" or "masculine"
// starts differs per person and per goal. Device-local like the toggle.
//
// Stored as 4 ascending boundaries so the bands always touch:
//   [male start, male -> androgynous, androgynous -> female, female end]
export interface PitchRange {
  lo: number;
  hi: number;
}
export interface PitchRanges {
  male: PitchRange;
  androgynous: PitchRange;
  female: PitchRange;
}
export type PitchBoundaries = [number, number, number, number];
export const DEFAULT_PITCH_BOUNDARIES: PitchBoundaries = [85, 165, 180, 310];
export const PITCH_BOUNDARY_LABELS = [
  "Male starts",
  "Male to androgynous",
  "Androgynous to female",
  "Female ends",
] as const;
const STORAGE_KEY = "recoral-voice-pitch-boundaries";
const OLD_STORAGE_KEY = "recoral-voice-pitch-ranges";

function valid(b: unknown): b is PitchBoundaries {
  return (
    Array.isArray(b) &&
    b.length === 4 &&
    b.every((v) => typeof v === "number" && v > 0 && v <= 2000) &&
    b[0] < b[1] && b[1] < b[2] && b[2] < b[3]
  );
}

function load(): PitchBoundaries {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "");
    if (valid(v)) return v;
  } catch {}
  // Earlier versions stored a lo/hi per band.
  try {
    const o = JSON.parse(localStorage.getItem(OLD_STORAGE_KEY) ?? "");
    const b = [o.male.lo, o.male.hi, o.female.lo, o.female.hi];
    if (valid(b)) return b;
  } catch {}
  return [...DEFAULT_PITCH_BOUNDARIES];
}

let boundaries = state<PitchBoundaries>(load());

export const pitchRanges = {
  get boundaries(): PitchBoundaries {
    return boundaries.value;
  },
  get value(): PitchRanges {
    const [a, b, c, d] = boundaries.value;
    return { male: { lo: a, hi: b }, androgynous: { lo: b, hi: c }, female: { lo: c, hi: d } };
  },
  /** Returns false (and changes nothing) if it would break the order. */
  setBoundary(index: number, hz: number): boolean {
    const next = [...boundaries.value] as PitchBoundaries;
    next[index] = hz;
    if (!valid(next)) return false;
    boundaries.value = next;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return true;
  },
  reset() {
    boundaries.value = [...DEFAULT_PITCH_BOUNDARIES];
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(OLD_STORAGE_KEY);
  },
};
