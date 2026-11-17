import { useId, useState } from "react";

const ACCEPTED = /\.(txt|html?)$/i;
const formatSize = (bytes: number) =>
  new Intl.NumberFormat("en-GB", {
    style: "unit",
    unit: bytes < 1024 * 1024 ? "kilobyte" : "megabyte",
    maximumFractionDigits: 1,
  }).format(bytes < 1024 * 1024 ? bytes / 1024 : bytes / (1024 * 1024));

/** File input styled as a drop zone. The real <input type=file> stays focusable and labelled. */
export function DropZone({
  file,
  onFile,
  label,
  name,
  invalid,
  describedBy,
  id: givenId,
}: {
  file: File | null;
  onFile: (file: File | null, error?: string) => void;
  label: string;
  name: string;
  invalid?: boolean;
  describedBy?: string;
  id?: string;
}) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const [dragging, setDragging] = useState(false);
  const accept = (picked: File | null | undefined) => {
    if (!picked) return onFile(null);
    if (!ACCEPTED.test(picked.name))
      return onFile(null, `“${picked.name}” is not a .txt or .html file. Choose a plain-text or HTML copy of the policy.`);
    onFile(picked);
  };
  return (
    <div
      className="dropzone"
      data-dragging={dragging || undefined}
      data-filled={file ? true : undefined}
      onDragEnter={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        accept(event.dataTransfer.files[0]);
      }}
    >
      <input
        id={id}
        name={name}
        className="dropzone-input"
        type="file"
        accept=".txt,.html,.htm,text/plain,text/html"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => accept(event.target.files?.[0])}
      />
      <label htmlFor={id} className="dropzone-label">
        <span className="dropzone-title">{label}</span>
        {file ? (
          <span className="dropzone-file">
            <strong>{file.name}</strong> <span className="muted">({formatSize(file.size)})</span>
            <span className="dropzone-hint">Drop or choose another file to replace it.</span>
          </span>
        ) : (
          <span className="dropzone-hint">
            Drop a .txt or .html file here, or <span className="dropzone-browse">choose a file</span>
          </span>
        )}
      </label>
    </div>
  );
}
