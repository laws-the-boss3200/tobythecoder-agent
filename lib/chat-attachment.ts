/**
 * What one chat message may carry as a file. Shared by the composer and the
 * server so the browser and the upload route agree on the limits, and so the
 * server never trusts a type the browser did not check.
 */

/** Each file can be up to 5 MB. */
export const MAX_CHAT_ATTACHMENT_BYTES = 5 * 1024 * 1024;

/** Up to 3 files go with one message. */
export const MAX_CHAT_ATTACHMENTS = 3;

/** The file picker's filter. */
export const CHAT_ATTACHMENT_ACCEPT = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/json",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".md",
  ".csv",
  ".txt",
  ".json",
  ".docx",
  ".xlsx",
].join(",");

/**
 * The content type each accepted extension is stored as. The extension wins
 * over a browser-declared type: a PNG is served as an image even when the
 * browser says nothing, and a text file can never be served as HTML.
 */
const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  ".csv": "text/csv",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".md": "text/markdown",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".txt": "text/plain",
  ".webp": "image/webp",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const ACCEPTED_MIME: readonly string[] = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/json",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

/** The type this file is stored and served as, or undefined when it is not accepted. */
export function chatAttachmentMime(filename: string, declared: string): string | undefined {
  const dot = filename.lastIndexOf(".");
  const extension = dot >= 0 ? filename.slice(dot).toLowerCase() : "";
  const fromName = MIME_BY_EXTENSION[extension];
  if (fromName !== undefined) return fromName;

  const fromBrowser = declared.split(";")[0]?.trim().toLowerCase() ?? "";
  return ACCEPTED_MIME.includes(fromBrowser) ? fromBrowser : undefined;
}

/** A display name with any folder part and control characters removed. */
export function cleanAttachmentFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const printable = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (printable || "attachment").slice(0, 200);
}

export type ChatAttachmentProblem = "bad_type" | "too_big";

/** The first reason this file cannot be sent, if any. */
export function chatAttachmentProblem(file: {
  readonly name: string;
  readonly size: number;
  readonly type: string;
}): ChatAttachmentProblem | undefined {
  if (file.size > MAX_CHAT_ATTACHMENT_BYTES) return "too_big";
  if (chatAttachmentMime(file.name, file.type) === undefined) return "bad_type";
  return undefined;
}

/** The name, type and size the thread shows for one stored file. */
export type ChatAttachmentView = {
  readonly filename: string;
  readonly id: string;
  readonly mime: string;
  readonly sizeBytes: number;
};

/** Bytes as a short label: 512 B, 12.3 KB, 1.4 MB. */
export function formatAttachmentBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
