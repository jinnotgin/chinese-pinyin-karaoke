<template>
  <div class="record" aria-hidden="true">
    <div class="disc"><div></div></div>
    <svg viewBox="0 0 260 220" fill="none">
      <path
        d="M28 36q24 0 24-27 0 27 24 27-24 0-24 27 0-27-24-27M200 155q18 0 18-21 0 21 18 21-18 0-18 21 0-21-18-21"
        fill="var(--accent)"
      />
      <path
        d="M12 74h14m-7-7v14m190-54h20m-10-10v20M58 194h22m-11-11v22"
        stroke="white"
        stroke-width="2"
      />
      <ellipse
        cx="130"
        cy="110"
        rx="143"
        ry="41"
        transform="rotate(-31 130 110)"
        stroke="#ecdeff"
        stroke-width="1.2"
        stroke-dasharray="330 330"
        stroke-dashoffset="28"
      />
    </svg>
  </div>
</template>
<style>
.record {
  position: absolute;
  width: 310px;
  aspect-ratio: 26/22;
  right: 4%;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
}
.record svg {
  width: 100%;
  height: auto;
  position: relative;
}
.disc,
.disc div,
.disc div:after {
  position: absolute;
  inset: 10% 16%;
  border-radius: 50%;
  background:
    repeating-radial-gradient(#0000 0 2px, #fff1 2px 3px),
    conic-gradient(
      from 28deg,
      #171323,
      #574774,
      #120f1d 23%,
      #100f19 43%,
      #504365,
      #120e1d 74%,
      #201833
    );
  box-shadow:
    0 16px 30px #210e4980,
    inset 0 0 0 3px #161021;
}
.disc div {
  inset: 29%;
  background: linear-gradient(
    145deg,
    #ffe6a1,
    #f5838e 48%,
    #a16add 49%,
    #492478
  );
  box-shadow: none;
}
.disc div:after {
  content: '';
  inset: 44%;
  background: #1a1028;
}
</style>
