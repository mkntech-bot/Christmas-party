export type PuzzleDifficulty = 'easy' | 'medium' | 'hard';

export interface PuzzleQuestion {
  id: string;
  question: string;
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  hint: string;
  difficulty: PuzzleDifficulty;
}

export const PUZZLE_QUESTIONS: PuzzleQuestion[] = [
  {
    id: 'q-01',
    question: 'Which reindeer leads the sleigh with a bright glowing red nose?',
    options: ['Dasher', 'Rudolph', 'Comet', 'Cupid'],
    answer: 1,
    hint: 'Shines brightly through foggy winter skies.',
    difficulty: 'easy',
  },
  {
    id: 'q-02',
    question: 'What classic winter figure wears a carrot nose and coal button eyes?',
    options: ['Nutcracker', 'Snowman', 'Elf Captain', 'Gingerbread Man'],
    answer: 1,
    hint: 'Often wears a scarf and top hat in the yard.',
    difficulty: 'easy',
  },
  {
    id: 'q-03',
    question: 'Which colorful striped candy is shaped like a walking stick?',
    options: ['Peppermint Bark', 'Candy Cane', 'Marshmallow Drop', 'Sugar Ribbon'],
    answer: 1,
    hint: 'Red and white twist found hanging on trees.',
    difficulty: 'easy',
  },
  {
    id: 'q-04',
    question: 'How many points does a classic paper snowflake usually have?',
    options: ['Four', 'Five', 'Six', 'Eight'],
    answer: 2,
    hint: 'Matches real ice crystals in nature.',
    difficulty: 'medium',
  },
  {
    id: 'q-05',
    question: 'Where do children hang festive stockings on Christmas Eve?',
    options: ['By the chimney', 'Under the porch', 'Inside the fridge', 'On the roof'],
    answer: 0,
    hint: 'Warm spot next to the crackling fire.',
    difficulty: 'easy',
  },
  {
    id: 'q-06',
    question: 'Which country started the tradition of decorating evergreen Christmas trees?',
    options: ['Canada', 'Germany', 'Brazil', 'Japan'],
    answer: 1,
    hint: 'Famous for winter markets and Tannenbaum.',
    difficulty: 'medium',
  },
  {
    id: 'q-07',
    question: 'What spiced cookie is often baked into a house and decorated with icing?',
    options: ['Shortbread', 'Gingerbread', 'Oatmeal', 'Macaron'],
    answer: 1,
    hint: 'Smells warmly of cinnamon and cloves.',
    difficulty: 'easy',
  },
  {
    id: 'q-08',
    question: 'Which green ring of branches is commonly hung on front doors for the holidays?',
    options: ['Garland', 'Tinsel', 'Wreath', 'Bow'],
    answer: 2,
    hint: 'Shaped like a circle to welcome guests.',
    difficulty: 'easy',
  },
  {
    id: 'q-09',
    question: 'What holiday ballet features the Sugar Plum Fairy and a wooden soldier?',
    options: ['Swan Lake', 'The Nutcracker', 'Sleeping Beauty', 'Cinderella'],
    answer: 1,
    hint: 'Composed by Tchaikovsky and performed every December.',
    difficulty: 'medium',
  },
  {
    id: 'q-10',
    question: 'In "The Twelve Days of Christmas", what gift is given on the fifth day?',
    options: ['French hens', 'Golden rings', 'Turtle doves', 'Swans swimming'],
    answer: 1,
    hint: 'Everyone loves singing this line loudly.',
    difficulty: 'medium',
  },
  {
    id: 'q-11',
    question: 'Which bright red plant is known as the classic Christmas flower?',
    options: ['Tulip', 'Poinsettia', 'Daisy', 'Orchid'],
    answer: 1,
    hint: 'Its bold crimson leaves look like star petals.',
    difficulty: 'medium',
  },
  {
    id: 'q-12',
    question: 'What tiny golden bells jingle on Santa’s sleigh harnesses?',
    options: ['School bells', 'Sleigh bells', 'Cow bells', 'Doorbells'],
    answer: 1,
    hint: 'Star of a cheerful song about dashing through the snow.',
    difficulty: 'easy',
  },
  {
    id: 'q-13',
    question: 'What is the very first day of the new year after the Christmas season?',
    options: ['December 26', 'January 1', 'February 1', 'December 31'],
    answer: 1,
    hint: 'Starts right after the midnight countdown.',
    difficulty: 'easy',
  },
  {
    id: 'q-14',
    question: 'Which cozy drink is topped with fluffy marshmallows during winter nights?',
    options: ['Iced lemonade', 'Hot cocoa', 'Mint soda', 'Sparkling water'],
    answer: 1,
    hint: 'Rich chocolate warmth in a mug.',
    difficulty: 'easy',
  },
  {
    id: 'q-15',
    question: 'In Ghana and across West Africa, which joyful celebration marks December 26?',
    options: ['Harvest Day', 'Boxing Day', 'Lantern Night', 'Winter Solstice'],
    answer: 1,
    hint: 'Day of visiting family, sharing food, and music.',
    difficulty: 'medium',
  },
  {
    id: 'q-16',
    question: 'Which frosty character has a magic hat that makes him dance in the street?',
    options: ['Frosty the Snowman', 'Jack Frost', 'Polar Pete', 'Sled Sam'],
    answer: 0,
    hint: 'Had a corncob pipe and a button nose.',
    difficulty: 'easy',
  },
  {
    id: 'q-17',
    question: 'How many reindeer pull the sleigh in the classic poem before Rudolph joined?',
    options: ['Six', 'Eight', 'Ten', 'Twelve'],
    answer: 1,
    hint: 'Dasher, Dancer, Prancer, Vixen, Comet, Cupid, Donner, Blitzen.',
    difficulty: 'hard',
  },
  {
    id: 'q-18',
    question: 'What shining decoration usually sits at the very top of a Christmas tree?',
    options: ['A mitten', 'A star or angel', 'A pine cone', 'A gift box'],
    answer: 1,
    hint: 'The final ornament placed high up.',
    difficulty: 'easy',
  },
  {
    id: 'q-19',
    question: 'Which snowy animal is famously black-and-white and waddles near icy coasts?',
    options: ['Penguin', 'Polar Bear', 'Reindeer', 'Arctic Fox'],
    answer: 0,
    hint: 'Looks like it is wearing a tiny tuxedo.',
    difficulty: 'easy',
  },
  {
    id: 'q-20',
    question: 'In "Jingle Bells", what kind of sleigh is mentioned in the chorus?',
    options: ['Two-horse wagon', 'One-horse open sleigh', 'Golden sled', 'Snow chariot'],
    answer: 1,
    hint: 'Sung while dashing through the snow.',
    difficulty: 'medium',
  },
  {
    id: 'q-21',
    question: 'What shimmering thin strips are draped across tree branches to catch the light?',
    options: ['Tinsel', 'Velvet', 'Flannel', 'Burlap'],
    answer: 0,
    hint: 'Sparkles brightly whenever tree lights blink.',
    difficulty: 'medium',
  },
  {
    id: 'q-22',
    question: 'Which calendar has little numbered doors you open each day in December?',
    options: ['Pocket calendar', 'Advent calendar', 'Wall planner', 'Lunar chart'],
    answer: 1,
    hint: 'Counts down excitedly to December 25.',
    difficulty: 'medium',
  },
  {
    id: 'q-23',
    question: 'What is traditionally hidden inside a Christmas pudding in some old customs?',
    options: ['A pebble', 'A lucky coin', 'A feather', 'A bell'],
    answer: 1,
    hint: 'Said to bring good fortune to the finder.',
    difficulty: 'hard',
  },
  {
    id: 'q-24',
    question: 'What winter riddle says: "I fall from the sky, never hurt anyone, and melt in your hand"?',
    options: ['Hailstone', 'Snowflake', 'Icicle', 'Raindrop'],
    answer: 1,
    hint: 'Soft, delicate, and drifts down silently.',
    difficulty: 'easy',
  },
  {
    id: 'q-25',
    question: 'Which reindeer shares its name with the tiny archer known for love?',
    options: ['Comet', 'Dancer', 'Cupid', 'Vixen'],
    answer: 2,
    hint: 'Usually pictured with wings and a bow.',
    difficulty: 'medium',
  },
  {
    id: 'q-26',
    question: 'What German name means "Christmas tree" in the famous holiday carol?',
    options: ['Edelweiss', 'Tannenbaum', 'Lebkuchen', 'Strudel'],
    answer: 1,
    hint: 'O ___, how lovely are thy branches.',
    difficulty: 'hard',
  },
  {
    id: 'q-27',
    question: 'Which holiday spice gives gingerbread and hot cider their cozy aroma?',
    options: ['Cinnamon', 'Wasabi', 'Paprika', 'Dill'],
    answer: 0,
    hint: 'Comes from rolled curls of sweet tree bark.',
    difficulty: 'medium',
  },
  {
    id: 'q-28',
    question: 'What do you call a group of friends singing festive songs door-to-door?',
    options: ['Carollers', 'Pipers', 'Drummers', 'Chime-ringers'],
    answer: 0,
    hint: 'They carry songbooks and lanterns through the neighborhood.',
    difficulty: 'medium',
  },
];

export function shuffleIndices(length: number, avoidFirst?: number): number[] {
  const arr = Array.from({ length }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (avoidFirst !== undefined && arr.length > 1 && arr[0] === avoidFirst) {
    const swapIdx = 1 + Math.floor(Math.random() * (arr.length - 1));
    [arr[0], arr[swapIdx]] = [arr[swapIdx], arr[0]];
  }
  return arr;
}
