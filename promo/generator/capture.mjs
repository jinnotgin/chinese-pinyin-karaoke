import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

// Only the isolated recording uses short, accelerated cues. Never write to the app or lyric cache.
function demoLyrics(source, v16, natural) {
  const rows = source.split("\n");
  function seconds(row) {
    const match = row?.match(/^\[(\d+):(\d+\.\d+)\]/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  }
  function stamp(t) {
    return (
      "[" +
      String(Math.floor(t / 60)).padStart(2, "0") +
      ":" +
      (t % 60).toFixed(2).padStart(5, "0") +
      "] "
    );
  }
  return rows
    .flatMap((row, i) => {
      const start = seconds(row),
        end = seconds(rows[i + 1]);
      if (!(start >= 79 && start < 120 && end > start)) return [row];
      const lines = [];
      for (const part of row.split("]")[1].trim().split(/\s+/)) {
        if (
          lines.length &&
          lines.at(-1).replaceAll(" ", "").length + part.length <= 7
        )
          lines[lines.length - 1] += " " + part;
        else lines.push(part);
      }
      return lines.map((line, j) => {
        const cue = Math.round(start * 100);
        // Keep the source row starts and weight each split by its melody length.
        if (natural && [9653, 10417, 11021].includes(cue)) {
          const ratio = cue === 10417 ? 6 / 14 : 8 / 18;
          return stamp(start + j * (end - start) * ratio) + line;
        }
        // Three changes after the tap. Hold the last line through the phone turn.
        if (v16 && (cue === 10417 || cue === 11021)) {
          const times = cue === 10417 ? [102.55, 104.22] : [105.89, 109.25];
          return stamp(times[j]) + line;
        }
        const at =
          cue === 10417
            ? 102.55 + 1.25 * j
            : cue === 11021
              ? 105.05 + 1.25 * j
              : start + ((end - start) * j) / lines.length;
        return stamp(at) + line;
      });
    })
    .join("\n");
}
export async function capture(app, source, work, v16 = false, natural = false) {
  const song = {
    ...source,
    syncedLyrics: demoLyrics(source.syncedLyrics, v16, natural),
  };
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--force-device-scale-factor=3", "--window-size=480,900"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 393, height: 766 },
      deviceScaleFactor: 3,
      serviceWorkers: "block",
    });
    await page.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.hostname === "demo.test")
        return r.fulfill({
          path: join(app, u.pathname === "/" ? "index.html" : u.pathname),
        });
      if (u.hostname === "lrclib.net")
        return r.fulfill({ json: u.pathname.includes("search") ? [] : song });
      if (u.hostname === "itunes.apple.com")
        return r.fulfill({ json: { results: [] } });
      return r.abort();
    });
    await page.addInitScript(() =>
      localStorage.setItem(
        "display",
        JSON.stringify({
          musicTipDismissed: true,
          syncTipDismissed: true,
          lyricLead: 0.5,
          size: 23,
        }),
      ),
    );
    const recents = [
      {
        id: 8334305,
        trackName: "青花瓷",
        artistName: "Jay Chou",
        duration: 238,
      },
      {
        id: 30386387,
        trackName: "但愿人长久",
        artistName: "王菲",
        duration: 261,
      },
      {
        id: 12486578,
        trackName: "稻香",
        artistName: "Jay Chou",
        duration: 223,
      },
      {
        id: 8333720,
        trackName: "千里之外",
        artistName: "Jay Chou",
        duration: 254,
      },
    ];
    await page.addInitScript(
      (items) => localStorage.setItem("recent", JSON.stringify(items)),
      recents,
    );
    await page.goto("https://demo.test/");
    await page.getByText("Recent", { exact: true }).waitFor();
    await page.waitForTimeout(350);

    if ((await page.locator("body").innerText()).includes("菊花台"))
      throw Error("Target in recents");
    const field = page.getByRole("combobox");
    await field.click();
    const query = "ju hua tai";
    for (let i = 0; i <= query.length; i++) {
      if (i) await field.pressSequentially(query[i - 1]);
      await page.waitForTimeout(i === query.length ? 700 : 80);
      await page.screenshot({ path: join(work, "q" + i + ".png") });
    }

    if (!(await page.locator("body").innerText()).includes("菊花台"))
      throw Error("No search result");
    await page.evaluate(() => localStorage.setItem("resume:8328220", "98"));
    await page.goto("https://demo.test/?song=8328220");
    const target = page.locator(".lyrics button.active + button .part").nth(2);
    await target.waitFor();
    await page.waitForTimeout(1000);
    const box = await target.boundingBox();
    if (!box) throw Error("Lyric tap target is hidden");
    const tapPoint = {
      x: Math.round(2 * box.x + box.width),
      y: Math.round(114 + 2 * box.y + box.height),
    };
    const session = await page.context().newCDPSession(page);
    const frames = [];
    const movements = natural
      ? [4.45, 7.04, 10.49]
      : v16
        ? [1.95, 3.62, 5.29]
        : [1.95, 3.2, 4.45, 5.7];
    let start;
    session.on("Page.screencastFrame", (e) => {
      session
        .send("Page.screencastFrameAck", { sessionId: e.sessionId })
        .catch(() => {});
      if (!start) return;
      const t = e.metadata.timestamp - start;
      if (t < 0) return;
      // Preserve every frame during movements and sample the idle player at 10 fps.
      if (
        t > 0.85 &&
        !movements.some((c) => Math.abs(t - c) < 0.6) &&
        t - frames.at(-1) < 0.095
      )
        return;
      writeFileSync(
        join(work, "f" + frames.length + ".jpg"),
        Buffer.from(e.data, "base64"),
      );
      frames.push(t);
    });
    await session.send("Page.startScreencast", {
      format: "jpeg",
      quality: 98,
      maxWidth: 1179,
      maxHeight: 2298,
      everyNthFrame: 1,
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(work, "still.png") });
    start = Date.now() / 1000;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(natural ? 15200 : 8200);
    await session.send("Page.stopScreencast");
    if (!frames.length || frames.at(-1) < (natural ? 14.7 : 7.7))
      throw Error("Incomplete lyric recording");
    const { width, height } = await sharp(join(work, "f0.jpg")).metadata();
    if (width !== 1179 || height !== 2298)
      throw Error("Unexpected Chrome capture size: " + width + "x" + height);
    return { frames, tapPoint, query };
  } finally {
    await browser.close();
  }
}
