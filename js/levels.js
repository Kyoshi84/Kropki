/*
 * Kropki — poziomy kampanii i tryb Wyzwanie.
 *
 * Poziom: plansza W×H (układ poziomy; na ekranie pionowym współrzędne są zamieniane),
 *   ai:    'passive' – komputer stawia kropki z dala od akcji (nauka), 0 – bardzo słaby, 0.5 – słaby, 1 – łatwy, 2 – trudny
 *   goal:  { type: 'capture', n } – otocz co najmniej n kropek; { type: 'win' } – złap więcej kropek niż komputer
 *   limit: maksymalna liczba ruchów gracza
 *   setup: kropki na starcie [x, y, gracz] (1 – gracz, 2 – komputer)
 * Gracz zawsze zaczyna.
 */
(function (root) {
  'use strict';

  const LEVELS = [
    // nauka: komputer nie przeszkadza
    { W: 9,  H: 7,  ai: 'passive', goal: { type: 'capture', n: 1 }, limit: 3,
      setup: [[4, 3, 2], [4, 2, 1], [5, 3, 1]] },
    { W: 11, H: 9,  ai: 'passive', goal: { type: 'capture', n: 2 }, limit: 8,
      setup: [[5, 3, 2], [5, 4, 2], [5, 2, 1]] },
    { W: 12, H: 9,  ai: 'passive', goal: { type: 'capture', n: 3 }, limit: 10,
      setup: [[5, 3, 2], [5, 4, 2], [6, 4, 2]] },
    { W: 12, H: 9,  ai: 'passive', goal: { type: 'capture', n: 2 }, limit: 12,
      setup: [[3, 4, 2], [8, 4, 2]] },
    // prawdziwy przeciwnik, coraz silniejszy
    { W: 12, H: 10, ai: 0, goal: { type: 'capture', n: 1 }, limit: 15, setup: [] },
    { W: 12, H: 10, ai: 0, goal: { type: 'win' },           limit: 15, setup: [] },
    { W: 14, H: 10, ai: 0, goal: { type: 'capture', n: 2 }, limit: 20, setup: [] },
    { W: 14, H: 10, ai: 0.5, goal: { type: 'capture', n: 1 }, limit: 20, setup: [] },
    { W: 16, H: 12, ai: 0.5, goal: { type: 'win' },           limit: 25, setup: [] },
    { W: 16, H: 12, ai: 0.5, goal: { type: 'capture', n: 2 }, limit: 30, setup: [] },
    { W: 16, H: 12, ai: 1,   goal: { type: 'capture', n: 1 }, limit: 25, setup: [] },
    { W: 16, H: 12, ai: 1,   goal: { type: 'win' },           limit: 30, setup: [] },
  ];

  // Wyzwanie: stała plansza i limit, żeby wyniki graczy dało się porównywać (ranking)
  const CHALLENGE = { W: 16, H: 12, ai: 1, limit: 30 };

  // Gwiazdki: cel „otocz” — im mniej zużytych ruchów, tym lepiej; cel „wygraj” — przewaga punktowa
  function stars(level, s1, s2, used) {
    if (level.goal.type === 'capture') {
      if (s1 < level.goal.n) return 0;
      const r = used / level.limit;
      return r <= 0.7 ? 3 : r <= 0.9 ? 2 : 1;
    }
    const d = s1 - s2;
    return d <= 0 ? 0 : d >= 5 ? 3 : d >= 2 ? 2 : 1;
  }

  root.KropkiLevels = { LEVELS, CHALLENGE, stars };
})(typeof window !== 'undefined' ? window : globalThis);
