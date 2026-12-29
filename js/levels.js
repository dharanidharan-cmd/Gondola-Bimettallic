(function (global) {
  'use strict';

  const LEVELS = [
    {
      id: 1,
      name: 'Frostbite Ridge',
      difficulty: 'CADET',
      description: 'Gentle alpine climb with one cryo pocket. Hold the bimetallic strip near 20°C.',
      timeLimit: 95,
      ambientTemp: 8,
      startTemp: 20,
      targetTemp: 20,
      tempTolerance: 10,
      pylons: [0.34, 0.68],
      sky: ['#091526', '#16304f', '#284d73'],
      zones: [
        { type: 'cold', start: 0.38, end: 0.58, intensity: 14 }
      ]
    },
    {
      id: 2,
      name: 'Sunbaked Gorge',
      difficulty: 'OPERATOR',
      description: 'Alternating solar glare and frost draft. Dial in the 26°C circuit threshold.',
      timeLimit: 90,
      ambientTemp: 18,
      startTemp: 24,
      targetTemp: 26,
      tempTolerance: 9,
      pylons: [0.30, 0.66],
      sky: ['#0f172a', '#1e3a5f', '#3b4f6e'],
      zones: [
        { type: 'heat', start: 0.22, end: 0.42, intensity: 18 },
        { type: 'cold', start: 0.62, end: 0.80, intensity: 16 }
      ]
    },
    {
      id: 3,
      name: 'Gale Spire',
      difficulty: 'ENGINEER',
      description: 'High-altitude crosswinds shake the cable. Tune pylon sheaves and hold 16°C.',
      timeLimit: 85,
      ambientTemp: 4,
      startTemp: 16,
      targetTemp: 16,
      tempTolerance: 8,
      pylons: [0.25, 0.52, 0.78],
      sky: ['#07111e', '#132a46', '#214063'],
      zones: [
        { type: 'wind', start: 0.26, end: 0.48, intensity: 1.0 },
        { type: 'cold', start: 0.54, end: 0.74, intensity: 18 }
      ]
    },
    {
      id: 4,
      name: 'Magma Overlook',
      difficulty: 'SENIOR',
      description: 'Geothermal vents superheat the tramway. Maintain the 30°C latch threshold.',
      timeLimit: 80,
      ambientTemp: 12,
      startTemp: 28,
      targetTemp: 30,
      tempTolerance: 7.5,
      pylons: [0.24, 0.50, 0.76],
      sky: ['#141226', '#262344', '#383058'],
      zones: [
        { type: 'heat', start: 0.16, end: 0.38, intensity: 22 },
        { type: 'wind', start: 0.44, end: 0.62, intensity: 1.15 },
        { type: 'cold', start: 0.68, end: 0.88, intensity: 20 }
      ]
    },
    {
      id: 5,
      name: 'Apex Storm',
      difficulty: 'CHIEF',
      description: 'Four-pylon summit ascent under severe thermal swings. Precision 22°C latch.',
      timeLimit: 75,
      ambientTemp: 0,
      startTemp: 20,
      targetTemp: 22,
      tempTolerance: 7,
      pylons: [0.20, 0.42, 0.64, 0.84],
      sky: ['#050b14', '#0f2036', '#1e3554'],
      zones: [
        { type: 'cold', start: 0.14, end: 0.30, intensity: 20 },
        { type: 'heat', start: 0.36, end: 0.54, intensity: 24 },
        { type: 'wind', start: 0.58, end: 0.76, intensity: 1.3 },
        { type: 'cold', start: 0.78, end: 0.93, intensity: 22 }
      ]
    }
  ];

  global.GondolaApp = global.GondolaApp || {};
  global.GondolaApp.LEVELS = LEVELS;
})(window);
