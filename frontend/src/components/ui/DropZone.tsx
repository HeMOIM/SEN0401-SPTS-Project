import { useId, useState } from "react";
import {
  Button,
  DropZone as AriaDropZone,
  FileTrigger,
  isFileDropItem,
  Text,
  type DropItem,
} from "react-aria-components";
import { Close } from "./icons";
import { ErrorMark } from "./Marks";

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

const DEFAULT_TYPES = [".txt", ".html", ".htm"];
const MIME: Record<string, string> = { ".txt": "text/plain", ".html": "text/html", ".htm": "text/html" };

export function acceptsFile(file: { name: string; type: string }, extensions = DEFAULT_TYPES): boolean {
  const name = file.name.toLowerCase();
  return extensions.some((ext) => name.endsWith(ext) || (file.type && file.type === MIME[ext]));
}

export function formatSize(bytes: number): string {
  const format = (n: number, unit: string) =>
    `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n)}\u00a0${unit}`;
  if (bytes < 1024) return format(bytes, "bytes");
  if (bytes < 1024 * 1024) return format(bytes / 1024, "KB");
  return format(bytes / (1024 * 1024), "MB");
}

/**
 * Dashed drop area ("Drop a .txt or .html file, or choose one"); once a file is chosen it becomes
 * a row with the name, size and a Remove button. A wrong type gets an inline error.
 */
export function FileDrop({
  label,
  file,
  onFile,
  extensions = DEFAULT_TYPES,
  className,
  zoneClassName,
  forcedError,
}: {
  label: string;
  file: File | null;
  onFile: (file: File | null) => void;
  extensions?: string[];
  className?: string;
  /** Gallery only: draw a forced state on the zone. */
  zoneClassName?: string;
  /** Gallery only: show the wrong-type error without a real drop. */
  forcedError?: string;
}) {
  const id = useId();
  const [error, setError] = useState("");
  const shownError = forcedError ?? error;
  const take = (candidate: File | undefined | null) => {
    if (!candidate) return;
    if (!acceptsFile(candidate, extensions)) {
      setError(`“${candidate.name}” is not a .txt or .html file. Choose a .txt or .html file.`);
      return;
    }
    setError("");
    onFile(candidate);
  };
  const onDrop = async (event: { items: DropItem[] }) => {
    const item = event.items.find(isFileDropItem);
    if (item) take(await item.getFile());
  };
  return (
    <div className={cx("ui-field", "ui-file", className)}>
      <span className="ui-label" id={`${id}-label`}>
        {label}
      </span>
      {file ? (
        <div className="ui-file-row">
          <span className="ui-file-name">{file.name}</span>
          <span className="ui-file-size">{formatSize(file.size)}</span>
          <Button className="ui-button ui-button--quiet ui-file-remove" onPress={() => onFile(null)}>
            <span className="ui-button-stack">
              <span className="ui-button-label" data-active="true">
                <Close size={14} />
                Remove<span className="sr-only"> {file.name}</span>
              </span>
            </span>
          </Button>
        </div>
      ) : (
        <AriaDropZone
          className={cx("ui-drop", zoneClassName)}
          aria-labelledby={`${id}-label`}
          getDropOperation={(types) =>
            types.has("Files") || [...extensions].some((ext) => types.has(MIME[ext])) ? "copy" : "cancel"
          }
          onDrop={onDrop}
          data-invalid={shownError ? true : undefined}
        >
          <Text slot="label" className="ui-drop-text">
            Drop a .txt or .html file, or{" "}
            <FileTrigger acceptedFileTypes={extensions} onSelect={(list) => take(list?.[0])}>
              <Button className="ui-drop-choose">choose one</Button>
            </FileTrigger>
          </Text>
        </AriaDropZone>
      )}
      {shownError && (
        <p className="ui-error" role="alert">
          <ErrorMark />
          <span>{shownError}</span>
        </p>
      )}
    </div>
  );
}
