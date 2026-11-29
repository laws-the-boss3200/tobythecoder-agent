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

const BOLTS: Array<{ left: string; height: string; delay: string }> = [
  { left: "18%", height: "65%", delay: "-1s" },
  { left: "37%", height: "90%", delay: "-3s" },
  { left: "55%", height: "75%", delay: "-2s" },
  { left: "72%", height: "80%", delay: "-4s" },
  { left: "84%", height: "70%", delay: "-2.5s" },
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
      {BOLTS.map((bolt, index) => (
        <span
          key={`bolt-${index}`}
          className="lightning-bolt"
          style={{
            left: bolt.left,
            height: bolt.height,
            animationDelay: bolt.delay,
          }}
        />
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
