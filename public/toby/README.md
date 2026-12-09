# Toby's faces

Drop your own pictures in this folder to change the head in the chat box. You do
not need to change any code.

Use these exact file names, all lowercase, `.png`:

| File                 | When it shows                     |
| -------------------- | --------------------------------- |
| `calm.png`           | idle, first expression            |
| `focused.png`        | idle, second expression           |
| `coding-calm.png`    | while Toby writes code, first     |
| `coding-focused.png` | while Toby writes code, second    |

While the PNG is missing, the `.jpg` with the same name is used, so a half-done
set never shows a broken picture.

Notes:

- Use a square picture, 512 px or smaller. The face is shown at 64 px.
- Keep the file under about 500 KB. The picture is loaded as it is, so a swap
  shows at once instead of after a cache expires.
- Use `.png` only. A file called `calm.JPG` or `calm.png.png` is not used.
- The two `coding-*` faces are the ones with the matte red eyes.
- After you add a file, start the app again or redeploy.
