# Resonance

**Make sound feel like somewhere.**

Resonance is a local-first browser music studio. Step into a full-screen 3D room, orbit and zoom around the studio, play its pads, shape a loop in the 16-step sequencer, and move between four sound worlds.

## What works today

- Eight synthesized voices: kick, snare, closed/open hats, clap, 808 sub, chord stab, and mono lead
- UK Garage, 808 Bounce, and Club House groove presets with adjustable tempo and swing
- Per-track level controls, room reverb, tempo-synced delay, and a master limiter
- Official SoundCloud Widget API player for public tracks and playlists; stream volume is independent of the built-in sequencer
- A full-screen 3D studio in a brutalist, contemporary-masonry Berlin techno warehouse style, with coursed blockwork, shuttered-concrete piers, precast ceiling panels, exposed steel I-girders, cable runs, and deep-set steel-framed windows
- Locally hosted glTF set dressing: a portable radio on a concrete plinth and a concrete-and-wood transit bench
- A chrome dance pole centered on the dance floor, with playback-reactive accent lighting; the DJ station faces it from the foreground
- Two clickable, rotating DJ platters, an interactive four-channel mixer with animated level meters, and a playable 4×4 pad table
- Nighttime Berlin skyline scenery behind reflective glazing, multi-scale concrete grain, jointed polished-concrete flooring, and a warehouse HDRI for grounded material reflections
- Ambient occlusion, restrained bloom, and antialiasing for more grounded lighting and clearer scene edges
- An on-demand controls panel for the sequencer and settings; close it to return to the unobstructed room
- An eight-track, 16-step sequencer with live step editing, track mute, and project-compatible migration from older four-track loops
- Audio-clock playback and adjustable tempo (70–160 BPM)
- Master level control and a limiter on the output
- Four selectable visual worlds: The Loft, Observatory, Deep Sea, and Greenhouse, each with a restrained, material-inspired palette
- Automatic browser-local saving and portable JSON project export
- Spacebar transport shortcut, numbered pad keys, and reduced-motion support

Projects are stored in the browser under `resonance-project-v1`. No account or server is required.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), then press **Play** to enable audio. Browsers require a user gesture before audio can start.

## Stack

- [Next.js](https://github.com/vercel/next.js) and React for the app
- [React Three Fiber](https://github.com/pmndrs/react-three-fiber), [Drei](https://github.com/pmndrs/drei), and [Three.js](https://github.com/mrdoob/three.js) for the fixed 3D room
- [React Three Postprocessing](https://github.com/pmndrs/react-postprocessing) and [N8AO](https://github.com/N8python/n8ao) for ambient occlusion, bloom, and antialiasing
- [Tone.js](https://github.com/Tonejs/Tone.js) for synthesized instruments and audio-clock scheduling
- [SoundCloud Widget API](https://developers.soundcloud.com/docs/api/html5-widget) for embedded, user-selected streams without a client ID
- [Lucide](https://github.com/lucide-icons/lucide) for interface icons

## 3D asset credits

- [Boom Box](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/BoomBox), a [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) model from Khronos, served from the [Three.js examples model](https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/BoomBox.glb)
- [Bench_01](https://github.com/ToxSam/cc0-models-Polygonal-Mind/blob/main/projects/transit/Bench_01.glb), from Polygonal Mind's Transit collection in the [Open Source 3D Assets registry](https://github.com/ToxSam/open-source-3D-assets), licensed CC0
- Warehouse HDRI from [pmndrs/assets](https://github.com/pmndrs/assets/tree/main/src/hdri), sourced from [Poly Haven](https://polyhaven.com/hdris) and licensed [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

The project pattern is serializable and separate from the audio engine. Tone.js schedules notes against its transport clock; React state drives the controls and visual playhead, not the sound timing. The 3D scene starts from a composed camera, adapts its framing to the screen, and updates its spectrum and pad lights in the render loop.

SoundCloud playback is provided by its official embedded player and is mixed by the browser alongside the local Tone.js instruments. The supplied Vogue track loads as the default without autoplay; start it from the embedded player. Its stream volume is separate from Resonance's master control; no SoundCloud credentials or user account data are stored. SoundCloud's cross-origin player exposes playback position, not waveform data, so its timeline animates the room lights, mixer meters, platter, pads, and wall spectrum; built-in instruments continue to drive the scene from Tone.js analyser data.

## Roadmap

Next up: custom sample import and trimming, synth and mixer controls, project history, performance mode, and shared sessions.
