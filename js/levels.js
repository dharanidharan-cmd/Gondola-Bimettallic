(function (global) {
  'use strict';

  const LEVELS = [
    {
      id: 1,
      name: 'Frostbite Ridge',
      difficulty: 'CADET',
      description: 'Calm alpine span: 1 cable lane, 1 thermal strip, 1 circuit latch. Reach 22°C and engage.',
      timeLimit: 110,
      windMultiplier: 0.15, // Minimal crosswind for guided Level 1
      completeOnAllLatches: true,
      guidedHint: true,
      pylons: [0.55],
      sky: ['#091526', '#16304f', '#284d73'],
      lanes: [
        {
          id: 1,
          name: 'MAIN SPAN',
          yShift: 0,
          ambientTemp: 12,
          startTemp: 10,
          targetTemp: 22,
          tempTolerance: 4.5,
          latchPos: 0.55
        }
      ],
      zones: []
    },
    {
      id: 2,
      name: 'Twin-Span Gorge',
      difficulty: 'OPERATOR',
      description: '2 cable lanes, 2 thermal strips (+28°C & -2°C), 45° mirror control, strong wind & strict timer.',
      timeLimit: 65,
      windMultiplier: 1.15,
      completeOnAllLatches: true,
      guidedHint: false,
      pylons: [0.46, 0.64],
      sky: ['#0f172a', '#1e3a5f', '#3b4f6e'],
      lanes: [
        {
          id: 1,
          name: 'UPPER LANE',
          yShift: -0.10,
          ambientTemp: 16,
          startTemp: 14,
          targetTemp: 28,
          tempTolerance: 4.0,
          latchPos: 0.46
        },
        {
          id: 2,
          name: 'LOWER LANE',
          yShift: 0.08,
          ambientTemp: 8,
          startTemp: 12,
          targetTemp: -2,
          tempTolerance: 4.0,
          latchPos: 0.64
        }
      ],
      zones: [
        { type: 'wind', start: 0.28, end: 0.72, intensity: 0.85 }
      ]
    },
    {
      id: 3,
      name: 'Gale Spire',
      difficulty: 'ENGINEER',
      description: 'High-altitude crosswinds shake the cable. Align temperature (16°C) and engage all 3 latches.',
      timeLimit: 85,
      windMultiplier: 1.0,
      completeOnAllLatches: true,
      guidedHint: false,
      pylons: [0.25, 0.52, 0.78],
      sky: ['#07111e', '#132a46', '#214063'],
      lanes: [
        {
          id: 1,
          name: 'MAIN SPAN',
          yShift: 0,
          ambientTemp: 4,
          startTemp: 16,
          targetTemp: 16,
          tempTolerance: 6.0,
          latchPos: 0.52
        }
      ],
      zones: [
        { type: 'wind', start: 0.26, end: 0.48, intensity: 1.0 },
        { type: 'cold', start: 0.54, end: 0.74, intensity: 16 }
      ]
    },
    {
      id: 4,
      name: 'Magma Overlook',
      difficulty: 'SENIOR',
      description: 'Dual lanes over geothermal vents. Lock +32°C on Upper and +12°C on Lower.',
      timeLimit: 75,
      windMultiplier: 1.2,
      completeOnAllLatches: true,
      guidedHint: false,
      pylons: [0.35, 0.68],
      sky: ['#141226', '#262344', '#383058'],
      lanes: [
        {
          id: 1,
          name: 'UPPER LANE',
          yShift: -0.10,
          ambientTemp: 22,
          startTemp: 20,
          targetTemp: 32,
          tempTolerance: 4.5,
          latchPos: 0.35
        },
        {
          id: 2,
          name: 'LOWER LANE',
          yShift: 0.08,
          ambientTemp: 6,
          startTemp: 18,
          targetTemp: 12,
          tempTolerance: 4.5,
          latchPos: 0.68
        }
      ],
      zones: [
        { type: 'heat', start: 0.18, end: 0.42, intensity: 18 },
        { type: 'wind', start: 0.45, end: 0.65, intensity: 1.0 }
      ]
    },
    {
      id: 5,
      name: 'Apex Storm',
      difficulty: 'CHIEF',
      description: 'Twin-lane summit storm under severe thermal swings. Engage both precision latches.',
      timeLimit: 70,
      windMultiplier: 1.35,
      completeOnAllLatches: true,
      guidedHint: false,
      pylons: [0.38, 0.66],
      sky: ['#050b14', '#0f2036', '#1e3554'],
      lanes: [
        {
          id: 1,
          name: 'UPPER LANE',
          yShift: -0.10,
          ambientTemp: 2,
          startTemp: 16,
          targetTemp: 24,
          tempTolerance: 4.0,
          latchPos: 0.38
        },
        {
          id: 2,
          name: 'LOWER LANE',
          yShift: 0.08,
          ambientTemp: -4,
          startTemp: 12,
          targetTemp: 6,
          tempTolerance: 4.0,
          latchPos: 0.66
        }
      ],
      zones: [
        { type: 'cold', start: 0.16, end: 0.36, intensity: 18 },
        { type: 'heat', start: 0.40, end: 0.60, intensity: 20 },
        { type: 'wind', start: 0.55, end: 0.80, intensity: 1.2 }
      ]
    }
  ];

  global.GondolaApp = global.GondolaApp || {};
  global.GondolaApp.LEVELS = LEVELS;
})(window);
