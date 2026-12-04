import type { GuideContent } from './guide';

// v1 placeholder content. The few facts listed are well established for Java Edition,
// but the whole guide is marked as a draft until it is written and checked against 1.21.9.
export const ENCHANTING_GUIDE: GuideContent = {
  title: 'Enchanting guide',
  intro: 'What the enchanting table needs, what it costs, and what it can offer. Java Edition 1.21.9.',
  status: 'Draft: placeholder sections, to be completed and verified.',
  sections: [
    {
      id: 'bookshelves',
      heading: 'Bookshelf setup',
      list: [
        '15 bookshelves unlock the highest offers (level 30).',
        'Leave a one-block gap between the table and the bookshelves, and keep that gap clear.',
        'Bookshelves count at the same height as the table or one block higher.',
      ],
      placeholder: 'Coming: layout diagrams, how to lower the levels on purpose, common mistakes.',
    },
    {
      id: 'levels',
      heading: 'Levels and lapis',
      list: [
        'The three offers cost 1, 2, and 3 lapis lazuli, and use up 1, 2, and 3 experience levels.',
        'The number on each offer is the level you need to have to choose it.',
      ],
      placeholder: 'Coming: how offers are rolled, and how to get new offers.',
    },
    {
      id: 'limits',
      heading: 'What the table can and cannot give',
      list: [
        'Treasure enchantments never come from the table, for example Mending, Frost Walker, Soul Speed, Swift Sneak, and the curses.',
      ],
      placeholder: 'Coming: every enchantment per item, and which ones cannot be combined.',
    },
    {
      id: 'later',
      heading: 'Coming later',
      paragraphs: ['An anvil cost optimizer, to plan the cheapest order for combining enchanted books.'],
    },
  ],
};
