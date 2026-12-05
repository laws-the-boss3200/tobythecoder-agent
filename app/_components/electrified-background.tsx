"use client";

const TREES: Array<{ left: string; height: number; delay: string }> = [
  { left: "3%", height: 120, delay: "-3s" },
  { left: "8%", height: 170, delay: "-5s" },
  { left: "14%", height: 140, delay: "-1s" },
  { left: "22%", height: 180, delay: "-4s" },
  { left: "31%", height: 130, delay: "-2s" },
  { left: "46%", height: 190, delay: "-3.5s" },
  { left: "58%", height: 150, delay: "-6s" },
  { left: "67%", height: 175, delay: "-2.5s" },
  { left: "78%", height: 145, delay: "-1.5s" },
  { left: "88%", height: 165, delay: "-4.5s" },
];

const SPIRES: Array<{ left: string; height: number; width: number; delay: string }> = [
  { left: "10%", height: 240, width: 38, delay: "-6s" },
  { left: "28%", height: 280, width: 28, delay: "-2s" },
  { left: "42%", height: 320, width: 34, delay: "-4s" },
  { left: "61%", height: 260, width: 30, delay: "-5s" },
  { left: "74%", height: 300, width: 42, delay: "-3s" },
  { left: "86%", height: 250, width: 26, delay: "-1s" },
];

// Jagged strikes drawn in a 60x240 box; each flashes on its own rhythm so the
// sky never looks like it is blinking in lockstep.
const BOLTS: Array<{
  left: string;
  height: number;
  delay: string;
  duration: string;
  path: string;
}> = [
  {
    left: "12%",
    height: 380,
    delay: "0s",
    duration: "6.4s",
    path: "M30 0 L20 52 L34 60 L18 118 L32 128 L14 190 L28 200 L12 240",
  },
  {
    left: "24%",
    height: 300,
    delay: "-2.1s",
    duration: "7.8s",
    path: "M30 0 L36 44 L22 52 L34 96 L20 108 L30 152 L18 164 L28 200",
  },
  {
    left: "43%",
    height: 440,
    delay: "-4.6s",
    duration: "8.6s",
    path: "M30 0 L18 40 L32 48 L16 92 L30 100 L12 148 L26 158 L10 210 L22 222 L8 240",
  },
  {
    left: "58%",
    height: 340,
    delay: "-1.2s",
    duration: "6.9s",
    path: "M30 0 L24 38 L38 46 L22 86 L36 96 L20 140 L34 150 L18 200",
  },
  {
    left: "71%",
    height: 400,
    delay: "-5.3s",
    duration: "9.1s",
    path: "M30 0 L40 46 L26 54 L38 102 L24 112 L36 164 L22 176 L30 240",
  },
  {
    left: "86%",
    height: 320,
    delay: "-3.3s",
    duration: "7.3s",
    path: "M30 0 L16 44 L30 52 L18 100 L32 110 L20 160 L32 170 L22 210",
  },
];

const EMBERS: Array<{ left: string; delay: string; duration: string }> = [
  { left: "12%", delay: "0s", duration: "14s" },
  { left: "18%", delay: "-5s", duration: "18s" },
  { left: "25%", delay: "-9s", duration: "15s" },
  { left: "32%", delay: "-2s", duration: "17s" },
  { left: "39%", delay: "-7s", duration: "13s" },
  { left: "45%", delay: "-4s", duration: "16s" },
  { left: "53%", delay: "-11s", duration: "19s" },
  { left: "60%", delay: "-6s", duration: "14s" },
  { left: "66%", delay: "-3s", duration: "16s" },
  { left: "72%", delay: "-8s", duration: "15s" },
  { left: "78%", delay: "-1s", duration: "17s" },
  { left: "85%", delay: "-10s", duration: "18s" },
];

export function ElectrifiedBackground() {
  return (
    <div className="electric-stage" aria-hidden>
      <div className="electric-sky" />
      <img
        alt=""
        className="absolute top-0 h-[78vh] w-full object-cover opacity-60 mix-blend-screen [mask-image:radial-gradient(75%_100%_at_72%_34%,#000_24%,transparent_78%)]"
        src="/hero/nebula.webp"
      />
      <div className="electric-rings" />
      <div className="electric-haze" />
      <div className="electric-ground" />
      <div className="electric-noise" />
      <div className="electric-ruins">
        {SPIRES.map((spire) => (
          <span
            key={`spire-${spire.left}`}
            className="obsidian-spire"
            style={{
              left: spire.left,
              height: `${spire.height}px`,
              width: `${spire.width}px`,
              animationDelay: spire.delay,
            }}
          />
        ))}
      </div>
      <div className="electric-forest">
        {TREES.map((tree) => (
          <span
            key={`tree-${tree.left}`}
            className="obsidian-tree"
            style={{
              left: tree.left,
              height: `${tree.height}px`,
              animationDelay: tree.delay,
            }}
          />
        ))}
      </div>
      <div className="electric-flash" />
      {BOLTS.map((bolt) => (
        <svg
          aria-hidden="true"
          className="lightning-bolt"
          key={`bolt-${bolt.left}`}
          preserveAspectRatio="none"
          style={{
            animationDelay: bolt.delay,
            animationDuration: bolt.duration,
            height: `${bolt.height}px`,
            left: bolt.left,
          }}
          viewBox="0 0 60 240"
        >
          <path d={bolt.path} />
        </svg>
      ))}
      {EMBERS.map((ember, index) => (
        <span
          key={`ember-${index}`}
          className="ember"
          style={{
            left: ember.left,
            animationDelay: ember.delay,
            animationDuration: ember.duration,
          }}
        />
      ))}
    </div>
  );
}
