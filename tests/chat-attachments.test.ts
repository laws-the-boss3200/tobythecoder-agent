import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { CHAT_ATTACHMENTS_SQL } from "../db/chat-attachments-schema.ts";
import { CHAT_MESSAGES_SQL } from "../db/chat-messages-schema.ts";
import {
  chatAttachmentMime,
  chatAttachmentProblem,
  cleanAttachmentFilename,
  formatAttachmentBytes,
  MAX_CHAT_ATTACHMENT_BYTES,
} from "../lib/chat-attachment.ts";
import { readChatAttachment, uploadChatAttachments } from "../lib/chat-attachment-route.ts";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function upload(body: FormData, email: string | undefined): Promise<Response> {
  return uploadChatAttachments(
    new Request("http://localhost/api/chat-attachments", { body, method: "POST" }),
    email,
  );
}

function singleFile(name: string, type: string, size = 12): FormData {
  const form = new FormData();
  form.append("files", new File([new Uint8Array(size)], name, { type }));
  return form;
}

test("the accepted pictures and files keep a safe stored type", () => {
  assert.equal(chatAttachmentMime("photo.png", "image/png"), "image/png");
  assert.equal(chatAttachmentMime("photo.JPG", "image/jpeg"), "image/jpeg");
  assert.equal(chatAttachmentMime("loop.gif", "image/gif"), "image/gif");
  assert.equal(chatAttachmentMime("new.webp", "image/webp"), "image/webp");
  assert.equal(chatAttachmentMime("contract.pdf", "application/pdf"), "application/pdf");
  assert.equal(chatAttachmentMime("readme.txt", "text/plain"), "text/plain");
  assert.equal(chatAttachmentMime("rows.csv", "text/csv"), "text/csv");
  assert.equal(chatAttachmentMime("notes.md", ""), "text/markdown");
  assert.equal(chatAttachmentMime("data.json", "application/json"), "application/json");
  assert.equal(chatAttachmentMime("brief.docx", DOCX), DOCX);
  assert.equal(chatAttachmentMime("sheet.xlsx", XLSX), XLSX);

  // A browser-declared type is used only when the name has no known extension.
  assert.equal(chatAttachmentMime("scan", "image/png"), "image/png");
  // The extension wins, so a text file can never be served as HTML.
  assert.equal(chatAttachmentMime("holiday.png", "text/html"), "image/png");

  assert.equal(chatAttachmentMime("setup.exe", "application/x-msdownload"), undefined);
  assert.equal(chatAttachmentMime("drawing.svg", "image/svg+xml"), undefined);
  assert.equal(chatAttachmentMime("page.html", "text/html"), undefined);
  assert.equal(chatAttachmentMime("archive.zip", "application/zip"), undefined);
  assert.equal(chatAttachmentMime("unknown", ""), undefined);
});

test("the size and type checks name the first problem", () => {
  assert.equal(chatAttachmentProblem({ name: "a.png", size: 10, type: "image/png" }), undefined);
  assert.equal(
    chatAttachmentProblem({ name: "a.png", size: MAX_CHAT_ATTACHMENT_BYTES, type: "image/png" }),
    undefined,
  );
  assert.equal(
    chatAttachmentProblem({ name: "a.png", size: MAX_CHAT_ATTACHMENT_BYTES + 1, type: "image/png" }),
    "too_big",
  );
  assert.equal(chatAttachmentProblem({ name: "a.exe", size: 10, type: "" }), "bad_type");
});

test("a stored file name loses its folder and control characters", () => {
  assert.equal(cleanAttachmentFilename("../../secret.txt"), "secret.txt");
  assert.equal(cleanAttachmentFilename("C:\\photos\\shot.png"), "shot.png");
  assert.equal(cleanAttachmentFilename("bad\u0000name.txt"), "badname.txt");
  assert.equal(cleanAttachmentFilename("   "), "attachment");
  assert.equal(cleanAttachmentFilename("x".repeat(300)).length, 200);
});

test("a file size reads as a short label", () => {
  assert.equal(formatAttachmentBytes(512), "512 B");
  assert.equal(formatAttachmentBytes(2048), "2.0 KB");
  assert.equal(formatAttachmentBytes(5 * 1024 * 1024), "5.0 MB");
});

test("migration 008 defines the table, the index and the app role policy", async () => {
  const sql = await readFile(
    new URL("../db/migrations/008_chat_attachments.sql", import.meta.url),
    "utf8",
  );
  for (const column of [
    "id",
    "message_id",
    "user_email",
    "filename",
    "mime",
    "size_bytes",
    "data",
    "created_at",
  ]) {
    assert.match(sql, new RegExp(`\\b${column}\\b`), `the migration has ${column}`);
  }
  assert.match(sql, /create table if not exists chat_attachments/);
  assert.match(sql, /data bytea not null/);
  assert.match(
    sql,
    /create index if not exists chat_attachments_user_created_idx\s+on chat_attachments \(user_email, created_at desc\)/,
  );
  assert.match(sql, /create policy chat_attachments_app_all on public\.chat_attachments/);
  assert.match(sql, /grant select, insert, update, delete on public\.chat_attachments to toby_app/);

  // The runtime copy makes the same table and index, minus the security lines
  // only the table owner may run.
  assert.match(CHAT_ATTACHMENTS_SQL, /create table if not exists chat_attachments/);
  assert.match(CHAT_ATTACHMENTS_SQL, /data bytea not null/);
  assert.match(CHAT_ATTACHMENTS_SQL, /chat_attachments_user_created_idx/);
  assert.doesNotMatch(CHAT_ATTACHMENTS_SQL, /row level security/);
});

test("a signed-out upload and read are refused with 401", async () => {
  const uploaded = await upload(singleFile("a.png", "image/png"), undefined);
  assert.equal(uploaded.status, 401);
  assert.deepEqual(await uploaded.json(), { error: "Sign in to add files." });

  const read = await readChatAttachment(`att_${"0".repeat(32)}`, undefined);
  assert.equal(read.status, 401);
  assert.deepEqual(await read.json(), { error: "Sign in to open this file." });
});

test("both routes answer 503 when no database is configured", async () => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "";
  try {
    const uploaded = await upload(singleFile("a.png", "image/png"), "dev@example.com");
    assert.equal(uploaded.status, 503);
    assert.deepEqual(await uploaded.json(), { error: "File storage is not configured." });

    const read = await readChatAttachment(`att_${"0".repeat(32)}`, "dev@example.com");
    assert.equal(read.status, 503);
  } finally {
    process.env.DATABASE_URL = previous;
  }
});

// A database URL that is never opened: these checks answer before any query.
const UNUSED_DATABASE_URL = "postgres://unused@127.0.0.1:1/unused";

test("a file over 5 MB is refused with 413 before anything is stored", async () => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = UNUSED_DATABASE_URL;
  try {
    const tooBig = await upload(
      singleFile("huge.png", "image/png", MAX_CHAT_ATTACHMENT_BYTES + 1),
      "dev@example.com",
    );
    assert.equal(tooBig.status, 413);
    const body = (await tooBig.json()) as { error: string };
    assert.match(body.error, /too big/);
    assert.match(body.error, /5 MB/);
  } finally {
    process.env.DATABASE_URL = previous;
  }
});

test("a file of the wrong type is refused with 415", async () => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = UNUSED_DATABASE_URL;
  try {
    const wrongType = await upload(
      singleFile("setup.exe", "application/x-msdownload"),
      "dev@example.com",
    );
    assert.equal(wrongType.status, 415);
    const body = (await wrongType.json()) as { error: string };
    assert.match(body.error, /not a file type we accept/);
  } finally {
    process.env.DATABASE_URL = previous;
  }
});

// The store test runs against a real Postgres. Without a URL it is skipped, so a
// checkout with no database still has a green suite.
const DATABASE_URL = process.env.CHAT_ATTACHMENTS_TEST_DATABASE_URL?.trim();

test(
  "a file uploads, links to its message, and only its owner can read it",
  { skip: DATABASE_URL ? false : "set CHAT_ATTACHMENTS_TEST_DATABASE_URL to run this test" },
  async () => {
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: DATABASE_URL, max: 2 });
    const { getDatabasePool, listChatAttachmentsForMessages } = await import("../lib/db.ts");

    const owner = `attach-${process.pid}@example.com`;
    const stranger = `stranger-${process.pid}@example.com`;
    const messageId = `msg_attach_${process.pid}_${Date.now()}`;

    try {
      // The same create-if-not-exists shape the app applies on first use.
      await pool.query(CHAT_MESSAGES_SQL);
      await pool.query(CHAT_ATTACHMENTS_SQL);
      await pool.query("delete from chat_attachments where user_email = any($1::text[])", [
        [owner, stranger],
      ]);
      await pool.query(
        "insert into chat_messages (id, user_email, role, content) values ($1, $2, 'user', 'Here are the files')",
        [messageId, owner],
      );

      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
      const form = new FormData();
      form.append("messageId", messageId);
      form.append("files", new File([png], "../../picture.png", { type: "image/png" }));
      form.append("files", new File(["# Notes"], "notes.md", { type: "" }));

      const uploaded = await upload(form, owner);
      assert.equal(uploaded.status, 201, await uploaded.clone().text());
      const body = (await uploaded.json()) as {
        attachments: { filename: string; id: string; mime: string; sizeBytes: number }[];
      };
      assert.equal(body.attachments.length, 2);
      assert.deepEqual(
        body.attachments.map((file) => [file.filename, file.mime, file.sizeBytes]),
        [
          ["picture.png", "image/png", png.length],
          ["notes.md", "text/markdown", 7],
        ],
      );

      // The row in the real table points at the saved message and holds its user
      // and type, and the runtime list finds both files for that message.
      const { rows } = await pool.query<{
        data: Buffer;
        message_id: string | null;
        mime: string;
        user_email: string;
      }>("select message_id, user_email, mime, data from chat_attachments where id = $1", [
        body.attachments[0]!.id,
      ]);
      assert.equal(rows[0]?.message_id, messageId);
      assert.equal(rows[0]?.user_email, owner);
      assert.equal(rows[0]?.mime, "image/png");
      assert.deepEqual(new Uint8Array(rows[0]!.data), png);

      const listed = await listChatAttachmentsForMessages(owner, [messageId]);
      assert.deepEqual(
        listed.get(messageId)?.map((file) => file.filename),
        ["picture.png", "notes.md"],
      );

      // The owner reads the bytes, inline, with the stored type.
      const read = await readChatAttachment(body.attachments[0]!.id, owner);
      assert.equal(read.status, 200);
      assert.equal(read.headers.get("content-type"), "image/png");
      assert.match(read.headers.get("content-disposition") ?? "", /^inline; filename="picture.png"/);
      assert.match(read.headers.get("cache-control") ?? "", /private/);
      assert.deepEqual(new Uint8Array(await read.arrayBuffer()), png);

      // A signed-in stranger gets the same 404 as a missing file.
      const strangerRead = await readChatAttachment(body.attachments[0]!.id, stranger);
      assert.equal(strangerRead.status, 404);
      assert.deepEqual(await strangerRead.json(), { error: "That file was not found." });

      // A stranger's own upload is theirs, and stays invisible to the owner.
      const otherForm = new FormData();
      otherForm.append("files", new File(["x"], "theirs.txt", { type: "text/plain" }));
      const otherUpload = await upload(otherForm, stranger);
      assert.equal(otherUpload.status, 201);
      const otherBody = (await otherUpload.json()) as { attachments: { id: string }[] };
      const crossRead = await readChatAttachment(otherBody.attachments[0]!.id, owner);
      assert.equal(crossRead.status, 404);

      await pool.query("delete from chat_attachments where user_email = any($1::text[])", [
        [owner, stranger],
      ]);
      await pool.query("delete from chat_messages where id = $1", [messageId]);
    } finally {
      await pool.end();
      await getDatabasePool().end();
      process.env.DATABASE_URL = previous;
    }
  },
);
