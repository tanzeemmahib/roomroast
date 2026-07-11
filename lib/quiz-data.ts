import type { Avatar, Difficulty, Quiz, QuizQuestion } from "./types";
export { MODE_INFO } from "./game/modes";

export const AVATARS: Avatar[] = [
  { id: "blaze", emoji: "🔥", label: "Blaze", color: "#ff7043" },
  { id: "brain", emoji: "🧠", label: "Big Brain", color: "#9b7cff" },
  { id: "bot", emoji: "🤖", label: "Quiz Bot", color: "#35d7dc" },
  { id: "frog", emoji: "🐸", label: "Focus Frog", color: "#49dec2" },
  { id: "ghost", emoji: "👻", label: "Guess Ghost", color: "#d9d5e3" },
  { id: "rocket", emoji: "🚀", label: "Rocket", color: "#f472b6" },
  { id: "tiger", emoji: "🐯", label: "Tiger", color: "#fbbf24" },
  { id: "alien", emoji: "👽", label: "Alien", color: "#2dd4bf" },
];

type QuestionSeed = [string, [string, string, string, string], number, string, number?];
type QuizSeed = Omit<Quiz, "questions" | "builtIn"> & { questions: QuestionSeed[] };

const seeds: QuizSeed[] = [
  {
    id: "general-knowledge", title: "The Everything Test", description: "A fast lap through facts everyone claims they definitely knew.", category: "General Knowledge", difficulty: "Medium", emoji: "GK", accent: "#9b7cff",
    questions: [
      ["Which planet has the shortest day?", ["Earth", "Jupiter", "Mars", "Neptune"], 1, "Jupiter rotates once in just under 10 hours."],
      ["What is the capital of Australia?", ["Sydney", "Melbourne", "Canberra", "Perth"], 2, "Canberra was selected as a compromise between Sydney and Melbourne."],
      ["Which element uses the symbol Au?", ["Silver", "Gold", "Argon", "Aluminum"], 1, "Au comes from the Latin word aurum."],
      ["How many hearts does an octopus have?", ["One", "Two", "Three", "Eight"], 2, "Two hearts pump to the gills and one pumps to the body."],
      ["Which chess piece can jump over others?", ["Bishop", "Knight", "Rook", "Queen"], 1, "The knight is the only standard piece that can leap over occupied squares."],
      ["What is the largest organ in the human body?", ["Liver", "Brain", "Skin", "Lungs"], 2, "Skin is the body's largest organ by area and weight."],
      ["Which language has the most native speakers?", ["English", "Spanish", "Hindi", "Mandarin Chinese"], 3, "Mandarin Chinese has the largest native-speaker population."],
      ["How many sides does a dodecagon have?", ["10", "11", "12", "14"], 2, "The prefix dodeca- means twelve."],
    ],
  },
  {
    id: "science-lab", title: "Science, No Lab Coat", description: "Physics, chemistry, biology, and zero chance of spilling anything dangerous.", category: "Science", difficulty: "Medium", emoji: "SC", accent: "#35d7dc",
    questions: [
      ["What force keeps planets in orbit?", ["Magnetism", "Gravity", "Friction", "Buoyancy"], 1, "Gravity supplies the centripetal force that keeps planets orbiting."],
      ["What is the chemical formula for water?", ["CO₂", "H₂O", "O₂", "NaCl"], 1, "Each water molecule has two hydrogen atoms and one oxygen atom."],
      ["Which part of a cell contains most genetic material?", ["Cell wall", "Nucleus", "Cytoplasm", "Membrane"], 1, "In eukaryotic cells, most DNA is stored in the nucleus."],
      ["What is the speed of light closest to?", ["300 km/s", "3,000 km/s", "30,000 km/s", "300,000 km/s"], 3, "Light travels about 299,792 kilometres per second in a vacuum."],
      ["A substance with pH 3 is…", ["Acidic", "Neutral", "Basic", "Radioactive"], 0, "Values below 7 on the pH scale are acidic."],
      ["Which gas do plants absorb during photosynthesis?", ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"], 2, "Plants use carbon dioxide, water, and light to make sugars."],
      ["What is the hardest natural material?", ["Quartz", "Diamond", "Titanium", "Graphite"], 1, "Diamond ranks 10 on the Mohs hardness scale."],
      ["What unit measures electric current?", ["Volt", "Watt", "Ampere", "Ohm"], 2, "Electric current is measured in amperes, commonly called amps."],
    ],
  },
  {
    id: "history-highlights", title: "History's Main Characters", description: "Empires, inventions, turning points, and several truly ambitious hats.", category: "History", difficulty: "Medium", emoji: "HI", accent: "#f59e0b",
    questions: [
      ["The Renaissance began in which country?", ["France", "Italy", "England", "Spain"], 1, "The Renaissance began in Italian city-states during the 14th century."],
      ["Who was the first person to walk on the Moon?", ["Yuri Gagarin", "Buzz Aldrin", "Neil Armstrong", "John Glenn"], 2, "Neil Armstrong stepped onto the Moon on July 20, 1969."],
      ["The Magna Carta was signed in which year?", ["1066", "1215", "1492", "1776"], 1, "King John sealed the Magna Carta in 1215."],
      ["Which civilization built Machu Picchu?", ["Maya", "Aztec", "Inca", "Roman"], 2, "Machu Picchu was built by the Inca in the 15th century."],
      ["The printing press is closely associated with whom?", ["Galileo", "Johannes Gutenberg", "Isaac Newton", "Leonardo da Vinci"], 1, "Gutenberg developed movable-type printing in Europe around 1440."],
      ["Which ancient city was buried by Mount Vesuvius?", ["Athens", "Pompeii", "Sparta", "Carthage"], 1, "Pompeii was buried by the eruption of Vesuvius in 79 CE."],
      ["The Berlin Wall fell in which year?", ["1979", "1985", "1989", "1993"], 2, "The Berlin Wall opened on November 9, 1989."],
      ["Which empire used roads called the Qhapaq Ñan?", ["Ottoman", "Inca", "Mongol", "Roman"], 1, "The Qhapaq Ñan was the extensive Inca road system."],
    ],
  },
  {
    id: "world-geography", title: "Around the World", description: "Maps are optional. Knowing where things are is strongly encouraged.", category: "Geography", difficulty: "Medium", emoji: "GE", accent: "#2dd4bf",
    questions: [
      ["Which is the largest ocean?", ["Atlantic", "Indian", "Arctic", "Pacific"], 3, "The Pacific Ocean covers more area than all land on Earth combined."],
      ["Mount Kilimanjaro is in which country?", ["Kenya", "Tanzania", "Uganda", "Ethiopia"], 1, "Kilimanjaro is in northeastern Tanzania."],
      ["Which river flows through Paris?", ["Thames", "Danube", "Seine", "Rhine"], 2, "The Seine runs through the centre of Paris."],
      ["What is the smallest country by area?", ["Monaco", "Vatican City", "Malta", "San Marino"], 1, "Vatican City covers roughly 0.49 square kilometres."],
      ["Which desert spans much of northern Africa?", ["Gobi", "Atacama", "Sahara", "Kalahari"], 2, "The Sahara is the world's largest hot desert."],
      ["What is the capital of Brazil?", ["Rio de Janeiro", "São Paulo", "Brasília", "Salvador"], 2, "Brasília became Brazil's capital in 1960."],
      ["Which continent has the most countries?", ["Asia", "Europe", "Africa", "South America"], 2, "Africa has 54 widely recognized sovereign states."],
      ["The fjords of Geiranger are in which country?", ["Sweden", "Iceland", "Finland", "Norway"], 3, "Geirangerfjord is one of Norway's best-known fjords."],
    ],
  },
  {
    id: "screen-time", title: "Screen Time Scholars", description: "Movies, television, and the details hiding between the opening and end credits.", category: "Movies & TV", difficulty: "Easy", emoji: "TV", accent: "#f472b6",
    questions: [
      ["Which film features a theme park filled with cloned dinosaurs?", ["Jaws", "Jurassic Park", "King Kong", "Avatar"], 1, "Jurassic Park opened its very unsafe gates in the 1993 film."],
      ["What is the name of the coffee shop in Friends?", ["Central Perk", "Monk's Café", "Luke's", "The Peach Pit"], 0, "The group regularly meets at Central Perk."],
      ["Which studio created Spirited Away?", ["Pixar", "Studio Ghibli", "DreamWorks", "Aardman"], 1, "Hayao Miyazaki directed Spirited Away for Studio Ghibli."],
      ["In The Matrix, which pill does Neo take?", ["Blue", "Green", "Red", "White"], 2, "Neo chooses the red pill and learns the truth about the Matrix."],
      ["Which character says “To infinity and beyond”?", ["Woody", "Buzz Lightyear", "Nemo", "Shrek"], 1, "The line is Buzz Lightyear's signature catchphrase."],
      ["Wakanda is the home of which hero?", ["Iron Man", "Black Panther", "Thor", "Hulk"], 1, "T'Challa is Black Panther and king of Wakanda."],
      ["Which series features the Upside Down?", ["Wednesday", "Stranger Things", "Lost", "Dark"], 1, "The Upside Down is the alternate dimension in Stranger Things."],
      ["Who directed Titanic?", ["Steven Spielberg", "James Cameron", "Christopher Nolan", "Peter Jackson"], 1, "James Cameron wrote, directed, and co-produced Titanic."],
    ],
  },
  {
    id: "sports-arena", title: "The Sports Desk", description: "Rules, records, and enough game knowledge to survive a watch party.", category: "Sports", difficulty: "Medium", emoji: "SP", accent: "#84cc16",
    questions: [
      ["How many players from one team are on a soccer field at once?", ["9", "10", "11", "12"], 2, "A team fields 11 players, including the goalkeeper."],
      ["In tennis, what comes after deuce?", ["Break point", "Advantage", "Love", "Match point"], 1, "A player must win advantage and then the next point to win the game."],
      ["Which country invented basketball?", ["Canada", "United States", "England", "France"], 1, "James Naismith, a Canadian, invented basketball while teaching in Massachusetts."],
      ["How many points is a touchdown worth before extras?", ["3", "5", "6", "7"], 2, "A touchdown is worth six points."],
      ["What color jersey leads the Tour de France?", ["Green", "Red", "Yellow", "Blue"], 2, "The overall race leader wears the yellow jersey."],
      ["Which sport uses a shuttlecock?", ["Squash", "Badminton", "Lacrosse", "Cricket"], 1, "Badminton players hit a feathered or synthetic shuttlecock."],
      ["In baseball, how many strikes make an out?", ["Two", "Three", "Four", "Five"], 1, "Three strikes result in a strikeout."],
      ["The pommel horse belongs to which sport?", ["Equestrian", "Gymnastics", "Fencing", "Wrestling"], 1, "The pommel horse is a men's artistic gymnastics apparatus."],
    ],
  },
  {
    id: "music-mix", title: "The Ultimate Music Mix", description: "Genres, instruments, and names your playlist thinks you should know.", category: "Music", difficulty: "Medium", emoji: "MU", accent: "#c084fc",
    questions: [
      ["How many keys does a standard piano have?", ["76", "80", "88", "96"], 2, "A standard modern piano has 88 keys."],
      ["Which instrument is played with a bow?", ["Trumpet", "Violin", "Flute", "Piano"], 1, "A violin's strings are most often sounded with a bow."],
      ["What does BPM measure?", ["Pitch", "Volume", "Tempo", "Harmony"], 2, "Beats per minute measures a song's tempo."],
      ["Which band released Abbey Road?", ["The Beatles", "Queen", "ABBA", "Nirvana"], 0, "The Beatles released Abbey Road in 1969."],
      ["A group of three musicians is called a…", ["Duo", "Trio", "Quartet", "Choir"], 1, "A trio is a group of three performers."],
      ["Which clef is commonly used for higher notes?", ["Bass", "Treble", "Alto", "Tenor"], 1, "Treble clef is used by high-register instruments and voices."],
      ["Reggae music originated in which country?", ["Cuba", "Jamaica", "Brazil", "Nigeria"], 1, "Reggae developed in Jamaica in the late 1960s."],
      ["Which family does the saxophone belong to?", ["Brass", "Woodwind", "Strings", "Percussion"], 1, "Despite being made of brass, the reed makes it a woodwind."],
    ],
  },
  {
    id: "video-games", title: "Extra Life", description: "Controllers ready. This round spans pixels, portals, and power-ups.", category: "Video Games", difficulty: "Medium", emoji: "VG", accent: "#60a5fa",
    questions: [
      ["Which company created the Mario series?", ["Sega", "Nintendo", "Sony", "Atari"], 1, "Nintendo introduced Mario in the arcade game Donkey Kong."],
      ["What material is needed to build a Nether portal in Minecraft?", ["Diamond", "Obsidian", "Quartz", "Bedrock"], 1, "A Nether portal frame is built from obsidian."],
      ["Which game features the hero Link?", ["Metroid", "The Legend of Zelda", "Final Fantasy", "Halo"], 1, "Link is the playable hero of The Legend of Zelda series."],
      ["What shape is Pac-Man?", ["A ghost", "A yellow circle", "A blue square", "A red triangle"], 1, "Pac-Man is the famous yellow circle with a wedge-shaped mouth."],
      ["Which game uses the phrase “The cake is a lie”?", ["Portal", "Doom", "Half-Life", "BioShock"], 0, "The warning appears throughout Portal's Aperture Science facility."],
      ["In Pokémon, which type is Pikachu?", ["Fire", "Water", "Electric", "Psychic"], 2, "Pikachu is an Electric-type Pokémon."],
      ["Which battle royale game features a shrinking storm circle?", ["Fortnite", "Rocket League", "Overwatch", "The Sims"], 0, "Fortnite's storm pushes players toward a smaller safe zone."],
      ["What is the highest-selling video game of all time?", ["Tetris", "Minecraft", "Grand Theft Auto V", "Wii Sports"], 1, "Minecraft has sold more copies than any other single game."],
    ],
  },
  {
    id: "internet-culture", title: "Extremely Online", description: "Memes, web history, and the lore your browser tabs refuse to forget.", category: "Internet Culture", difficulty: "Easy", emoji: "IC", accent: "#fb7185",
    questions: [
      ["What does “DM” stand for online?", ["Data Mode", "Direct Message", "Digital Media", "Download Manager"], 1, "A DM is a private direct message."],
      ["Which symbol begins a hashtag?", ["@", "#", "&", "%"], 1, "The number sign or hash symbol marks a hashtag."],
      ["What does “TL;DR” usually mean?", ["Try Later; Do Research", "Too Long; Didn't Read", "Text Link; Direct Reply", "Talk Less; Do Right"], 1, "TL;DR introduces or requests a short summary."],
      ["A GIF is best described as what?", ["A file format", "A search engine", "A browser", "A password type"], 0, "GIF is an image file format that can support animation."],
      ["What is a podcast?", ["A live-only video", "A digital audio program", "A photo filter", "A coding language"], 1, "Podcasts are episodic digital audio programs."],
      ["Which animal appears in the classic “Doge” meme?", ["Cat", "Shiba Inu dog", "Hamster", "Parrot"], 1, "Doge features a Shiba Inu named Kabosu."],
      ["What does it mean for a post to go viral?", ["It gets deleted", "It spreads rapidly", "It contains a virus", "It becomes private"], 1, "Viral content is shared quickly by a large audience."],
      ["What is an emoji?", ["A tiny server", "A pictographic character", "A video codec", "A web address"], 1, "Emoji are standardized pictographic characters used in digital communication."],
    ],
  },
  {
    id: "computer-science", title: "Computer Science Basics", description: "Bits, bugs, and the concepts your laptop wishes you understood.", category: "Computer Science", difficulty: "Medium", emoji: "CS", accent: "#22d3ee",
    questions: [
      ["What does CPU stand for?", ["Central Processing Unit", "Computer Personal Utility", "Core Program Upload", "Central Power User"], 0, "The CPU executes instructions and coordinates computer operations."],
      ["Which data structure follows FIFO?", ["Stack", "Queue", "Tree", "Graph"], 1, "A queue is first in, first out."],
      ["What is decimal 10 in binary?", ["1001", "1010", "1100", "1110"], 1, "Ten equals eight plus two, producing 1010 in binary."],
      ["Which protocol encrypts normal web traffic?", ["FTP", "HTTP", "HTTPS", "SMTP"], 2, "HTTPS uses TLS to encrypt browser-server traffic."],
      ["Binary search usually runs in…", ["O(1)", "O(log n)", "O(n)", "O(n²)"], 1, "Binary search halves the remaining search space each step."],
      ["What does a compiler primarily do?", ["Designs a UI", "Translates source code", "Stores passwords", "Routes traffic"], 1, "A compiler translates source code into another form."],
      ["Which is a version control system?", ["Git", "JSON", "CSS", "SQL"], 0, "Git tracks changes and coordinates codebase work."],
      ["A boolean value is normally…", ["Only positive", "Text or image", "True or false", "Any decimal"], 2, "Boolean logic works with two values: true and false."],
    ],
  },
  {
    id: "business-money", title: "Business & Money", description: "Markets, money, and the vocabulary behind suspiciously serious meetings.", category: "Business & Money", difficulty: "Medium", emoji: "BM", accent: "#34d399",
    questions: [
      ["What is revenue?", ["Money earned before expenses", "Profit after tax", "Total debt", "Employee pay"], 0, "Revenue is the income generated before costs are deducted."],
      ["What does IPO stand for?", ["Internal Profit Order", "Initial Public Offering", "International Price Option", "Investor Payment Outlet"], 1, "An IPO is the first public sale of a company's shares."],
      ["Inflation generally means…", ["Prices fall", "Prices rise", "Taxes disappear", "Currency doubles"], 1, "Inflation is a broad increase in prices over time."],
      ["What is a dividend?", ["A bank fee", "A shareholder payment", "A tax refund", "A loan rate"], 1, "Some companies distribute part of their earnings as dividends."],
      ["A budget compares income with…", ["Weather", "Expenses", "Followers", "Inventory only"], 1, "A budget plans how income will cover spending and saving."],
      ["What does ROI measure?", ["Return on investment", "Rate of inflation", "Retail order intake", "Risk of interest"], 0, "ROI compares an investment's gain or loss with its cost."],
      ["Which asset is typically most liquid?", ["A house", "Cash", "Fine art", "Farmland"], 1, "Cash can be used immediately without needing to be sold."],
      ["A monopoly has how many dominant sellers?", ["One", "Two", "Three", "Many equal sellers"], 0, "A monopoly exists when one seller controls a market."],
    ],
  },
  {
    id: "food-feast", title: "Snack Attack", description: "Ingredients, cuisines, and the facts hiding behind your next meal.", category: "Food", difficulty: "Easy", emoji: "FD", accent: "#fb923c",
    questions: [
      ["Guacamole is mainly made from what?", ["Peas", "Avocado", "Cucumber", "Spinach"], 1, "Avocado is the base ingredient in guacamole."],
      ["Sushi is most closely associated with which country?", ["Thailand", "Japan", "India", "Italy"], 1, "Modern sushi developed in Japan."],
      ["What gives traditional pesto its green color?", ["Basil", "Mint", "Kale", "Parsley"], 0, "Genovese pesto is made primarily with fresh basil."],
      ["Which grain is used to make risotto?", ["Barley", "Arborio rice", "Quinoa", "Oats"], 1, "Arborio and similar short-grain rice release the starch that makes risotto creamy."],
      ["Tofu is traditionally made from…", ["Chickpeas", "Soybeans", "Lentils", "Rice"], 1, "Tofu is made by coagulating soy milk."],
      ["Which spice is derived from a flower's stigma?", ["Cinnamon", "Saffron", "Cumin", "Paprika"], 1, "Saffron threads are the dried stigmas of the crocus flower."],
      ["What type of pastry is used for croissants?", ["Choux", "Laminated dough", "Shortcrust", "Filo"], 1, "Croissants use layers of dough and butter called lamination."],
      ["Hummus traditionally contains which legume?", ["Black beans", "Chickpeas", "Kidney beans", "Peanuts"], 1, "Chickpeas are blended with tahini, lemon, and other ingredients."],
    ],
  },
  {
    id: "wild-nature", title: "Wild Things", description: "Animals, ecosystems, and proof that nature has excellent character design.", category: "Nature", difficulty: "Medium", emoji: "NA", accent: "#4ade80",
    questions: [
      ["What is the largest animal alive today?", ["African elephant", "Blue whale", "Whale shark", "Giraffe"], 1, "The blue whale is the largest known animal ever to live."],
      ["Which mammal can truly fly?", ["Flying squirrel", "Bat", "Sugar glider", "Colugo"], 1, "Bats are the only mammals capable of sustained powered flight."],
      ["What is a group of crows called?", ["A pride", "A murder", "A parliament", "A crash"], 1, "The traditional collective noun is a murder of crows."],
      ["Which tree produces acorns?", ["Maple", "Oak", "Pine", "Birch"], 1, "Acorns are the nuts of oak trees."],
      ["Coral is best classified as…", ["A plant", "An animal", "A rock", "A fungus"], 1, "Corals are colonies of tiny animals called polyps."],
      ["What is the fastest land animal?", ["Pronghorn", "Cheetah", "Lion", "Ostrich"], 1, "Cheetahs can reach the highest sprint speeds on land."],
      ["Which layer of a rainforest receives the most sunlight?", ["Forest floor", "Understory", "Canopy", "Emergent layer"], 3, "The tallest emergent trees rise above the canopy into direct sunlight."],
      ["A young frog is called a…", ["Cub", "Tadpole", "Nymph", "Calf"], 1, "Frogs begin their aquatic larval stage as tadpoles."],
    ],
  },
  {
    id: "random-trivia", title: "Chaos Category", description: "No theme, no warning, just eight facts arriving from different directions.", category: "Random Trivia", difficulty: "Hard", emoji: "RT", accent: "#facc15",
    questions: [
      ["What color is an aircraft's “black box”?", ["Black", "Bright orange", "Silver", "Blue"], 1, "Flight recorders are bright orange to make them easier to locate."],
      ["Which letter is absent from every U.S. state name?", ["Q", "X", "Z", "J"], 0, "No U.S. state name contains the letter Q."],
      ["How many time zones does mainland China officially use?", ["One", "Three", "Five", "Seven"], 0, "All of China officially uses China Standard Time."],
      ["What is the dot above a lowercase i or j called?", ["Tittle", "Glyph", "Serif", "Cedilla"], 0, "The small dot is called a tittle."],
      ["Which board game includes Colonel Mustard?", ["Monopoly", "Clue", "Risk", "Scrabble"], 1, "Colonel Mustard is one of the suspects in Clue or Cluedo."],
      ["What is the national animal of Scotland?", ["Stag", "Unicorn", "Golden eagle", "Highland cow"], 1, "Scotland's national animal is the unicorn."],
      ["Which month can pass without a full moon?", ["February", "June", "September", "December"], 0, "February is short enough to occasionally have no full moon."],
      ["What is a baby puffin commonly called?", ["Puffling", "Chicklet", "Pup", "Pufflet"], 0, "A young puffin is informally called a puffling."],
    ],
  },
];

function buildQuestions(quizId: string, questions: QuestionSeed[]): QuizQuestion[] {
  return questions.map(([prompt, choices, correctIndex, explanation, timeLimit = 15], index) => ({ id: `${quizId}-${index + 1}`, prompt, choices, correctIndex, explanation, timeLimit }));
}

export const DEMO_QUIZZES: Quiz[] = seeds.map(({ questions, ...quiz }) => ({ ...quiz, builtIn: true, questions: buildQuestions(quiz.id, questions) }));

export const QUIZ_CATEGORIES = seeds.map((quiz) => quiz.category);
export const QUIZ_DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"];
