/* @refresh reset */
import type { ExportFormat } from "@recoral/shared";
import { useComponent, prop, eventHandler, type Snippet } from "$lib/reactivity";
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

export function lastExportFormat(): ExportFormat {
  const stored = localStorage.getItem(LAST_FORMAT_KEY);
  return OPTIONS.some((o) => o.format === stored)
    ? (stored as ExportFormat)
    : "original";
}

interface Props {
  title: string;
  onselect: (format: ExportFormat) => void;
  onclose: () => void;
  /** Extra content under the formats (the phone's "Keep on this phone"). */
  footer?: Snippet;
}

export default function ExportFormatDialog(__incoming: Props) {
  return useComponent(__incoming, (__props) => {
    const title = prop<Props["title"]>(__props, "title", undefined, false),
      onselect = prop<Props["onselect"]>(__props, "onselect", undefined, false),
      onclose = prop<Props["onclose"]>(__props, "onclose", undefined, false),
      footer = prop<Props["footer"]>(__props, "footer", undefined, false);
    const last = lastExportFormat();
    function pick(format: ExportFormat) {
      localStorage.setItem(LAST_FORMAT_KEY, format);
      onselect.value(format);
    }
    return {
      render: () => (
        <Dialog
          onclose={onclose.value}
          children={() => (
            <>
              <p className="mb-3 text-sm font-semibold text-gray-900 dark:text-gray-100">
                {title.value}
              </p>
              <div className="flex flex-col gap-1">
                {OPTIONS.map((option) => (
                  <button
                    key={option.format}
                    className={
                      "flex flex-col items-start rounded-xl px-3 py-2 text-left transition hover:bg-gray-100 dark:hover:bg-white/5 " +
                      (option.format === last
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
