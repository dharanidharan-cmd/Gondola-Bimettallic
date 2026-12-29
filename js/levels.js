(function (global) {
  'use strict';

  const LEVELS = [
    {
      id: 1,
      name: 'Frostbite Ridge',
      difficulty: 'CADET',
      objective: 'Reach 22°C (±4.5°C) on 1 thermal strip and engage Latch 1.',
      description: 'Calm alpine span: 1 cable lane, 1 thermal strip, 1 circuit latch. Beginner-friendly.',
      timeLimit: 110,
      windMultiplier: 0.15,
      completeOnAllLatches: true,
      requireSequence: false,
      guidedHint: true,
      mirrorCount: 1,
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
      objective: 'Lock Upper (+28°C) & Lower (-2°C) strips and engage both latches.',
      description: 'Dual-target strategy: 2 cable lanes, 2 thermal strips, 45° mirror & crosswinds.',
      timeLimit: 75,
      windMultiplier: 1.05,
      completeOnAllLatches: true,
      requireSequence: false,
      guidedHint: false,
      mirrorCount: 1,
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
        { type: 'wind', start: 0.28, end: 0.72, intensity: 0.75 }
      ]
    },
    {
      id: 3,
      name: 'Apex Triad',
      difficulty: 'CHIEF',
      objective: 'Activate Latches 1 → 2 → 3 in sequence (+34°C, +16°C, -4°C) using dual 45° mirrors.',
      description: '3 interconnected thermal mechanisms, sequential latches, 2 mirrors & shifting gales.',
      timeLimit: 85,
      windMultiplier: 1.22,
      completeOnAllLatches: true,
      requireSequence: true,
      guidedHint: false,
      mirrorCount: 2,
      pylons: [0.36, 0.54, 0.72],
      sky: ['#050b14', '#0f2036', '#1e3554'],
      lanes: [
        {
          id: 1,
          name: 'UPPER TRIAD',
          yShift: -0.13,
          ambientTemp: 20,
          startTemp: 18,
          targetTemp: 34,
          tempTolerance: 3.5,
          latchPos: 0.36
        },
        {
          id: 2,
          name: 'MID TRIAD',
          yShift: -0.02,
          ambientTemp: 10,
          startTemp: 12,
          targetTemp: 16,
          tempTolerance: 3.5,
          latchPos: 0.54
        },
        {
          id: 3,
          name: 'LOWER TRIAD',
          yShift: 0.09,
          ambientTemp: 4,
          startTemp: 10,
          targetTemp: -4,
          tempTolerance: 3.5,
          latchPos: 0.72
        }
      ],
      zones: [
        { type: 'wind', start: 0.24, end: 0.78, intensity: 0.9 }
      ]
    }
  ];

  global.GondolaApp = global.GondolaApp || {};
  global.GondolaApp.LEVELS = LEVELS;
})(window);
