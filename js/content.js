// Teaching material that ships with the app, so these drills never cost anything.

// Pairs that differ by one sound: [word, meaning, word, meaning].
export const PAIRS = [
  ["avô", "grandfather", "avó", "grandmother"],
  ["pão", "bread", "pau", "stick"],
  ["mão", "hand", "mau", "bad"],
  ["coco", "coconut", "cocô", "poop"],
  ["caro", "expensive", "carro", "car"],
  ["moro", "I live", "morro", "hill"],
  ["era", "used to be", "erra", "makes a mistake"],
  ["lã", "wool", "lá", "there"],
  ["vim", "I came", "vi", "I saw"],
  ["cem", "a hundred", "sei", "I know"],
  ["mundo", "world", "mudo", "mute"],
  ["manta", "blanket", "mata", "forest"],
  ["tia", "aunt", "dia", "day"],
  ["faca", "knife", "vaca", "cow"],
  ["pote", "jar", "bote", "small boat"],
  ["sonho", "dream", "sono", "sleepiness"],
  ["filha", "daughter", "fila", "queue"],
  ["velha", "old", "vela", "candle"],
  ["malha", "knitwear", "mala", "suitcase"],
  ["galho", "branch", "galo", "rooster"],
  ["poço", "well", "posso", "I can"],
  ["seu", "your", "céu", "sky"],
  ["chá", "tea", "já", "already"],
  ["queixo", "chin", "queijo", "cheese"],
  ["rua", "street", "lua", "moon"],
  ["caça", "hunt", "casa", "house"],
  ["doce", "sweet", "doze", "twelve"],
];

const V = "aeiouáéíóúâêôãõà";

// `in_word` finds the sound in a spelling, so a badly said word can be put down to a sound.
export const SOUNDS = [
  {
    id: "ao", name: "ão", like: "pão, não, avião",
    how: "Say “ow” as in “now”, and let some of the air out through your nose. Finish with your lips rounded.",
    in_word: /ão/,
    words: [["pão", "bread"], ["não", "no"], ["mão", "hand"], ["avião", "plane"], ["coração", "heart"], ["limão", "lime"], ["estação", "station"], ["então", "so, then"]],
    lines: [["Não tem pão na estação.", "There is no bread at the station."], ["Então me dá um limão, por favor.", "Then give me a lime, please."], ["Meu irmão não gosta de feijão.", "My brother doesn't like beans."]],
  },
  {
    id: "nasal", name: "Nasal vowels", like: "sim, bom, manhã",
    how: "An M or N after a vowel is hardly said at all. It sends the vowel through your nose, so “sim” ends with your mouth open, not with closed lips.",
    in_word: new RegExp(`ã(?!o)|õ|[aeiouáéíóúâêô][mn](?![${V}h])`),
    words: [["sim", "yes"], ["bom", "good"], ["um", "one"], ["cem", "a hundred"], ["manhã", "morning"], ["irmã", "sister"], ["ontem", "yesterday"], ["onde", "where"]],
    lines: [["Bom dia! Tudo bem com sua irmã?", "Good morning! Is your sister well?"], ["Sim, eu cheguei ontem de manhã.", "Yes, I arrived yesterday morning."], ["Quem tem um minuto?", "Who has a minute?"]],
  },
  {
    id: "lh", name: "LH", like: "filho, mulher",
    how: "Close to the “lli” in “million”, said as one sound with the middle of your tongue flat against the roof of your mouth.",
    in_word: /lh/,
    words: [["filho", "son"], ["mulher", "woman"], ["trabalho", "work"], ["olho", "eye"], ["velho", "old"], ["milho", "corn"], ["melhor", "better"], ["toalha", "towel"]],
    lines: [["Olha, o trabalho ficou melhor.", "Look, the work turned out better."], ["Meu filho molhou a toalha.", "My son got the towel wet."], ["Minha filha trabalha com essa mulher.", "My daughter works with that woman."]],
  },
  {
    id: "nh", name: "NH", like: "amanhã, vinho",
    how: "Close to the “ny” in “canyon”, but softer. Your tongue barely touches, and the vowel before it goes through your nose.",
    in_word: /nh/,
    words: [["amanhã", "tomorrow"], ["banho", "shower"], ["vinho", "wine"], ["minha", "my"], ["dinheiro", "money"], ["cozinha", "kitchen"], ["galinha", "hen"], ["sonho", "dream"]],
    lines: [["Eu não tenho dinheiro.", "I don't have any money."], ["Minha cozinha é pequenininha.", "My kitchen is tiny."], ["Amanhã a gente toma um vinho.", "Tomorrow we'll have some wine."]],
  },
  {
    id: "rr", name: "Strong R", like: "rua, carro",
    how: "At the start of a word, or written RR, it sounds like an English H: “rua” is close to “HOO-ah”.",
    in_word: /^r|rr|[nls]r/,
    words: [["rua", "street"], ["rio", "river"], ["carro", "car"], ["arroz", "rice"], ["roupa", "clothes"], ["cachorro", "dog"], ["relógio", "watch"], ["restaurante", "restaurant"]],
    lines: [["O cachorro correu pela rua.", "The dog ran down the street."], ["O carro do Renato é vermelho.", "Renato's car is red."], ["Quero arroz e um refrigerante.", "I want rice and a soft drink."]],
  },
  {
    id: "r", name: "Quick R", like: "caro, agora",
    how: "A single R between vowels, or after a consonant, is one quick tap of the tongue, like the “tt” in the American “butter”.",
    in_word: new RegExp(`[${V}]r[${V}]|[bcdfgptv]r`),
    words: [["caro", "expensive"], ["hora", "hour"], ["agora", "now"], ["três", "three"], ["barato", "cheap"], ["prato", "plate"], ["primeiro", "first"], ["obrigado", "thank you"]],
    lines: [["Agora são três horas.", "It is three o'clock now."], ["O prato do dia é barato.", "The dish of the day is cheap."], ["Primeiro eu quero provar.", "First I want to try it."]],
  },
  {
    id: "tchi", name: "TE, DE, TI, DI", like: "noite, dia",
    how: "In most of Brazil, T and D turn into “ch” and “j” before an “ee” sound: “noite” is “NOY-chee” and “dia” is “JEE-ah”.",
    in_word: /[td][ií]|[td]es?$/,
    words: [["noite", "night"], ["gente", "people"], ["leite", "milk"], ["cidade", "city"], ["tarde", "afternoon"], ["dia", "day"], ["tia", "aunt"], ["verdade", "truth"]],
    lines: [["Boa tarde! A cidade é grande.", "Good afternoon! The city is big."], ["Minha tia toma leite de noite.", "My aunt drinks milk at night."], ["Foi um dia diferente.", "It was a different sort of day."]],
  },
  {
    id: "l", name: "Final L", like: "Brasil, legal",
    how: "L at the end of a syllable sounds like W: “Brasil” ends in “ee-oo”, and “legal” rhymes with “cow”.",
    in_word: new RegExp(`[aeiouáéíóúâêô]l(?![${V}h])`),
    words: [["Brasil", "Brazil"], ["legal", "cool"], ["hotel", "hotel"], ["futebol", "football"], ["papel", "paper"], ["azul", "blue"], ["sol", "sun"], ["difícil", "difficult"]],
    lines: [["O futebol no Brasil é legal.", "Football in Brazil is great."], ["O hotel é azul.", "The hotel is blue."], ["Falta papel no hotel.", "The hotel is short of paper."]],
  },
  {
    id: "open", name: "Open and closed E, O", like: "avó, avô, café, você",
    how: "É and Ó are open, with your jaw low, like “bet” and “pot”. Ê and Ô are closed, with your jaw higher and your lips tighter. The accent mark tells you which.",
    in_word: /[éêóô]/,
    words: [["avó", "grandmother"], ["avô", "grandfather"], ["café", "coffee"], ["você", "you"], ["pé", "foot"], ["três", "three"], ["nós", "we"], ["alô", "hello, on the phone"]],
    lines: [["Minha avó tomou café com meu avô.", "My grandmother had coffee with my grandfather."], ["Você é do Rio?", "Are you from Rio?"], ["Nós só temos café.", "We only have coffee."]],
  },
];

// Grammar in teaching order. The daily lesson introduces the next one the learner has not met.
export const GRAMMAR = [
  ["Pre-A1", [
    ["greetings", "Greetings and saying who you are"], ["ser", "Ser: eu sou, você é"], ["gender", "O and a: masculine and feminine nouns"],
    ["estar", "Estar: how you feel and where things are"], ["ser-estar", "Ser or estar"], ["plural", "Making plurals"],
  ]],
  ["A1", [
    ["um-uma", "Um and uma"], ["ar-verbs", "Present tense of -ar verbs"], ["voce-gente", "Você and a gente"], ["ter", "Ter, and tem for “there is”"],
    ["questions", "Questions: onde, quando, quanto, por que"], ["agreement", "Adjectives that agree"], ["em-de", "No, na, do, da"],
    ["er-ir-verbs", "Present tense of -er and -ir verbs"], ["ir-future", "Vou + verb for the future"], ["gostar-de", "Gostar de"],
    ["possessives", "Meu, minha, seu, dele, dela"], ["time", "Telling the time and days"], ["gerund", "Estar + -ndo"],
  ]],
  ["A2", [
    ["past-regular", "The simple past: falei, comi, abri"], ["past-irregular", "Fui, fiz, tive, estive"], ["object-pronouns", "Me, te and ele in everyday speech"],
    ["por-para", "Por or para"], ["reflexive", "Me chamo, me levanto"], ["comparatives", "Mais que, melhor, pior"], ["imperative", "Asking and telling: fala, olha, me dá"],
    ["imperfect", "The imperfect: eu morava, eu era"], ["past-contrast", "Simple past or imperfect"], ["saber-conhecer", "Saber or conhecer"],
    ["ficar", "The many uses of ficar"], ["diminutives", "-inho and -inha"], ["comigo", "Comigo, com você, pra mim"],
  ]],
  ["B1", [
    ["present-subjunctive", "Quero que você venha"], ["future-subjunctive", "Quando eu for, se eu puder"], ["conditional", "Se eu tivesse, eu faria"],
    ["perfect", "Tenho feito, and what it really means"], ["passive", "Foi feito, está feito"], ["relatives", "Que, quem, onde, o que"],
    ["personal-infinitive", "Para eu fazer, para eles fazerem"], ["concession", "Embora, mesmo que, apesar de"], ["reported", "Reported speech"], ["crase", "À and às"],
  ]],
  ["B2", [
    ["pluperfect", "Tinha feito"], ["subjunctive-past", "Espero que tenha dado certo"], ["verb-prepositions", "Verbs and their prepositions"],
    ["formal-pronouns", "Pronouns in formal writing"], ["discourse", "Aí, então, tipo, né"], ["idioms", "Everyday idioms"], ["register", "Switching between formal and informal"],
  ]],
].flatMap(([band, topics]) => topics.map(([id, name]) => ({ id, name, band })));

// One for each day of the month.
export const PHRASES = [
  ["Fica à vontade.", "Make yourself at home."], ["Pois é.", "Yeah, I know."], ["A gente dá um jeito.", "We'll find a way."],
  ["Tô com fome.", "I'm hungry."], ["Que saudade!", "I've missed you!"], ["Deixa comigo.", "Leave it to me."], ["Bora!", "Let's go!"],
  ["Tudo certo?", "Everything all right?"], ["Valeu!", "Thanks! (casual)"], ["Com licença.", "Excuse me."], ["Imagina!", "Don't mention it."],
  ["Tanto faz.", "Either is fine."], ["Que legal!", "How cool!"], ["Me avisa, tá?", "Let me know, OK?"], ["Já volto.", "I'll be right back."],
  ["Fala sério!", "You can't be serious!"], ["Ainda bem.", "Thank goodness."], ["Tá caro demais.", "It's too expensive."],
  ["A conta, por favor.", "The bill, please."], ["Mais ou menos.", "So-so."], ["Pode deixar.", "Consider it done."],
  ["Quebra um galho pra mim?", "Can you do me a favour?"], ["Estou só olhando.", "I'm just looking."], ["Que horas são?", "What time is it?"],
  ["Vai dar certo.", "It'll work out."], ["Não faço ideia.", "I have no idea."], ["Bom apetite!", "Enjoy your meal!"], ["Boa sorte!", "Good luck!"],
  ["Até mais!", "See you later!"], ["Como se diz isso em português?", "How do you say this in Portuguese?"], ["Pode falar mais devagar?", "Can you speak more slowly?"],
];

// Something to write about: for beginners, and for everyone else.
export const WRITING = [
  ["Introduce yourself: your name, where you live and what you like.", "What did you eat today?", "Describe the room you are in.", "What do you do on Saturdays?",
    "Tell me about your family or your friends.", "What is the weather like today?", "What are you going to do tomorrow?", "Write a message inviting a friend for coffee."],
  ["Describe a trip you still remember.", "Tell a friend how to get to your house.", "What happens in the last film you saw, and was it any good?", "Something you have changed your mind about.",
    "Complain politely about a hotel room.", "What was your street like when you were a child?", "What would you do with a free month in Brazil?", "Explain your job to someone who has never heard of it."],
];
