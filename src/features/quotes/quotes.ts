/**
 * Quotes and science facts that rotate on the loading screen, the login
 * screen and the bottom of the menu: well-known swimmers and water polo
 * players of today, a few legends, and some swimming science facts.
 */
export interface Quote {
  text: string;
  /** Who said it, or "Science fact". */
  by: string;
}

export const QUOTES: Quote[] = [
  // Word for word from these interviews and articles. Add a quote only with a source you have checked.
  // Dressel: olympics.com exclusive interview · swimswam.com (career longevity, new outlook)
  // Ledecky: Stanford commencement address, news.stanford.edu, June 2025
  // Marchand: swimmingworldmagazine.com (with home Olympics calling) · McIntosh: olympics.com exclusive before Paris 2024
  // Steffens: olympics.com (secret to American dominance) · Johnson: olympics.com exclusive Q&A
  // Azevedo: swimmingworldmagazine.com (catching up with Tony Azevedo)
  // Phelps: swimmingworldmagazine.com (4 Michael Phelps quotes) · Manuel: si.com AP, Aug 12 2016
  // Spitz: aarp.org 1972 Olympics interview

  // Today's swimmers.
  { text: 'I’ve always loved the sport and how fair it is.', by: 'Caeleb Dressel' },
  { text: 'I’m a student of the sport; I’m still trying to figure stuff out.', by: 'Caeleb Dressel' },
  { text: 'At the end of the day, I’m still just a teammate.', by: 'Caeleb Dressel' },
  { text: 'Fall in love with the process, not the podium.', by: 'Katie Ledecky' },
  { text: 'Sometimes you just have to go for it – and find out what you’re capable of.', by: 'Katie Ledecky' },
  { text: 'Don’t be afraid to take the lead.', by: 'Katie Ledecky' },
  { text: 'Racing is the fun part for me.', by: 'Léon Marchand' },
  {
    text: 'I’m just trying to surround myself with people that bring me up, and just being a positive person to be around.',
    by: 'Summer McIntosh',
  },
  // Water polo.
  { text: 'There’s always another mountain to climb.', by: 'Maggie Steffens, water polo' },
  { text: 'Don’t be shy to chase it. Why not you?', by: 'Maggie Steffens, water polo' },
  { text: 'What makes you unique is your strength, it’s your power.', by: 'Ashleigh Johnson, water polo' },
  { text: 'You can’t just jump in and let your talent take over. You have to work.', by: 'Tony Azevedo, water polo' },
  { text: 'I don’t just love water polo; it’s in my blood!', by: 'Tony Azevedo, water polo' },
  // Legends.
  { text: 'You can’t put a limit on anything. The more you dream, the farther you get.', by: 'Michael Phelps' },
  {
    text: 'I think goals should never be easy. They should force you to work, even if they are uncomfortable at the time.',
    by: 'Michael Phelps',
  },
  { text: 'If you want to be the best, you have to do things that other people aren’t willing to do.', by: 'Michael Phelps' },
  {
    text: 'I hope I’m an inspiration for others to get out there and try swimming. They might be pretty good at it.',
    by: 'Simone Manuel',
  },
  { text: 'That’s what this is all about: challenging yourself.', by: 'Mark Spitz' },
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
