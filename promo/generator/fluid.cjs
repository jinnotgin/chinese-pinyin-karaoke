const fs = require("node:fs"),
  fluid = require("js-synthesizer/libfluidsynth"),
  js = require("js-synthesizer");
js.Synthesizer.initializeWithFluidSynthModule(fluid);
js.waitForReady()
  .then(async () => {
    const syn = new js.Synthesizer();
    syn.init(48000, { gain: 0.4 });
    const bank = await syn.loadSFont(
      Uint8Array.from(fs.readFileSync(process.argv[2])).buffer,
    );
    syn.setChorusOn(false);
    syn.setReverbOn(true);
    syn.setReverb(0.38, 0.56, 0.85, 0.34);
    const tracks = JSON.parse(fs.readFileSync(0, "utf8"));
    const size = 48000 * Number(process.argv[3] || 32);
    for (const { program, pan, send, drums, events } of tracks) {
      const c = drums ? 9 : 0;
      syn.midiProgramSelect(c, bank, drums ? 128 : 0, program);
      syn.midiControl(c, 10, pan);
      syn.midiControl(c, 91, send);
      syn.midiControl(c, 7, 103);
      const block = [new Float32Array(128), new Float32Array(128)];
      const data = new Float32Array(size * 2);
      let k = 0;
      for (let i = 0; i < size; i += 128) {
        while (k < events.length && events[k][0] <= i + 64) {
          const [, key, v] = events[k++];
          if (v) syn.midiNoteOn(c, key, v);
          else syn.midiNoteOff(c, key);
        }
        syn.render(block);
        for (let j = 0; j < 128; j++) {
          data[2 * (i + j)] = block[0][j];
          data[2 * (i + j) + 1] = block[1][j];
        }
      }
      fs.writeFileSync(1, Buffer.from(data.buffer));
      syn.midiAllSoundsOff(c);
      for (let i = 0; i < 750; i++) syn.render(block);
    }
    syn.close();
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
