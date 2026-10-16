/**
 * More words with clues for the crosswords. A book can use a word in at most 3 of its crosswords (see MAX_USES_PER_BOOK), so the
 * banks have to be large: 100 adult words and 60 kids words let a 20-crossword book stay varied (audit 695).
 */
export type ClueWord = { word: string; clue: string };
const c = (word: string, clue: string): ClueWord => ({ word, clue });

export const MAX_USES_PER_BOOK = 3;

export const KIDS_EXTRA: ClueWord[] = [
  c("COW", "It gives us milk"), c("PIG", "A pink farm animal that oinks"), c("GOAT", "A farm animal that climbs and nibbles"),
  c("MOUSE", "A tiny animal that squeaks"), c("RABBIT", "A fluffy animal with long ears"), c("TURTLE", "A slow animal with a shell"),
  c("MONKEY", "It swings in trees and loves bananas"), c("ZEBRA", "A striped animal like a horse"), c("TIGER", "A big cat with stripes"),
  c("PIZZA", "A round meal with cheese on top"), c("CHEESE", "Mice love this yellow food"), c("BANANA", "A long yellow fruit"),
  c("GRAPE", "A small fruit that grows in bunches"), c("LEMON", "A sour yellow fruit"), c("CARROT", "An orange vegetable rabbits like"),
  c("SOUP", "A warm meal you eat with a spoon"), c("COOKIE", "A sweet baked treat"), c("WIND", "Moving air that makes a kite fly"),
  c("GRASS", "Green and soft under your feet"), c("FLOWER", "It blooms and smells sweet"), c("OCEAN", "A huge body of salty water"),
  c("BEACH", "Sand and waves are here"), c("SAND", "You build castles with it"), c("ROCK", "A hard piece of stone"),
  c("PENCIL", "You write and draw with it"), c("DESK", "You sit at it to do your work"), c("RULER", "It helps you draw straight lines"),
  c("CRAYON", "A waxy stick for coloring"), c("TEACHER", "It helps you learn at school"), c("ROBOT", "A machine that can move and work"),
  c("DOLL", "A toy that looks like a small person"), c("DRUM", "You hit it to make a beat"), c("BIKE", "You pedal it to go fast"),
  c("SWING", "You sit on it and go back and forth"), c("SLIDE", "You climb up and whoosh down"), c("TEDDY", "A soft toy bear"),
  c("HEAD", "Your hat goes on it"), c("HAND", "It has five fingers"), c("FOOT", "You put a shoe on it"), c("NOSE", "You smell with it"),
  c("MOUTH", "You eat and talk with it"), c("KNEE", "It bends in the middle of your leg"), c("EAR", "A part of your head that you listen with"), c("EYE", "You see with it"),
  c("SPOON", "You eat soup with it"), c("CUP", "You drink from it"), c("PLATE", "Food sits on it at dinner"), c("BRUSH", "You use it on your teeth or hair"),
  c("SOAP", "It washes your hands clean"), c("TOWEL", "You dry off with it"), c("PILLOW", "You rest your head on it"), c("BLANKET", "It keeps you warm in bed"),
  c("CAR", "It drives on the road"), c("BUS", "A big vehicle that carries many people"), c("PLANE", "It flies high in the sky"), c("TRUCK", "A big vehicle that carries loads"),
];

export const ADULT_EXTRA: ClueWord[] = [
  c("SPATULA", "A flat tool for flipping pancakes"), c("SKILLET", "A heavy frying pan"), c("COLANDER", "A bowl with holes for draining pasta"),
  c("TOASTER", "It browns bread slices"), c("BLENDER", "It mixes fruit into a smoothie"), c("LADLE", "A deep spoon for soup"),
  c("GRATER", "You rub cheese across it"), c("PANTRY", "A small room for storing food"), c("CASSEROLE", "A baked dish in one pot"),
  c("SAUCEPAN", "A deep pot with a long handle"), c("TEAPOT", "It holds the tea you pour"), c("CLEAVER", "A heavy knife for chopping"),
  c("APRON", "You wear it to keep clean while cooking"), c("RECIPE", "Instructions for making a dish"), c("SIMMER", "Cook gently just below boiling"),
  c("TRAILHEAD", "Where a hiking path begins"), c("CAMPFIRE", "A fire you cook on outdoors"), c("WILDLIFE", "Animals living in nature"),
  c("BACKPACK", "A bag carried on your shoulders"), c("SUMMIT", "The highest point of a mountain"), c("WATERFALL", "A stream that drops over a cliff"),
  c("GLACIER", "A slow river of ice"), c("PRAIRIE", "A wide flat grassland"), c("WOODLAND", "Land covered with trees"), c("FOOTPATH", "A narrow way for walkers"),
  c("CHAPTER", "A section of a book"), c("AUTHOR", "The person who writes a book"), c("NOVEL", "A long story in a book"), c("POETRY", "Verse that often rhymes"),
  c("BOOKMARK", "It saves your place in a book"), c("PUBLISHER", "A company that prints and sells books"), c("PAPERBACK", "A book with a soft cover"),
  c("MEMOIR", "A book about the author's own life"), c("SEQUEL", "The story that follows another"), c("TRILOGY", "A set of three connected books"),
  c("LIBRARIAN", "The person who looks after the books"), c("ESSAY", "A short piece of writing on one subject"),
  c("TRANQUIL", "Calm and peaceful"), c("MEDITATE", "Sit quietly and clear your mind"), c("SANCTUARY", "A place of safety and peace"), c("LEISURE", "Free time to relax"),
  c("SLUMBER", "A deep sleep"), c("COMFORT", "A feeling of ease and warmth"), c("PATIENCE", "Staying calm while you wait"),
  c("CURTAIN", "It hangs by a window"), c("CARPET", "A soft covering for a floor"), c("CUSHION", "A soft pillow for a chair"), c("FIREPLACE", "A hearth where logs burn"),
  c("HALLWAY", "A passage between rooms"), c("STAIRCASE", "Steps that lead to another floor"), c("ATTIC", "The space under the roof"), c("CELLAR", "A room below the house"),
  c("VERANDA", "A covered porch along a house"), c("CHIMNEY", "Smoke goes up through it"), c("WARDROBE", "A tall cupboard for clothes"), c("MANTEL", "The shelf above a fireplace"),
  c("EMPIRE", "Many lands ruled by one power"), c("KINGDOM", "A land ruled by a king or queen"), c("DYNASTY", "A line of rulers from one family"), c("ARTIFACT", "An old object made by people"),
  c("EXPLORER", "A person who travels to find new places"), c("TREATY", "A written agreement between nations"), c("MONARCH", "A king or queen"), c("MUSEUM", "A building that shows old and rare things"),
  c("PYRAMID", "An ancient tomb with a pointed top"), c("PIONEER", "One of the first to settle a new land"), c("HERITAGE", "Customs passed down from the past"),
  c("MOLECULE", "Two or more atoms joined together"), c("GRAVITY", "The force that pulls things down"), c("MICROSCOPE", "It makes tiny things look big"), c("MAGNET", "It pulls iron toward it"),
  c("FOSSIL", "An ancient plant or animal turned to stone"), c("CIRCUIT", "A path an electric current follows"), c("EXPERIMENT", "A test to find something out"), c("VOLTAGE", "The push behind an electric current"),
  c("ESPRESSO", "A small, strong coffee"), c("CROISSANT", "A flaky crescent pastry"), c("BARISTA", "A person who makes coffee for a living"), c("CINNAMON", "A sweet brown spice"),
  c("CARAMEL", "Melted sugar turned golden"), c("VANILLA", "A sweet flavor from a bean"), c("PASTRY", "A baked treat made from dough"), c("BRUNCH", "A meal between breakfast and lunch"),
  c("ISLANDER", "A person who lives on an island"), c("LIGHTHOUSE", "A tall tower that guides ships at night"), c("TELESCOPE", "It brings the stars closer"), c("SUITCASE", "A case you pack for a trip"),
  c("PASSPORT", "A book that proves who you are abroad"), c("AIRPORT", "Where planes take off and land"), c("VOYAGE", "A long journey by sea"), c("SOUVENIR", "A keepsake from a trip"),
  c("RAINBOW", "Colors in an arc after a storm"), c("BLOSSOM", "A flower on a tree"), c("SPROUT", "A new shoot from a seed"), c("TRELLIS", "A frame for climbing plants"),
];
