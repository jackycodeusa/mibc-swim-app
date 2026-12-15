/**
 * Quotes and science facts that rotate on the loading screen, the login
 * screen and the bottom of the menu. Swimming, water and STEM.
 */
export interface Quote {
  text: string;
  /** Who said it, or "Science fact". */
  by: string;
}

export const QUOTES: Quote[] = [
  { text: 'You can’t put a limit on anything. The more you dream, the farther you get.', by: 'Michael Phelps' },
  {
    text: 'I think goals should never be easy, they should force you to work, even if they are uncomfortable at the time.',
    by: 'Michael Phelps',
  },
  {
    text: 'Nothing is impossible. With so many people saying it couldn’t be done, all it takes is an imagination.',
    by: 'Michael Phelps',
  },
  { text: 'If there is magic on this planet, it is contained in water.', by: 'Loren Eiseley' },
  { text: 'Water is the driving force of all nature.', by: 'Leonardo da Vinci' },
  { text: 'No water, no life. No blue, no green.', by: 'Sylvia Earle' },
  {
    text: 'Water is about 800 times denser than air. That’s why every stroke takes so much more push than moving on land.',
    by: 'Science fact',
  },
  {
    text: 'You float because water pushes up on you with a force equal to the weight of the water you move aside. That’s Archimedes’ principle.',
    by: 'Science fact',
  },
  { text: 'A deep breath helps you float: air in your lungs lowers your body’s average density.', by: 'Science fact' },
  {
    text: 'Drag grows with the square of your speed. Swim twice as fast and the water pushes back about four times as hard, so a streamlined push-off matters.',
    by: 'Science fact',
  },
  { text: 'Water carries heat away from your body about 25 times faster than air at the same temperature.', by: 'Science fact' },
  { text: 'An Olympic pool (50 m by 25 m by 2 m) holds about 2.5 million liters of water, roughly 660,000 gallons.', by: 'Science fact' },
];
