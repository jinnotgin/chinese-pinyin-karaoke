import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { capture } from "./capture.mjs";
import { render } from "./render.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url));
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const version =
  [24, 23, 22, 21, 20, 19, 18, 17, 16].find((v) =>
    process.argv.includes(`--v${v}`),
  ) ?? 14;
const natural = version >= 17;
const duration = version >= 19 ? 35.5 : natural ? 39 : 32;
const cache = resolve("../.cache");
mkdirSync(cache, { recursive: true });
const work = mkdtempSync(join(cache, "render-"));
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: "inherit" });
async function asset(filename, url, hash, read = (b) => b) {
  const path = join(cache, filename);
  if (!existsSync(path)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (!res.ok) throw Error(url + " returned " + res.status);
    const bytes = Buffer.from(await res.arrayBuffer());
    verify(bytes);
    writeFileSync(path, bytes);
  }
  const bytes = readFileSync(path);
  verify(bytes);
  return bytes;
  function verify(bytes) {
    if (createHash("sha256").update(read(bytes)).digest("hex") !== hash)
      throw Error(
        "Unexpected content for " +
          filename +
          "; check the source before updating its checksum.",
      );
  }
}
try {
  console.log("Preparing the SoundFont and timed lyrics");
  await asset(
    "GeneralUser-GS.sf2",
    "https://raw.githubusercontent.com/mrbumpy409/GeneralUser-GS/684543d5e5efaef08d02be50dcda8d552478fa60/GeneralUser-GS.sf2",
    "9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe",
  );
  const song = JSON.parse(
    await asset(
      "8328220.json",
      "https://lrclib.net/api/get/8328220",
      "8f5ac5b76f7a97f8ed0bc4e267e670378d2879334d4467dcd54902ac0e4d51c2",
      (b) => JSON.parse(b).syncedLyrics,
    ),
  );
  console.log("Rendering the FluidSynth score");
  run(
    process.env.PYTHON || "python3",
    "score.py",
    cache,
    work,
    `--v${version}`,
  );
  const app = join(work, "app");
  execFileSync("npm", ["run", "build", "--", "--outDir", app], {
    cwd: root,
    stdio: "inherit",
    // Keep the footer shown in the original demo stable across builds.
    env: { ...process.env, CF_PAGES_COMMIT_SHA: "5c59ee2" },
  });
  console.log("Capturing the demo in a temporary Chrome profile");
  const demo = await capture(app, song, work, version === 16, natural);
  console.log("Rendering the 3D animation");
  const master = join(work, "master.mp4"),
    share = join(work, "share.mp4");
  await render(
    work,
    demo,
    join(work, "score.wav"),
    master,
    version >= 21 ? 0 : version >= 16 ? -2.4 : -1.3,
    duration,
  );
  run(
    "ffmpeg",
    "-v",
    "error",
    "-y",
    "-i",
    master,
    "-vf",
    "scale=1280:720:flags=lanczos",
    "-c:v",
    "libx264",
    "-crf",
    "20",
    "-preset",
    "fast",
    "-maxrate",
    "3500k",
    "-bufsize",
    "6000k",
    "-c:a",
    "copy",
    "-movflags",
    "+faststart",
    share,
  );
  for (const [path, width] of [
    [master, 1920],
    [share, 1280],
  ]) {
    const { streams } = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-of",
        "json",
        path,
      ]),
    );
    if (
      !streams.some(
        (s) =>
          s.width === width &&
          s.height === (width * 9) / 16 &&
          +s.nb_frames === duration * 30 &&
          +s.duration === duration &&
          s.codec_name === "h264",
      ) ||
      !streams.some(
        (s) =>
          s.codec_name === "aac" && Math.abs(+s.duration - duration) < 0.05,
      )
    )
      throw Error("Invalid movie: " + path);
  }
  mkdirSync("../exports", { recursive: true });
  for (const [path, suffix] of [
    [master, ""],
    [share, "-Share"],
  ]) {
    const dest = resolve(`../exports/Pinyin-K-v${version}${suffix}.mp4`);
    renameSync(path, dest);
    console.log(dest);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
