/**
 * Quotes and science facts that rotate on the loading screen, the login
 * screen and the bottom of the menu: famous Olympic swimmers, plus a few
 * swimming science facts.
 */
export interface Quote {
  text: string;
  /** Who said it, or "Science fact". */
  by: string;
}

export const QUOTES: Quote[] = [
  // Olympic swimmers, women and men, word for word from these interviews and articles:
  // Ledecky: news.adidas.com (Katie Ledecky on never losing the fun) · Phelps: swimmingworldmagazine.com (4 Michael Phelps quotes)
  // Manuel: si.com AP, Aug 12 2016 · Spitz: aarp.org 1972 Olympics interview · Franklin: skysports.com interview
  // Dressel: olympics.com exclusive interview · Torres: O, The Oprah Magazine, Nov 2008 · Coughlin: qz.com
  { text: 'Always try to be moving forward, don’t dwell on failures and disappointments.', by: 'Katie Ledecky' },
  { text: 'It’s my goals that matter, so just reminding myself of that each day is very important.', by: 'Katie Ledecky' },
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
  { text: 'The gold medal wasn’t just for me, it was for people who have come before me.', by: 'Simone Manuel' },
  { text: 'I wasn’t afraid to give 100 percent, regardless of the result.', by: 'Mark Spitz' },
  { text: 'That’s what this is all about: challenging yourself.', by: 'Mark Spitz' },
  {
    text: 'Listen to yourself, know what your priorities are and simply just do what’s best and what feels right for you.',
    by: 'Missy Franklin',
  },
  { text: 'I think we’re not meant to go through this life alone.', by: 'Missy Franklin' },
  { text: 'I’m a student of the sport; I’m still trying to figure stuff out.', by: 'Caeleb Dressel' },
  { text: 'In the water, you simply don’t know your age.', by: 'Dara Torres' },
  { text: 'Once a competitor, always a competitor.', by: 'Dara Torres' },
  { text: 'I think you should always question why you are doing something and if there is a better way to do it.', by: 'Natalie Coughlin' },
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
