"use client";

import { FileIcon } from "lucide-react";
import { formatAttachmentBytes, type ChatAttachmentView } from "@/lib/chat-attachment";

/** Where a stored file is read from. The route answers only the signed-in owner. */
export function chatAttachmentPath(id: string): string {
  return `/api/chat-attachments/${encodeURIComponent(id)}`;
}

/**
 * The files of one message. A picture is a small thumbnail that opens full size
 * in a new tab; any other file is a link with its name and size.
 */
export function ChatAttachments({
  attachments,
}: {
  readonly attachments: readonly ChatAttachmentView[];
}) {
  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {attachments.map((attachment) =>
        attachment.mime.startsWith("image/") ? (
          <a
            aria-label={`Open ${attachment.filename}`}
            className="block w-fit overflow-hidden rounded-lg border border-white/25"
            href={chatAttachmentPath(attachment.id)}
            key={attachment.id}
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
            className="flex max-w-sm items-center gap-3 rounded-lg border border-white/25 bg-black/20 p-2 text-sm text-current no-underline"
            href={chatAttachmentPath(attachment.id)}
            key={attachment.id}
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
        ),
      )}
    </div>
  );
}
