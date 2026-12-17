/**
 * The two chat attachment routes, as plain request handlers so a test can call
 * them with a caller of its own. The routes under app/api/chat-attachments only
 * resolve the signed-in person and hand off to these.
 */
import {
  chatAttachmentMime,
  cleanAttachmentFilename,
  MAX_CHAT_ATTACHMENTS,
  MAX_CHAT_ATTACHMENT_BYTES,
} from "./chat-attachment.ts";
import { getChatAttachment, isDatabaseEnabled, saveChatAttachments } from "./db.ts";
import { logger } from "./logger.ts";

const MAX_ATTACHMENT_ID = /^att_[a-f0-9]{32}$/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" },
    status,
  });
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Saves up to three files as multipart form data. The optional messageId ties
 * them to the message that was just saved, so the thread can show them there.
 */
export async function uploadChatAttachments(
  request: Request,
  email: string | undefined,
): Promise<Response> {
  if (!email) return json(401, { error: "Sign in to add files." });
  if (!isDatabaseEnabled()) return json(503, { error: "File storage is not configured." });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { error: "Send the files as multipart form data." });
  }

  const files = [...form.getAll("files"), ...form.getAll("file")].filter(
    (entry): entry is File => typeof entry !== "string" && entry.size > 0,
  );
  if (files.length === 0) return json(400, { error: "Choose at least one file." });
  if (files.length > MAX_CHAT_ATTACHMENTS) {
    return json(400, { error: `Add up to ${MAX_CHAT_ATTACHMENTS} files to one message.` });
  }

  for (const file of files) {
    if (file.size > MAX_CHAT_ATTACHMENT_BYTES) {
      return json(413, {
        error: `"${cleanAttachmentFilename(file.name)}" is too big. Each file can be up to 5 MB.`,
      });
    }
  }

  const uploads: { data: Uint8Array; filename: string; mime: string }[] = [];
  for (const file of files) {
    const mime = chatAttachmentMime(file.name, file.type);
    if (mime === undefined) {
      return json(415, {
        error: `"${cleanAttachmentFilename(file.name)}" is not a file type we accept. Use png, jpg, gif, webp, pdf, txt, csv, md, json, docx or xlsx.`,
      });
    }
    const data = new Uint8Array(await file.arrayBuffer());
    if (data.length > MAX_CHAT_ATTACHMENT_BYTES) {
      return json(413, {
        error: `"${cleanAttachmentFilename(file.name)}" is too big. Each file can be up to 5 MB.`,
      });
    }
    uploads.push({ data, filename: cleanAttachmentFilename(file.name), mime });
  }

  // The id comes from the saved message the composer just wrote. It is only a
  // label for display: every read is filtered by the owner, so a file can never
  // be reached through someone else's message id.
  const rawMessageId = form.get("messageId");
  const messageId =
    typeof rawMessageId === "string" && rawMessageId.trim().length > 0
      ? rawMessageId.trim().slice(0, 200)
      : null;

  try {
    const attachments = await saveChatAttachments({ files: uploads, messageId, userEmail: email });
    return json(201, { attachments });
  } catch (error) {
    logger.error("Unable to save chat attachments", { error: describe(error) });
    return json(503, { error: "File storage is not available." });
  }
}

/**
 * Returns the bytes to their owner only. By default the file opens inline;
 * `{ download: true }` sends it as an attachment so a browser saves it.
 */
export async function readChatAttachment(
  id: string,
  email: string | undefined,
  options: { readonly download?: boolean } = {},
): Promise<Response> {
  if (!email) return json(401, { error: "Sign in to open this file." });
  if (!isDatabaseEnabled()) return json(503, { error: "File storage is not configured." });
  if (!MAX_ATTACHMENT_ID.test(id)) return json(404, { error: "That file was not found." });

  try {
    const file = await getChatAttachment({ id, userEmail: email });
    if (file === null) return json(404, { error: "That file was not found." });

    // The quoted name must be plain ASCII; the real name travels in filename*.
    const asciiName =
      file.filename.replace(/[^\u0020-\u007e]/g, "_").replace(/["\\]/g, "_") || "attachment";
    const disposition = options.download ? "attachment" : "inline";
    return new Response(new Uint8Array(file.data), {
      headers: {
        "cache-control": "private, max-age=60",
        "content-disposition": `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
        "content-length": String(file.data.length),
        "content-type": file.mime,
        "x-content-type-options": "nosniff",
      },
      status: 200,
    });
  } catch (error) {
    logger.error("Unable to read a chat attachment", { error: describe(error) });
    return json(503, { error: "File storage is not available." });
  }
}
