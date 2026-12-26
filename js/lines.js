/** The lines that can carry the player's name. Each one reads well without it. No DOM. */

const named = (name) => (name ? ', ' + name : '');

export const LINES = Object.freeze({
  tagline: (name) => 'Le chrono tourne. À toi de jouer' + named(name) + ' !',
  fast: (name) => 'Rapide et juste' + named(name) + '. Rien à dire.',
  accurate: (name) => 'Presque tout juste' + named(name) + '. Maintenant, plus vite.',
  slow: (name) => 'On relit la leçon du cahier' + named(name) + ', puis on relance une manche.'
});
