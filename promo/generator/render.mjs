import { chromium } from "playwright";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
const file = (p) =>
  "data:image/" +
  (p.endsWith(".png") ? "png" : "jpeg") +
  ";base64," +
  readFileSync(p).toString("base64");

export async function render(
  work,
  demo,
  audio,
  output,
  gain = -1.3,
  duration = 32,
) {
  const js = (
    await build({
      entryPoints: ["handoff.js"],
      bundle: true,
      write: false,
      format: "iife",
    })
  ).outputFiles[0].text;
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu"],
  });
  let ff;
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: js });
    await page.evaluate(
      (args) => window.assets(...args),
      [file("qr.png"), file("../../public/icon-512.png")],
    );
    ff = spawn(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-framerate",
        "30",
        "-vcodec",
        "mjpeg",
        "-i",
        "-",
        "-i",
        audio,
        "-c:v",
        "libx264",
        "-threads",
        "6",
        "-preset",
        "fast",
        "-crf",
        "15",
        "-pix_fmt",
        "yuv420p",
        "-af",
        `volume=${gain}dB`,
        "-c:a",
        "aac",
        "-b:a",
        "256k",
        "-movflags",
        "+faststart",
        output,
      ],
      { stdio: ["pipe", "inherit", "inherit"] },
    );
    const finished = once(ff, "close");
    const still = file(join(work, "still.png"));
    const queries = Array.from({ length: demo.query.length + 1 }, (_, i) =>
      file(join(work, "q" + i + ".png")),
    );
    let index = -1;
    for (let n = 0; n < duration * 30; n++) {
      const sec = n / 30;
      let src = null;
      if (sec >= 13 && sec < 18) {
        const t = Math.max(8, 8 + ((sec - 14.5) * 8) / 7);
        src =
          queries[
            Math.max(
              0,
              Math.min(demo.query.length, Math.floor((t - 8.94) * 5.8)),
            )
          ];
      } else if (sec >= 18) {
        // Finish on the third change before the handset turns away.
        const playback =
          (duration > 32 ? Math.min(sec, duration - 6.5) : sec) - 19.25;
        while (
          index + 1 < demo.frames.length &&
          demo.frames[index + 1] <= playback
        )
          index++;
        src = index < 0 ? still : file(join(work, "f" + index + ".jpg"));
      }
      // Lengthen the steady phone shot only. The app recording runs in real time.
      const hold = (duration - 32) * 30;
      const picture = n - Math.min(hold, Math.max(0, n - 22 * 30));
      const encoded = await page.evaluate(
        (args) => window.draw(...args),
        [picture - 120, src, demo.tapPoint],
      );
      if (!ff.stdin.write(Buffer.from(encoded, "base64")))
        await once(ff.stdin, "drain");
      if (n % 240 === 0) console.log(n + "/" + duration * 30);
    }
    ff.stdin.end();
    if ((await finished)[0] !== 0) throw Error("FFmpeg render failed");
  } finally {
    if (ff?.exitCode === null) ff.kill();
    await browser.close();
  }
}
