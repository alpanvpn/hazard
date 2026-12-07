(function (root) {
  'use strict';

  // Real hardware-calibrated SGU profiles (measured from car recordings & unit WAVs).
  // Uses phase-locked Chebyshev compression-driver harmonic synthesis (zero aliasing,
  // zero sawtooth/PWM 8-bit fizz) + warm horn throat biquads.
  const SGU_SPECS = {
    hazard: {
      // Measured from Premier Hazard 7007 video (V3) + model/hazard/*.wav
      harmLo: [1.0, 0.06, 0.36, 0.06, 0.04, 0.015],
      harmMid: [1.0, 0.08, 0.14, 0.02, 0.01, 0.0],
      harmHi: [1.0, 0.06, 0.015, 0.004, 0.0, 0.0],
      fLoHarm: 620,
      fHiHarm: 1380,
      // Fallback horn synth (real horn plays clean/hazard_horn.wav seamlessly)
      hornMode: 'hazard_chirp',
      hornLo: 535,
      hornHi: 1120,
      hornRateHz: 11.8,
      hornHarms: [1.0, 0.48, 0.22, 0.06, 0.02, 0.0],
      hornHpHz: 210,
      hornPeakHz: 1180,
      hornPeakQ: 1.05,
      hornPeakDb: 3.0,
      hornLpHz: 4600,
      sirenHpHz: 155,
      sirenPeakHz: 1380,
      sirenPeakQ: 0.95,
      sirenPeakDb: 2.6,
      sirenLpHz: 5200,
      preDrive: 1.06,
      busDrive: 1.12,
      shortHz: 920,
      wail: { lo: 550, hi: 1780, cycle: 3.9, upFrac: 0.43, mode: 'wail' },
      yelp: { lo: 560, hi: 1765, cycle: 0.315, upFrac: 0.5, mode: 'yelp' },
      hilo: { lo: 660, hi: 1110, half: 0.47 },
      phaser: { lo: 545, hi: 1755, cycle: 0.064, upFrac: 0.5, mode: 'pulsar' },
      man: {
        lo: 510,
        start: 510,
        hi: 1780,
        floor: 360,
        climbHzPerSec: 780,
        fallHzPerSec: 740,
        sharpClimbHzPerSec: 1550,
        sharpFallHzPerSec: 980,
        rampSec: 1.75,
        sharpRampSec: 0.82,
        coastSec: 2.35,
        pumpFloor: 580,
      },
    },
    hazard_alpan: {
      // Measured from model/alpan/*.wav
      harmLo: [1.0, 0.025, 0.16, 0.01, 0.008, 0.0],
      harmMid: [1.0, 0.06, 0.06, 0.008, 0.003, 0.0],
      harmHi: [1.0, 0.095, 0.014, 0.002, 0.0, 0.0],
      fLoHarm: 700,
      fHiHarm: 1350,
      hornMode: 'steady_horn',
      hornLo: 745,
      hornHi: 690,
      hornRateHz: 0,
      hornHarms: [1.0, 0.14, 0.14, 0.04, 0.015, 0.0],
      hornHpHz: 200,
      hornPeakHz: 1100,
      hornPeakQ: 1.0,
      hornPeakDb: 2.8,
      hornLpHz: 4500,
      sirenHpHz: 155,
      sirenPeakHz: 1320,
      sirenPeakQ: 0.95,
      sirenPeakDb: 2.4,
      sirenLpHz: 5000,
      preDrive: 1.06,
      busDrive: 1.12,
      shortHz: 860,
      wail: { lo: 540, hi: 1525, cycle: 2.45, upFrac: 0.44, mode: 'wail' },
      yelp: { lo: 455, hi: 820, cycle: 0.42, upFrac: 0.5, mode: 'yelp' },
      hilo: { lo: 565, hi: 775, half: 0.44 },
      phaser: { lo: 880, hi: 1210, cycle: 0.085, upFrac: 0.5, mode: 'pulsar' },
      man: {
        lo: 480,
        start: 480,
        hi: 1560,
        floor: 340,
        climbHzPerSec: 720,
        fallHzPerSec: 690,
        sharpClimbHzPerSec: 1450,
        sharpFallHzPerSec: 920,
        rampSec: 1.65,
        sharpRampSec: 0.75,
        coastSec: 2.1,
        pumpFloor: 540,
      },
    },
    elina: {
      // Measured from V1 (Skoda Elina video) + slightly coarser/lower MAN tuning
      harmLo: [1.0, 0.14, 0.30, 0.05, 0.06, 0.015],
      harmMid: [1.0, 0.10, 0.18, 0.03, 0.03, 0.0],
      harmHi: [1.0, 0.05, 0.09, 0.015, 0.02, 0.0],
      fLoHarm: 620,
      fHiHarm: 1050,
      hornMode: 'steady_horn',
      hornLo: 940,
      hornHi: 920,
      hornRateHz: 0,
      hornHarms: [1.0, 0.11, 0.16, 0.07, 0.05, 0.015],
      hornHpHz: 210,
      hornPeakHz: 1450,
      hornPeakQ: 1.05,
      hornPeakDb: 3.0,
      hornLpHz: 4800,
      sirenHpHz: 155,
      sirenPeakHz: 1360,
      sirenPeakQ: 0.95,
      sirenPeakDb: 2.7,
      sirenLpHz: 5000,
      preDrive: 1.12,
      busDrive: 1.14,
      shortHz: 910,
      wail: { lo: 450, hi: 1850, cycle: 4.3, upFrac: 0.44, mode: 'wail' },
      yelp: { lo: 440, hi: 1540, cycle: 0.36, upFrac: 0.5, mode: 'yelp' },
      hilo: { lo: 765, hi: 1075, half: 0.50 },
      phaser: { lo: 440, hi: 1840, cycle: 0.145, upFrac: 0.5, mode: 'pulsar' },
      man: {
        lo: 375,
        start: 375,
        hi: 1480,
        floor: 270,
        climbHzPerSec: 700,
        fallHzPerSec: 660,
        sharpClimbHzPerSec: 1320,
        sharpFallHzPerSec: 840,
        rampSec: 1.85,
        sharpRampSec: 0.9,
        coastSec: 2.2,
        pumpFloor: 440,
      },
    },
    grach: {
      // Measured from V2 (UAZ Military Police) + slightly lower/coarser MAN tuning
      harmLo: [1.0, 0.12, 0.26, 0.045, 0.035, 0.01],
      harmMid: [1.0, 0.09, 0.15, 0.025, 0.015, 0.0],
      harmHi: [1.0, 0.045, 0.05, 0.01, 0.008, 0.0],
      fLoHarm: 500,
      fHiHarm: 1040,
      hornMode: 'steady_horn',
      hornLo: 825,
      hornHi: 792,
      hornRateHz: 0,
      hornHarms: [1.0, 0.36, 0.08, 0.025, 0.01, 0.0],
      hornHpHz: 185,
      hornPeakHz: 1120,
      hornPeakQ: 1.0,
      hornPeakDb: 2.8,
      hornLpHz: 4600,
      sirenHpHz: 140,
      sirenPeakHz: 1020,
      sirenPeakQ: 0.9,
      sirenPeakDb: 2.5,
      sirenLpHz: 4600,
      preDrive: 1.13,
      busDrive: 1.15,
      shortHz: 800,
      wail: { lo: 515, hi: 1850, cycle: 4.0, upFrac: 0.44, mode: 'wail' },
      yelp: { lo: 420, hi: 1620, cycle: 0.48, upFrac: 0.5, mode: 'yelp' },
      hilo: { lo: 590, hi: 860, half: 0.48 },
      phaser: { lo: 710, hi: 1255, cycle: 0.23, upFrac: 0.5, mode: 'yelp' },
      man: {
        lo: 330,
        start: 330,
        hi: 1390,
        floor: 215,
        climbHzPerSec: 670,
        fallHzPerSec: 630,
        sharpClimbHzPerSec: 1260,
        sharpFallHzPerSec: 820,
        rampSec: 1.8,
        sharpRampSec: 0.88,
        coastSec: 2.15,
        pumpFloor: 380,
      },
    },
  };

  const DEFAULT_MELODY_NOTES = [600, 1000, 800, 1200];
  const TONE_NAME = {
    1: 'wail',
    2: 'yelp',
    3: 'hilo',
    4: 'phaser',
    5: 'melody',
  };

  const TWO_PI = Math.PI * 2;

  // Band-limited additive wavetable oscillator using angle-addition Chebyshev recurrence.
  // Harmonics automatically roll off gently before Nyquist -> zero aliasing.
  function renderHornWave(phase01, hz, sr, harms) {
    const w = TWO_PI * phase01;
    const s1 = Math.sin(w);
    const c1 = Math.cos(w);
    const nyqLimit = sr * 0.42;

    let sum = harms[0] * s1;
    let sPrev = s1;
    let cPrev = c1;

    for (let k = 2; k <= 6; k++) {
      const sNext = sPrev * c1 + cPrev * s1;
      const cNext = cPrev * c1 - sPrev * s1;
      sPrev = sNext;
      cPrev = cNext;

      const amp = harms[k - 1];
      if (!amp || amp < 1e-4) continue;
      const hHz = hz * k;
      if (hHz >= nyqLimit) break;
      // Softly fade last octave before Nyquist
      const fade = hHz > nyqLimit * 0.75 ? (nyqLimit - hHz) / (nyqLimit * 0.25) : 1;
      sum += amp * fade * sNext;
    }
    return sum * 0.84;
  }

  function interpHarmonics(spec, hz, out) {
    const lo = spec.fLoHarm;
    const hi = spec.fHiHarm;
    const mid = (lo + hi) * 0.5;
    if (hz <= lo) {
      for (let i = 0; i < 6; i++) out[i] = spec.harmLo[i];
    } else if (hz >= hi) {
      for (let i = 0; i < 6; i++) out[i] = spec.harmHi[i];
    } else if (hz < mid) {
      const t = (hz - lo) / Math.max(1, mid - lo);
      for (let i = 0; i < 6; i++) {
        out[i] = spec.harmLo[i] + (spec.harmMid[i] - spec.harmLo[i]) * t;
      }
    } else {
      const t = (hz - mid) / Math.max(1, hi - mid);
      for (let i = 0; i < 6; i++) {
        out[i] = spec.harmMid[i] + (spec.harmHi[i] - spec.harmMid[i]) * t;
      }
    }
  }

  function evalSweepHz(spec, phase01) {
    const u = phase01 - Math.floor(phase01);
    const upFrac = spec.upFrac || 0.5;
    let norm;
    if (spec.mode === 'wail') {
      if (u < upFrac) {
        const r = u / upFrac;
        const logRise = Math.log(1 + 2.2 * r) / Math.log(3.2);
        const smooth = 0.5 - 0.5 * Math.cos(Math.PI * r);
        norm = logRise * 0.55 + smooth * 0.45;
      } else {
        const d = (u - upFrac) / (1 - upFrac);
        norm = Math.pow(1 - d, 1.28);
      }
    } else if (spec.mode === 'pulsar') {
      norm = u < 0.5 ? u * 2 : 2 * (1 - u);
    } else {
      const tri = u < 0.5 ? u * 2 : 2 * (1 - u);
      const sine = 0.5 - 0.5 * Math.cos(TWO_PI * u);
      norm = tri * 0.5 + sine * 0.5;
    }
    return spec.lo * Math.pow(spec.hi / spec.lo, norm);
  }

  // Normalized Audio EQ Cookbook Biquads
  function createBiquad() {
    return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }

  function resetBiquad(b) {
    b.x1 = 0;
    b.x2 = 0;
    b.y1 = 0;
    b.y2 = 0;
  }

  function setBiquadHp(b, sr, fc, Q) {
    const w0 = (TWO_PI * Math.min(sr * 0.42, Math.max(40, fc))) / sr;
    const cs = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.max(0.3, Q));
    const a0 = 1 + alpha;
    b.b0 = (1 + cs) / 2 / a0;
    b.b1 = -(1 + cs) / a0;
    b.b2 = (1 + cs) / 2 / a0;
    b.a1 = (-2 * cs) / a0;
    b.a2 = (1 - alpha) / a0;
  }

  function setBiquadLp(b, sr, fc, Q) {
    const w0 = (TWO_PI * Math.min(sr * 0.42, Math.max(120, fc))) / sr;
    const cs = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.max(0.3, Q));
    const a0 = 1 + alpha;
    b.b0 = (1 - cs) / 2 / a0;
    b.b1 = (1 - cs) / a0;
    b.b2 = (1 - cs) / 2 / a0;
    b.a1 = (-2 * cs) / a0;
    b.a2 = (1 - alpha) / a0;
  }

  function setBiquadPeak(b, sr, fc, Q, gainDb) {
    const A = Math.pow(10, gainDb / 40);
    const w0 = (TWO_PI * Math.min(sr * 0.42, Math.max(80, fc))) / sr;
    const cs = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.max(0.3, Q));
    const a0 = 1 + alpha / A;
    b.b0 = (1 + alpha * A) / a0;
    b.b1 = (-2 * cs) / a0;
    b.b2 = (1 - alpha * A) / a0;
    b.a1 = (-2 * cs) / a0;
    b.a2 = (1 - alpha / A) / a0;
  }

  function runBiquad(b, x) {
    const y = b.b0 * x + b.b1 * b.x1 + b.b2 * b.x2 - b.a1 * b.y1 - b.a2 * b.y2;
    b.x2 = b.x1;
    b.x1 = x;
    b.y2 = b.y1;
    b.y1 = y;
    return y;
  }

  function makeHornChain() {
    return {
      hp: createBiquad(),
      peak: createBiquad(),
      lp: createBiquad(),
    };
  }

  function configureChain(ch, sr, hpHz, peakHz, peakQ, peakDb, lpHz) {
    setBiquadHp(ch.hp, sr, hpHz, 0.72);
    setBiquadPeak(ch.peak, sr, peakHz, peakQ, peakDb);
    setBiquadLp(ch.lp, sr, lpHz, 0.72);
  }

  function resetChain(ch) {
    resetBiquad(ch.hp);
    resetBiquad(ch.peak);
    resetBiquad(ch.lp);
  }

  function runChain(ch, x) {
    return runBiquad(ch.lp, runBiquad(ch.peak, runBiquad(ch.hp, x)));
  }

  class HazardSynth {
    constructor(sr) {
      this.sr = sr;
      this.s = {
        power: false,
        tone: 0,
        selectedTone: 1,
        man: 'off',
        manHeld: false,
        manSeq: 0,
        horn: false,
        hornDuck: false,
        mute: false,
      };
      this.sgu = 'hazard';
      this.silverOpts = {
        speaker: 'hazard',
        analog: false,
        powerLevel: 100,
      };
      this.hazardManSharp = false;
      this.manResponse = 'sharp';
      this.duckingEnabled = false;

      // Single tight phase-locked oscillators per voice (no artificial synth chorus)
      this.sirenPh = 0;
      this.manPh = 0;
      this.hornPh = 0;
      this.hornLfo = 0;
      this.shortPh = 0;
      this.driftT = 0;

      // Scratch harmonic arrays
      this.sirenHarms = [1, 0, 0, 0, 0, 0];
      this.manHarms = [1, 0, 0, 0, 0, 0];

      // Per-voice compression-horn acoustic chains
      this.sirenChain = makeHornChain();
      this.manChain = makeHornChain();
      this.hornChain = makeHornChain();

      // Independent LFO clocks
      this.clocks = { wail: 0, yelp: 0, phaser: 0 };
      this.activeToneName = '';
      this.hiloState = 1;
      this.hiloTimer = 0;
      this.hiloSmoothHz = 672;
      this.melodyT = 0;

      // MAN frequency & turbine physics state
      this.manLo = 510;
      this.manHi = 1780;
      this.manSpeed = 1.0;
      this.manCustomRange = false;
      this.melodyNotes = DEFAULT_MELODY_NOTES.slice();
      this.melodyStepDur = 0.22;
      this.melodySharp = false;
      this.melodyIsSweep = true;

      this.mf = 510;
      this.manDir = 1;
      this.lastManSeq = 0;
      this.manEnv = 0;
      this.manHoldTime = 0;
      this.manWasHeld = false;
      this.manReleaseStartHz = 510;
      this.manReleaseStartEnv = 0;
      this.manReleaseSec = 0;
      this.manCoastDur = 1.0;
      this.manTimeSinceRelease = 99;
      this.manDipTargetHz = 0;
      this.manDipRemaining = 0;

      // Short chirp state
      this.shortRemaining = 0;
      this.shortTotal = 0;

      // Voice envelopes
      this.bgGain = 0;
      this.manGain = 0;
      this.hornGain = 0;
      this.gm = 1;
      this.hornWas = false;
      this.hornHoldSec = 0;
      this.hornRelSec = 0;
      this.hornLastHz = 792;

      this.currentHz = 0;
      this.statN = 0;
      this.statPeak = 0;
      this.onStat = null;

      const k = (sec) => 1 - Math.exp(-1 / (Math.max(0.0005, sec) * sr));
      this.kBgOn = k(0.008);
      this.kBgDuck = k(0.012);
      this.kBgHornOverride = k(0.0035);
      this.kBgOff = k(0.022);
      // Smooth horn driver swell at MAN onset + gentle damper on release
      this.kManOn = k(0.032);
      this.kManOff = k(0.055);
      // Sharp MAN onset & sharp MAN cutoff (default on STANDBY)
      this.kManOnSharp = k(0.003);
      this.kManOffSharp = k(0.008);
      this.kHornOn = k(0.005);
      this.kHornOff = k(0.020);
      this.kMute = k(0.006);

      this.syncFilters();
    }

    getSpec() {
      return SGU_SPECS[this.sgu] || SGU_SPECS.hazard;
    }

    syncFilters() {
      const spec = this.getSpec();
      configureChain(
        this.sirenChain,
        this.sr,
        spec.sirenHpHz,
        spec.sirenPeakHz,
        spec.sirenPeakQ,
        spec.sirenPeakDb,
        spec.sirenLpHz
      );
      configureChain(
        this.manChain,
        this.sr,
        spec.sirenHpHz,
        spec.sirenPeakHz,
        spec.sirenPeakQ,
        spec.sirenPeakDb,
        spec.sirenLpHz
      );
      configureChain(
        this.hornChain,
        this.sr,
        spec.hornHpHz,
        spec.hornPeakHz,
        spec.hornPeakQ,
        spec.hornPeakDb,
        spec.hornLpHz
      );
    }

    getManBounds() {
      const spec = this.getSpec();
      const isAnalog = Boolean(this.hazardManSharp || this.silverOpts.analog);
      if (this.manCustomRange) {
        const span = Math.max(80, this.manHi - this.manLo);
        const climbBase = isAnalog ? spec.man.sharpClimbHzPerSec : spec.man.climbHzPerSec;
        const fallBase = isAnalog ? spec.man.sharpFallHzPerSec : spec.man.fallHzPerSec;
        return {
          lo: this.manLo,
          start: this.manLo,
          hi: this.manHi,
          floor: Math.max(210, Math.min(360, this.manLo * 0.72)),
          pumpFloor: Math.min(this.manHi, this.manLo + span * 0.14),
          climbHzPerSec: Math.max(220, climbBase * (span / 1200)),
          fallHzPerSec: Math.max(220, fallBase * (span / 1200)),
          rampSec: spec.man.rampSec,
          coastSec: spec.man.coastSec,
        };
      }
      return {
        lo: isAnalog ? Math.max(360, spec.man.lo * 0.88) : spec.man.lo,
        start: isAnalog ? Math.max(360, spec.man.start * 0.88) : spec.man.start,
        hi: spec.man.hi,
        floor: spec.man.floor,
        pumpFloor: spec.man.pumpFloor,
        climbHzPerSec: isAnalog ? spec.man.sharpClimbHzPerSec : spec.man.climbHzPerSec,
        fallHzPerSec: isAnalog ? spec.man.sharpFallHzPerSec : spec.man.fallHzPerSec,
        rampSec: isAnalog ? spec.man.sharpRampSec : spec.man.rampSec,
        coastSec: spec.man.coastSec,
      };
    }

    message(m) {
      if (!m) return;
      if (m.type === 'state') {
        Object.assign(this.s, m.s);
      } else if (m.type === 'sgu') {
        const next = SGU_SPECS[m.id] ? m.id : 'hazard';
        if (next !== this.sgu) {
          this.sgu = next;
          this.reset();
        }
      } else if (m.type === 'silverOpts') {
        if (typeof m.analog === 'boolean') this.silverOpts.analog = m.analog;
        if (typeof m.powerLevel === 'number') this.silverOpts.powerLevel = m.powerLevel;
      } else if (m.type === 'hazardManMode') {
        this.hazardManSharp = Boolean(m.sharp);
      } else if (m.type === 'manResponse') {
        this.manResponse = m.mode === 'smooth' ? 'smooth' : 'sharp';
      } else if (m.type === 'ducking') {
        this.duckingEnabled = Boolean(m.enabled);
      } else if (m.type === 'melodyConfig') {
        if (typeof m.fMin === 'number' && Number.isFinite(m.fMin)) {
          this.manLo = Math.max(300, Math.min(2000, m.fMin));
        }
        if (typeof m.fMax === 'number' && Number.isFinite(m.fMax)) {
          this.manHi = Math.max(this.manLo + 40, Math.min(2400, m.fMax));
        }
        if (typeof m.customRange === 'boolean') {
          this.manCustomRange = m.customRange;
        }
        if (typeof m.speed === 'number' && Number.isFinite(m.speed)) {
          this.manSpeed = Math.max(0.5, Math.min(2.5, m.speed));
        }
        if (Array.isArray(m.notes) && m.notes.length >= 2) {
          const clean = [];
          for (let i = 0; i < Math.min(10, m.notes.length); i++) {
            const v = Number(m.notes[i]);
            if (Number.isFinite(v)) clean.push(Math.max(250, Math.min(2400, v)));
          }
          if (clean.length >= 2) this.melodyNotes = clean;
        }
        if (typeof m.stepMs === 'number' && Number.isFinite(m.stepMs)) {
          this.melodyStepDur = Math.max(0.06, Math.min(1.5, m.stepMs / 1000));
        }
        if (typeof m.sharp === 'boolean') this.melodySharp = m.sharp;
        if (typeof m.isSweep === 'boolean') this.melodyIsSweep = m.isSweep;
      } else if (m.type === 'short') {
        const dur = Math.floor(this.sr * 0.18);
        this.shortTotal = dur;
        this.shortRemaining = dur;
        this.shortPh = 0;
      } else if (m.type === 'restartCycle') {
        this.clocks.phaser = 0;
        this.clocks.wail = 0;
        this.clocks.yelp = 0;
        this.hiloTimer = 0;
        this.hiloState = 1;
      } else if (m.type === 'reset') {
        this.reset();
      }
    }

    reset() {
      const bounds = this.getManBounds();
      const spec = this.getSpec();
      this.sirenPh = 0;
      this.manPh = 0;
      this.hornPh = 0;
      this.hornLfo = 0;
      this.shortPh = 0;
      resetChain(this.sirenChain);
      resetChain(this.manChain);
      resetChain(this.hornChain);
      this.syncFilters();
      this.clocks = { wail: 0, yelp: 0, phaser: 0 };
      this.activeToneName = '';
      this.hiloState = 1;
      this.hiloTimer = 0;
      this.hiloSmoothHz = spec.hilo.lo;
      this.melodyT = 0;
      this.mf = bounds.lo;
      this.manDir = 1;
      this.lastManSeq = 0;
      this.manEnv = 0;
      this.manHoldTime = 0;
      this.manWasHeld = false;
      this.manReleaseStartHz = bounds.lo;
      this.manReleaseStartEnv = 0;
      this.manReleaseSec = 0;
      this.manCoastDur = 1.0;
      this.manTimeSinceRelease = 99;
      this.manDipTargetHz = 0;
      this.manDipRemaining = 0;
      this.shortRemaining = 0;
      this.bgGain = 0;
      this.manGain = 0;
      this.hornGain = 0;
      this.hornWas = false;
      this.hornHoldSec = 0;
      this.hornRelSec = 0;
      this.hornLastHz = spec.hornHi;
      this.currentHz = 0;
    }

    render(out) {
      const n = out.length;
      const sr = this.sr;
      const dt = 1 / sr;
      const s = this.s;
      const spec = this.getSpec();
      const isAnalogMan = Boolean(this.hazardManSharp || this.silverOpts.analog);
      const bounds = this.getManBounds();
      const lo = bounds.lo;
      const hi = bounds.hi;
      const tailFloor = bounds.floor;
      const speed = this.manSpeed || 1.0;

      const muteT = s.power && !s.mute ? 1 : 0;
      const hornActive = Boolean(s.power && s.horn && !s.mute);
      if (hornActive && !this.hornWas) {
        this.hornHoldSec = 0;
        this.hornRelSec = 0;
        // Start Hazard chirp cleanly right from lower chest or mid rise so short taps have instant snap
        this.hornLfo = 0.08;
      } else if (!hornActive && this.hornWas) {
        this.hornRelSec = 0;
      }
      this.hornWas = hornActive;

      const bgToneName = s.power && s.tone > 0 ? TONE_NAME[s.tone] || 'wail' : '';
      if (bgToneName !== this.activeToneName) {
        if (bgToneName === '') {
          this.clocks = { wail: 0, yelp: 0, phaser: 0 };
          this.hiloTimer = 0;
          this.hiloState = 1;
        }
        this.activeToneName = bgToneName;
        this.melodyT = 0;
      }

      const manManualHeld = Boolean(
        s.power && s.manHeld && (s.man === 'manual' || s.man === 'pa')
      );
      const sharpManMode = this.manResponse === 'sharp' && s.man !== 'pulsar';
      const seq = typeof s.manSeq === 'number' ? s.manSeq : 0;
      const newTapEvent = manManualHeld && (!this.manWasHeld || seq !== this.lastManSeq);
      this.lastManSeq = seq;

      if (newTapEvent) {
        this.manHoldTime = 0;
        const isRapidPump = this.manWasHeld || this.manTimeSinceRelease < 0.78;
        if (!isRapidPump || this.mf < tailFloor) {
          // Fresh onset straight from base frequency bounds.lo after pause
          this.mf = bounds.lo;
          this.manDir = 1;
          this.manDipRemaining = 0;
          this.melodyT = 0;
        } else {
          // Rapid millisecond pumping: retain pitch memory and increment Hz per tap along manDir
          this.mf = Math.max(lo, Math.min(hi, this.mf));
          if (this.melodyIsSweep) {
            const tapStepHz = Math.max(55, (hi - lo) * 0.068) * speed;
            if (this.manDir >= 0) {
              this.mf += tapStepHz;
              if (this.mf >= hi - 0.5) {
                this.mf = hi;
                this.manDir = -1;
              }
            } else {
              this.mf -= tapStepHz;
              if (this.mf <= lo + 0.5) {
                this.mf = lo;
                this.manDir = 1;
              }
            }
          }
          this.manDipRemaining = 0;
        }
      } else if (!manManualHeld && this.manWasHeld) {
        this.manReleaseStartHz = Math.max(tailFloor, this.mf);
        this.manReleaseStartEnv = Math.max(this.manEnv, this.manGain, 0.04);
        this.manReleaseSec = 0;
        this.manTimeSinceRelease = 0;
        this.manDipRemaining = 0;
        const spanDown = Math.max(80, this.manReleaseStartHz - tailFloor);
        const fallRate = Math.max(200, bounds.fallHzPerSec * Math.max(0.75, speed));
        this.manCoastDur = sharpManMode
          ? 0
          : this.melodyIsSweep
          ? Math.max(0.85, Math.min(2.95, spanDown / fallRate + 0.44))
          : 0.72;
      }
      this.manWasHeld = manManualHeld;

      let peak = 0;
      let blockHz = 0;
      const hiloGlideK = 1 - Math.exp(-dt / 0.004);

      for (let i = 0; i < n; i++) {
        this.driftT += dt;
        if (!manManualHeld) {
          this.manTimeSinceRelease += dt;
        }

        // 1) Background Siren Voice (WAIL / YELP / HILO / PULSAR / MELODY)
        let bgSample = 0;
        let bgHz = 0;
        const bgShouldSound = Boolean(s.power && bgToneName !== '');

        if (bgToneName !== '') {
          this.clocks.wail = (this.clocks.wail + dt / spec.wail.cycle) % 1000;
          this.clocks.yelp = (this.clocks.yelp + dt / spec.yelp.cycle) % 1000;
          this.clocks.phaser = (this.clocks.phaser + dt / spec.phaser.cycle) % 1000;
          this.hiloTimer += dt;
          if (this.hiloTimer >= spec.hilo.half) {
            this.hiloTimer -= spec.hilo.half;
            this.hiloState = this.hiloState ? 0 : 1;
          }

          if (bgToneName === 'wail') {
            bgHz = evalSweepHz(spec.wail, this.clocks.wail);
          } else if (bgToneName === 'yelp') {
            bgHz = evalSweepHz(spec.yelp, this.clocks.yelp);
          } else if (bgToneName === 'phaser') {
            bgHz = evalSweepHz(spec.phaser, this.clocks.phaser);
          } else if (bgToneName === 'hilo') {
            const targetHilo = this.hiloState ? spec.hilo.hi : spec.hilo.lo;
            this.hiloSmoothHz += (targetHilo - this.hiloSmoothHz) * hiloGlideK;
            bgHz = this.hiloSmoothHz;
          } else if (bgToneName === 'melody') {
            const notes = this.melodyNotes;
            const sd = this.melodyStepDur;
            const total = notes.length * sd;
            this.melodyT += dt;
            if (this.melodyT >= total) this.melodyT -= Math.floor(this.melodyT / total) * total;
            const seg = Math.min(notes.length - 1, (this.melodyT / sd) | 0);
            const u = (this.melodyT - seg * sd) / sd;
            if (this.melodySharp) {
              bgHz = notes[seg];
            } else {
              const ease = 0.5 - 0.5 * Math.cos(Math.PI * u);
              const f0 = notes[seg];
              const f1 = notes[(seg + 1) % notes.length];
              bgHz = f0 * Math.pow(f1 / f0, ease);
            }
          }

          const analogWobble = isAnalogMan
            ? 1 + 0.0022 * Math.sin(TWO_PI * 3.1 * this.driftT)
            : 1;
          const instHz = bgHz * analogWobble;
          const dtPh = Math.min(0.25, Math.max(1e-6, instHz * dt));
          this.sirenPh += dtPh;
          if (this.sirenPh >= 1) this.sirenPh -= Math.floor(this.sirenPh);

          interpHarmonics(spec, instHz, this.sirenHarms);
          const rawSiren = renderHornWave(this.sirenPh, instHz, sr, this.sirenHarms);
          const shaped = Math.tanh(rawSiren * spec.preDrive) / Math.tanh(spec.preDrive);
          bgSample = runChain(this.sirenChain, shaped);
        }

        const hornDuck = Boolean(s.power && s.hornDuck && !s.mute);
        const hornPriority = hornActive || hornDuck || this.shortRemaining > 0;
        const manOverride = manManualHeld || this.manEnv > 0.05;
        const bgTarget = !bgShouldSound
          ? 0
          : hornPriority
          ? 0
          : this.duckingEnabled && manOverride
          ? 0.22
          : 0.90;
        const bgRate =
          bgTarget > this.bgGain
            ? this.kBgOn
            : hornPriority
            ? this.kBgHornOverride
            : this.duckingEnabled && manOverride
            ? this.kBgDuck
            : this.kBgOff;
        this.bgGain += (bgTarget - this.bgGain) * bgRate;

        // 2) MAN Voice (Bidirectional up->down->up->down sweep + sharp or smooth envelope)
        let manSample = 0;
        let manHzOut = 0;

        if (manManualHeld) {
          this.manHoldTime += dt;
          if (this.melodyIsSweep) {
            if (this.manDipRemaining > 0) {
              this.manDipRemaining -= dt;
              const kDip = 1 - Math.exp(-dt / 0.022);
              this.mf += (this.manDipTargetHz - this.mf) * kDip;
              if (this.manDipRemaining <= 0) this.manDir = 1;
            } else if (this.manDir >= 0) {
              // Climb up toward ceiling hi, then flip direction down
              const climbRate = bounds.climbHzPerSec * speed;
              const distTop = Math.max(0, hi - this.mf);
              const topEase = distTop < 140 ? Math.max(0.32, distTop / 140) : 1.0;
              this.mf += climbRate * topEase * dt;
              if (this.mf >= hi - 0.5) {
                this.mf = hi;
                this.manDir = -1;
              }
            } else {
              // Descend toward lo, then flip direction up
              const fallRate = bounds.fallHzPerSec * speed;
              const distBot = Math.max(0, this.mf - lo);
              const botEase = distBot < 140 ? Math.max(0.32, distBot / 140) : 1.0;
              this.mf -= fallRate * botEase * dt;
              if (this.mf <= lo + 0.5) {
                this.mf = lo;
                this.manDir = 1;
              }
            }

            const wobble =
              1 + (isAnalogMan ? 0.005 : 0.002) * Math.sin(TWO_PI * 4.6 * this.manHoldTime);
            manHzOut = this.mf * wobble;
          } else {
            const notes = this.melodyNotes;
            const sd = this.melodyStepDur;
            const total = notes.length * sd;
            this.melodyT += dt;
            if (this.melodyT >= total) this.melodyT -= Math.floor(this.melodyT / total) * total;
            const seg = Math.min(notes.length - 1, (this.melodyT / sd) | 0);
            const u = (this.melodyT - seg * sd) / sd;
            if (this.melodySharp) {
              this.mf = notes[seg];
            } else {
              const ease = 0.5 - 0.5 * Math.cos(Math.PI * u);
              const f0 = notes[seg];
              const f1 = notes[(seg + 1) % notes.length];
              this.mf = f0 * Math.pow(f1 / f0, ease);
            }
            manHzOut = this.mf;
          }
          const kAttack = sharpManMode ? this.kManOnSharp : this.kManOn;
          this.manEnv += (0.94 - this.manEnv) * kAttack;
        } else if (sharpManMode) {
          // Sharp cutoff (~25ms click-free exponential stop) when MAN is released,
          // while latching pitch memory briefly so rapid millisecond taps climb higher each tap
          if (this.manEnv > 0.001) {
            this.manEnv += (0 - this.manEnv) * this.kManOffSharp;
            manHzOut = this.mf;
            if (this.manEnv <= 0.001) {
              this.manEnv = 0;
            }
          } else {
            this.manEnv = 0;
            manHzOut = this.mf;
          }
          if (this.manTimeSinceRelease >= 1.2) {
            this.mf = lo;
            this.manDir = 1;
          } else if (this.manTimeSinceRelease >= 0.55 && this.mf > lo) {
            this.mf = Math.max(lo, this.mf - 1200 * dt);
            if (this.mf <= lo + 0.5) {
              this.mf = lo;
              this.manDir = 1;
            }
          }
        } else {
          if (this.manEnv > 0.0005 && this.manReleaseSec < this.manCoastDur) {
            this.manReleaseSec += dt;
            const coastDur = Math.max(0.65, this.manCoastDur);
            const progress = Math.min(1, this.manReleaseSec / coastDur);

            if (!this.melodyIsSweep) {
              this.mf = Math.max(tailFloor, this.mf * Math.exp(-dt / 0.34));
              manHzOut = this.mf;
              // Continuous raised-cosine fade: zero slope at release AND zero slope at end
              this.manEnv = this.manReleaseStartEnv * 0.5 * (1 + Math.cos(Math.PI * progress));
            } else {
              // Continuous differential pitch coast-down toward tailFloor (zero snap)
              const fallRate = Math.max(200, bounds.fallHzPerSec * Math.max(0.75, speed));
              const lowDist = Math.max(0, this.mf - tailFloor);
              const lowEase = lowDist < 240 ? Math.max(0.25, lowDist / 240) : 1.0;
              this.mf = Math.max(tailFloor, this.mf - fallRate * lowEase * dt);

              const wobble = isAnalogMan
                ? 1 + 0.0045 * Math.sin(TWO_PI * 4.0 * this.manReleaseSec) * (1 - progress * 0.7)
                : 1;
              manHzOut = this.mf * wobble;

              // Raised-cosine tail envelope gently rolls off to zero with no hard gate cut
              this.manEnv = this.manReleaseStartEnv * 0.5 * (1 + Math.cos(Math.PI * progress));
            }

            if (progress >= 1) {
              this.mf = lo;
              this.manDir = 1;
              this.manEnv = 0;
            }
          } else {
            this.mf = lo;
            this.manDir = 1;
            this.manEnv = 0;
            manHzOut = this.mf;
          }
        }

        const manDuckTarget = !s.power
          ? 0
          : hornPriority
          ? 0
          : this.manEnv;
        const manRate =
          manDuckTarget > this.manGain
            ? sharpManMode
              ? this.kManOnSharp
              : this.kManOn
            : hornPriority
            ? this.kBgHornOverride
            : sharpManMode
            ? this.kManOffSharp
            : this.kManOff;
        this.manGain += (manDuckTarget - this.manGain) * manRate;

        if (this.manGain > 1e-4 && manHzOut > 60) {
          const dtM = Math.min(0.25, Math.max(1e-6, manHzOut * dt));
          this.manPh += dtM;
          if (this.manPh >= 1) this.manPh -= Math.floor(this.manPh);

          interpHarmonics(spec, manHzOut, this.manHarms);
          const rawMan = renderHornWave(this.manPh, manHzOut, sr, this.manHarms);
          const drive = spec.preDrive + (isAnalogMan ? 0.14 : 0);
          const shapedMan = Math.tanh(rawMan * drive) / Math.tanh(drive);
          manSample = runChain(this.manChain, shapedMan);
        }

        // 3) Real Electronic HORN / Крякалка (Per-SGU Hardware Profile)
        let hornSample = 0;
        const hornTarget = hornActive ? 0.96 : 0;
        this.hornGain +=
          (hornTarget - this.hornGain) * (hornActive ? this.kHornOn : this.kHornOff);
        if (hornActive) {
          this.hornHoldSec += dt;
        } else if (this.hornGain > 1e-4) {
          this.hornRelSec += dt;
        }

        if (this.hornGain > 1e-4) {
          let hornHz;
          if (spec.hornMode === 'hazard_chirp') {
            // Premier Hazard 7007 rapid chirp-horn (car video 00:00-04 + hazard/horn.wav)
            if (hornActive) {
              this.hornLfo += dt * spec.hornRateHz;
              if (this.hornLfo >= 1) this.hornLfo -= Math.floor(this.hornLfo);
            }
            const u = this.hornLfo;
            // Crisp asymmetric chirp: quick punch up, snappy sweep back down
            const shape = u < 0.46 ? u / 0.46 : 1 - (u - 0.46) / 0.54;
            const smoothed = shape * 0.65 + (0.5 - 0.5 * Math.cos(Math.PI * shape)) * 0.35;
            hornHz = spec.hornLo * Math.pow(spec.hornHi / spec.hornLo, smoothed);
            if (!hornActive) {
              hornHz *= Math.exp(-this.hornRelSec * 3.8);
            }
            this.hornLastHz = hornHz;
          } else {
            // Alpan (690 Hz), Elina (815 Hz), Grach (792 Hz) electronic кряк-horn
            const attackPitchEnv = Math.exp(-this.hornHoldSec / 0.022);
            const relDrop = hornActive ? 1 : Math.exp(-this.hornRelSec * 5.2);
            hornHz = (spec.hornHi + (spec.hornLo - spec.hornHi) * attackPitchEnv) * relDrop;
            this.hornLastHz = hornHz;
          }

          hornHz = Math.max(120, hornHz);
          const dtH = Math.min(0.25, Math.max(1e-6, hornHz * dt));
          this.hornPh += dtH;
          if (this.hornPh >= 1) this.hornPh -= Math.floor(this.hornPh);

          const rawHorn = renderHornWave(this.hornPh, hornHz, sr, spec.hornHarms);
          const hornDrive = spec.preDrive * 1.08;
          const hornPre = Math.tanh(rawHorn * hornDrive) / Math.tanh(hornDrive);
          hornSample = runChain(this.hornChain, hornPre);
        }

        // 4) Crisp Short Chirp
        let shortSample = 0;
        if (this.shortRemaining > 0 && s.power && !s.mute) {
          const p = 1 - this.shortRemaining / Math.max(1, this.shortTotal);
          const env = p < 0.08 ? p / 0.08 : p > 0.72 ? Math.max(0, (1 - p) / 0.28) : 1;
          const sHz = spec.shortHz * (1 + 0.22 * Math.sin(Math.PI * p));
          const dtS = Math.min(0.25, Math.max(1e-6, sHz * dt));
          this.shortPh += dtS;
          if (this.shortPh >= 1) this.shortPh -= Math.floor(this.shortPh);
          const sRaw = renderHornWave(this.shortPh, sHz, sr, spec.hornHarms);
          shortSample = sRaw * env * 0.85;
          this.shortRemaining--;
        }

        // 5) Clean Master Bus Mixer (transparent, dynamic compression-horn power)
        const summed =
          bgSample * this.bgGain * 0.88 +
          manSample * this.manGain * 0.92 +
          hornSample * this.hornGain * 0.96 +
          shortSample * 0.88;

        let mix = Math.tanh(summed * spec.busDrive) / Math.tanh(spec.busDrive);

        this.gm += (muteT - this.gm) * this.kMute;
        mix *= this.gm;
        if (mix > 0.95) mix = 0.95;
        else if (mix < -0.95) mix = -0.95;
        out[i] = mix;

        const a = mix < 0 ? -mix : mix;
        if (a > peak) peak = a;

        if (hornActive || this.hornGain > 0.25) {
          blockHz = this.hornLastHz;
        } else if (this.shortRemaining > 0) {
          blockHz = spec.shortHz;
        } else if (this.manGain > 0.04) {
          blockHz = manHzOut;
        } else if (this.bgGain > 0.04) {
          blockHz = bgHz;
        } else {
          blockHz = 0;
        }
      }

      this.currentHz = Math.round(blockHz);
      this.statPeak = Math.max(this.statPeak, peak);
      this.statN += n;
      if (this.statN >= sr / 25 && this.onStat) {
        const sounding =
          (this.bgGain > 0.04 ||
            this.manGain > 0.04 ||
            this.hornGain > 0.1 ||
            this.shortRemaining > 0) &&
          this.gm > 0.05 &&
          s.power;
        this.onStat({
          type: 'stat',
          f: sounding ? this.currentHz : 0,
          horn: this.hornGain > 0.35,
          klaxon: false,
          wolf: false,
          sounding,
          lvl: this.statPeak,
          rec: true,
        });
        this.statN = 0;
        this.statPeak = 0;
      }
    }
  }

  root.HazardSynth = HazardSynth;

  if (typeof registerProcessor === 'function' && typeof AudioWorkletProcessor !== 'undefined') {
    class HazardProcessor extends AudioWorkletProcessor {
      constructor() {
        super();
        this.syn = new HazardSynth(sampleRate);
        this.syn.onStat = (m) => this.port.postMessage(m);
        this.port.onmessage = (e) => this.syn.message(e.data);
      }
      process(inputs, outputs) {
        const out = outputs[0];
        if (out && out[0]) {
          this.syn.render(out[0]);
          for (let c = 1; c < out.length; c++) out[c].set(out[0]);
        }
        return true;
      }
    }
    registerProcessor('hazard-synth', HazardProcessor);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
