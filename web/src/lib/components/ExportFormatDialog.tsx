/* @refresh reset */
import type { ExportFormat } from "@recoral/shared";
import { useComponent, prop, state, eventHandler, type Snippet } from "$lib/reactivity";
import Dialog from "./Dialog";

// "Save as" picker shown before a download (desktop) or a share (phone),
// the server converts to whichever format is picked (see audioExport.ts).
// Tapping a format acts right away, the last one used is marked so
// repeating it is one tap.
const OPTIONS: { format: ExportFormat; label: string; hint: string }[] = [
  { format: "original", label: "Original", hint: "Exactly as stored, no conversion" },
  { format: "flac", label: "FLAC", hint: "Lossless, compressed" },
  { format: "wav", label: "WAV", hint: "Lossless, uncompressed, largest" },
  { format: "m4a", label: "M4A", hint: "Small, plays everywhere (iPhone, messaging apps)" },
  { format: "mp3", label: "MP3", hint: "Small, plays on anything" },
  { format: "opus", label: "Opus", hint: "Smallest at good quality" },
];

const LAST_FORMAT_KEY = "recoral-last-export-format";
const LAST_DESTINATION_KEY = "recoral-last-share-destination";

/** Phone: where Share sends the file. "app" = the system share sheet,
 * "files" = a real file in Downloads. */
export type ShareDestination = "app" | "files";

export function lastExportFormat(): ExportFormat {
  const stored = localStorage.getItem(LAST_FORMAT_KEY);
  return OPTIONS.some((o) => o.format === stored)
    ? (stored as ExportFormat)
    : "original";
}

interface Props {
  title: string;
  onselect: (format: ExportFormat, destination: ShareDestination) => void;
  /** Phone: show the "Send to app / Save to files" choice above the formats. */
  destinations?: boolean;
  /** Only the stored file can be sent (not uploaded yet, nothing to convert). */
  onlyOriginal?: boolean;
  onclose: () => void;
  /** Extra content under the formats (the phone's "Keep on this phone"). */
  footer?: Snippet;
}

export default function ExportFormatDialog(__incoming: Props) {
  return useComponent(__incoming, (__props) => {
    const title = prop<Props["title"]>(__props, "title", undefined, false),
      onselect = prop<Props["onselect"]>(__props, "onselect", undefined, false),
      onclose = prop<Props["onclose"]>(__props, "onclose", undefined, false),
      footer = prop<Props["footer"]>(__props, "footer", undefined, false),
      destinations = prop<Props["destinations"]>(__props, "destinations", false, false),
      onlyOriginal = prop<Props["onlyOriginal"]>(__props, "onlyOriginal", false, false);
    const last = lastExportFormat();
    let destination = state<ShareDestination>(
      localStorage.getItem(LAST_DESTINATION_KEY) === "files" ? "files" : "app",
    );
    function pick(format: ExportFormat) {
      if (!onlyOriginal.value) localStorage.setItem(LAST_FORMAT_KEY, format);
      localStorage.setItem(LAST_DESTINATION_KEY, destination.value);
      onselect.value(format, destination.value);
    }
    const pill =
      "h-8 flex-1 rounded-full px-3 text-xs font-medium transition";
    return {
      render: () => (
        <Dialog
          onclose={onclose.value}
          children={() => (
            <>
              <p className="mb-3 text-sm font-semibold text-gray-900 dark:text-gray-100">
                {title.value}
              </p>
              {destinations.value ? (
                <div className="mb-3 flex gap-1.5">
                  {(["app", "files"] as ShareDestination[]).map((d) => (
                    <button
                      key={d}
                      className={
                        pill +
                        " " +
                        (destination.value === d
                          ? "bg-accent-500 text-white"
                          : "bg-black/5 text-gray-700 hover:bg-black/10 dark:bg-white/10 dark:text-gray-200 dark:hover:bg-white/20")
                      }
                      onClick={eventHandler(() => (destination.value = d))}
                    >
                      {d === "app" ? "Send to app" : "Save to Downloads"}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-col gap-1">
                {OPTIONS.filter((o) => !onlyOriginal.value || o.format === "original").map((option) => (
                  <button
                    key={option.format}
                    className={
                      "flex flex-col items-start rounded-xl px-3 py-2 text-left transition hover:bg-gray-100 dark:hover:bg-white/5 " +
                      (option.format === last || onlyOriginal.value
                        ? "ring-1 ring-accent-500"
                        : "")
                    }
                    onClick={eventHandler(() => pick(option.format))}
                  >
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {option.label}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {option.hint}
                    </span>
                  </button>
                ))}
              </div>
              {footer.value ? (
                <div className="mt-3 border-t border-gray-100 pt-3 dark:border-white/10">
                  {footer.value()}
                </div>
              ) : null}
            </>
          )}
        />
      ),
      exposed: {},
    };
  });
}
