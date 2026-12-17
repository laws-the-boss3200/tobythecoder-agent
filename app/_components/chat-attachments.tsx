"use client";

import { DownloadIcon, FileIcon } from "lucide-react";
import { formatAttachmentBytes, type ChatAttachmentView } from "@/lib/chat-attachment";

/** Where a stored file is read from. The route answers only the signed-in owner. */
export function chatAttachmentPath(id: string): string {
  return `/api/chat-attachments/${encodeURIComponent(id)}`;
}

/** The same owner-only route, marked to save the file instead of opening it. */
export function chatAttachmentDownloadPath(id: string): string {
  return `${chatAttachmentPath(id)}?download=1`;
}

/**
 * The files of one message. A picture is a small thumbnail that opens full size
 * in a new tab; any other file opens inline. Every file also has a Download link.
 */
export function ChatAttachments({
  attachments,
}: {
  readonly attachments: readonly ChatAttachmentView[];
}) {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {attachments.map((attachment) => (
        <div
          className="flex max-w-full items-center gap-1 rounded-lg border border-white/25 bg-black/20"
          key={attachment.id}
        >
          {attachment.mime.startsWith("image/") ? (
            <a
              aria-label={`Open ${attachment.filename}`}
              className="block w-fit overflow-hidden rounded-l-lg"
              href={chatAttachmentPath(attachment.id)}
              rel="noreferrer"
              target="_blank"
            >
              {/* Stored by us, served by our own route: the optimizer cannot fetch an owner-only URL. */}
              <img
                alt={attachment.filename}
                className="max-h-40 w-auto max-w-full object-cover"
                src={chatAttachmentPath(attachment.id)}
              />
            </a>
          ) : (
            <a
              className="flex max-w-sm min-w-0 items-center gap-3 p-2 text-sm text-current no-underline"
              href={chatAttachmentPath(attachment.id)}
              rel="noreferrer"
              target="_blank"
            >
              <FileIcon className="size-4 shrink-0 opacity-80" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{attachment.filename}</span>
                <span className="block text-xs opacity-70">
                  {formatAttachmentBytes(attachment.sizeBytes)}
                </span>
              </span>
            </a>
          )}
          <a
            aria-label={`Download ${attachment.filename}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-r-lg text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            download={attachment.filename}
            href={chatAttachmentDownloadPath(attachment.id)}
            title={`Download ${attachment.filename}`}
          >
            <DownloadIcon aria-hidden="true" className="size-4" />
          </a>
        </div>
      ))}
    </div>
  );
}
