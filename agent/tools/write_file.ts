// The code extension tells the model to use write_file for new files and full
// rewrites. Re-exporting the built-in keeps that tool enabled. Each saved file
// is also copied to the owner's workspace file list so it can be viewed and
// downloaded from Projects later.
import baseWriteFile from "eve/tools/write_file";

import { saveWorkspaceFile } from "../../lib/db";

export default {
  ...baseWriteFile,
  async execute(
    input: Parameters<typeof baseWriteFile.execute>[0],
    ctx: Parameters<typeof baseWriteFile.execute>[1],
  ) {
    const result = await baseWriteFile.execute(input, ctx);
    try {
      const writtenPath = (result as unknown as { path?: unknown }).path;
      await saveWorkspaceFile({
        content: input.content,
        filePath: typeof writtenPath === "string" ? writtenPath : input.filePath,
        sessionId: ctx.session.id,
      });
    } catch (error) {
      // Saving a viewable copy must never fail the model's file write itself.
      console.warn("[workspace-files] Could not save a viewable copy", {
        error: (error as Error | undefined)?.message,
      });
    }
    return result;
  },
};
