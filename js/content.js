// What the tutor can draw on: difficult sounds, grammar in teaching order, and situations from life in Brazil.

const V = "aeiouáéíóúâêôãõà";

// `in_word` finds the sound in a spelling, so a badly said word can be put down to a sound.
export const SOUNDS = [
  {
    id: "ao", name: "ão", like: "pão, não, avião",
    how: "Say “ow” as in “now”, and let some of the air out through your nose. Finish with your lips rounded.",
    in_word: /ão/,
  },
  {
    id: "nasal", name: "Nasal vowels", like: "sim, bom, manhã",
    how: "An M or N after a vowel is hardly said at all. It sends the vowel through your nose, so “sim” ends with your mouth open, not with closed lips.",
    in_word: new RegExp(`ã(?!o)|õ|[aeiouáéíóúâêô][mn](?![${V}h])`),
  },
  {
    id: "lh", name: "LH", like: "filho, mulher",
    how: "Close to the “lli” in “million”, said as one sound with the middle of your tongue flat against the roof of your mouth.",
    in_word: /lh/,
  },
  {
    id: "nh", name: "NH", like: "amanhã, vinho",
    how: "Close to the “ny” in “canyon”, but softer. Your tongue barely touches, and the vowel before it goes through your nose.",
    in_word: /nh/,
  },
  {
    id: "rr", name: "Strong R", like: "rua, carro",
    how: "At the start of a word, or written RR, it sounds like an English H: “rua” is close to “HOO-ah”.",
    in_word: /^r|rr|[nls]r/,
  },
  {
    id: "r", name: "Quick R", like: "caro, agora",
    how: "A single R between vowels, or after a consonant, is one quick tap of the tongue, like the “tt” in the American “butter”.",
    in_word: new RegExp(`[${V}]r[${V}]|[bcdfgptv]r`),
  },
  {
    id: "tchi", name: "TE, DE, TI, DI", like: "noite, dia",
    how: "In most of Brazil, T and D turn into “ch” and “j” before an “ee” sound: “noite” is “NOY-chee” and “dia” is “JEE-ah”.",
    in_word: /[td][ií]|[td]es?$/,
  },
  {
    id: "l", name: "Final L", like: "Brasil, legal",
    how: "L at the end of a syllable sounds like W: “Brasil” ends in “ee-oo”, and “legal” rhymes with “cow”.",
    in_word: new RegExp(`[aeiouáéíóúâêô]l(?![${V}h])`),
  },
  {
    id: "open", name: "Open and closed E, O", like: "avó, avô, ela, ele",
    how: "É and Ó are open, with your jaw low, like “bet” and “pot”. Ê and Ô are closed, with your jaw higher and your lips tighter. Many words have no accent mark to tell you, so learn them in pairs: “ele” and “esse” are closed, “ela” and “essa” are open.",
    in_word: /[éêóô]/,
  },
  {
    id: "r-end", name: "R that ends a syllable", like: "falar, porta",
    how: "At the end of a verb, the R is usually not said: “falar” sounds like “falá”. In the middle of a word it depends on the place. In Minas Gerais it is close to an American R, and in Rio it is a breathy H. Pick one and keep to it.",
    in_word: new RegExp(`[${V}]r(?![${V}r])`),
  },
  {
    id: "s-z", name: "S that sounds like Z", like: "casa, mesmo",
    how: "One S between vowels, or before a sound like M or D, buzzes like an English Z: “casa” is “KAH-zah”. It also happens between words, so “as amigas” runs together as “azamigas”. A double S never buzzes.",
    in_word: new RegExp(`[${V}]s[${V}bdglmnrv]`),
  },
  {
    id: "x", name: "The letter X", like: "caixa, próximo, exame, táxi",
    how: "X has four sounds: “sh” in “caixa”, S in “próximo”, Z in “exame” and “ks” in “táxi”. At the start of a word it is always “sh”. For the rest, learn each word with its sound.",
    in_word: /x/,
  },
  {
    id: "extra-i", name: "The extra “ee”", like: "advogado, internet",
    how: "Brazilians do not like two hard consonants together, or a hard one at the end of a word, so they slip in a short “ee”: “advogado” starts “ah-jee-vo”, and “internet” ends in “chee”.",
    in_word: /(?:[bdfgp]|t(?!ch))[bcdfgjkmnpqstv]|[bdfgkpt]$/,
  },
];

// Grammar in teaching order. A lesson usually takes the next one the learner has not met.
export const GRAMMAR = [
  ["Pre-A1", [
    ["greetings", "Greetings and saying who you are"], ["survival", "Não entendi, pode repetir, como se diz"], ["ser", "Ser: eu sou, você é"], ["gender", "O and a: masculine and feminine nouns"],
    ["estar", "Estar: how you feel and where things are"], ["ser-estar", "Ser or estar"], ["plural", "Making plurals"],
    ["numbers", "Numbers, prices and phone numbers, with meia for six"],
  ]],
  ["A1", [
    ["um-uma", "Um and uma"], ["ar-verbs", "Present tense of -ar verbs"], ["voce-gente", "Você and a gente"], ["ter", "Ter, and tem for “there is”"],
    ["questions", "Questions: onde, quando, quanto, por que"], ["short-answers", "Gosto, tenho, vou: saying yes with the verb"], ["agreement", "Adjectives that agree"], ["em-de", "No, na, do, da"], ["where", "Em cima, embaixo, ao lado: where things are"],
    ["esse-aquele", "Esse, aquele, isso: pointing at things"], ["negatives", "Não … nada, não … ninguém, nunca"], ["wanting", "Quero, posso, preciso, tenho que"], ["senhor", "O senhor, a senhora or você"],
    ["er-ir-verbs", "Present tense of -er and -ir verbs"], ["ir-future", "Vou + verb for the future"], ["gostar-de", "Gostar de"], ["estar-com", "Estar com fome, com sono, com vontade de"], ["achar", "Acho que: saying what you think"],
    ["possessives", "Meu, minha, seu, dele, dela"], ["time", "Telling the time and days"], ["dates", "Dates, months and big numbers"], ["how-often", "Às vezes, de vez em quando, três vezes por semana"], ["gerund", "Estar + -ndo"], ["suggestions", "Vamos, que tal, por que não: making plans"],
  ]],
  ["A2", [
    ["past-regular", "The simple past: falei, comi, abri"], ["past-irregular", "Fui, fiz, tive, estive"], ["past-pairs", "Fiz or fez, tive or teve, fui or foi: telling I from he and she"], ["object-pronouns", "Me, te and ele in everyday speech"], ["left-out", "Já comprei, não vi: leaving out it and them"],
    ["still-already", "Já, ainda, ainda não, não … mais"], ["just-done", "Acabei de chegar"], ["reactions", "É mesmo, que bom, nossa: reacting to news"],
    ["por-para", "Por or para"], ["polite", "Queria, gostaria, você poderia: asking politely"], ["dar-para", "Dá pra: saying what is possible"], ["reflexive", "Me chamo, me levanto"], ["comparatives", "Mais que, melhor, pior"], ["superlatives", "O mais bonito, lindíssimo"], ["indefinites", "Algum, nenhum, alguém, qualquer"], ["imperative", "Asking and telling: fala, olha, me dá"],
    ["imperfect", "The imperfect: eu morava, eu era"], ["past-contrast", "Simple past or imperfect"], ["was-doing", "Estava fazendo quando"], ["saber-conhecer", "Saber or conhecer"],
    ["ficar", "The many uses of ficar"], ["diminutives", "-inho, -inha and -ão"], ["comigo", "Comigo, com você, pra mim"],
    ["time-since", "Faz dois anos que, há dois anos"], ["todo-cada", "Todo dia, o dia todo, cada um"], ["adverbs", "-mente, and saying how things are done"],
  ]],
  ["B1", [
    ["present-subjunctive", "Quero que você venha"], ["future-subjunctive", "Quando eu for, se eu puder"], ["conditional", "Se eu tivesse, eu faria"], ["spoken-would", "Eu ia, eu comprava: how people really say would"],
    ["perfect", "Tenho feito, and what it really means"], ["passive", "Foi feito, está feito"], ["relatives", "Que, quem, onde, o que"],
    ["personal-infinitive", "Para eu fazer, para eles fazerem"], ["passing-on", "Pedi pra ele vir, fala pra ela me ligar"], ["supposed-to", "É pra, era pra: what is supposed to happen"], ["concession", "Embora, mesmo que, apesar de"], ["reported", "Reported speech"], ["crase", "À and às"], ["participles", "Aberto, pago, feito: participles as adjectives"],
    ["emphasis", "Foi ela que ligou, é que"], ["sera-que", "Será que: wondering aloud"], ["connectors", "Por isso, já que, só que, portanto"],
  ]],
  ["B2", [
    ["pluperfect", "Tinha feito"], ["past-conditional", "Se eu tivesse sabido, eu teria ido"], ["subjunctive-past", "Espero que tenha dado certo"], ["verb-prepositions", "Verbs and their prepositions"],
    ["formal-pronouns", "Pronouns in formal writing"], ["discourse", "Então, aí, quer dizer, aliás: holding the floor"], ["idioms", "Everyday idioms"], ["register", "Switching between formal and informal"], ["word-building", "Desfazer, refazer, felicidade: building words"],
  ]],
].flatMap(([band, topics]) => topics.map(([id, name]) => ({ id, name, band })));

// Things a person living in Brazil has to get done. A lesson usually takes one that has not been done yet.
export const SITUATIONS = [
  ["Pre-A1", [
    ["meet", "Meeting someone and saying where you are from"], ["cafe", "Ordering a coffee and a snack at the counter"], ["contact", "Giving your phone number, email and address"],
  ]],
  ["A1", [
    ["family", "Talking about your family, with photos"], ["directions", "Asking the way and following the answer"], ["market", "Buying fruit at the street market, by weight"],
    ["restaurant", "Eating out, from the menu to the bill"], ["routine", "Describing your day and your work"], ["transport", "Taking a bus or an app car"], ["clothes", "Trying on and buying clothes"],
    ["weekend", "Saying what you like to do and inviting someone along"], ["weather", "Small talk about the weather with a neighbour"],
    ["neighbourhood", "Saying what your neighbourhood has and lacks"], ["home", "Showing someone round your home"], ["kilo", "Lunch at a pay-by-weight restaurant"], ["people", "Describing what someone looks like and is like"],
  ]],
  ["A2", [
    ["pharmacy", "Explaining what hurts at the pharmacy"], ["trip", "Telling someone about a trip"], ["hotel", "Checking in, and saying what is wrong with the room"], ["phone", "Making an appointment by phone"],
    ["in-laws", "Sunday lunch with your partner's family"], ["package", "Sending or collecting a package"], ["lost", "Describing something you lost"], ["voice-message", "Answering a friend's voice message"],
    ["barbecue", "Being a guest at a barbecue"], ["haircut", "Getting the haircut you wanted"], ["childhood", "Saying how things were when you were a child"],
    ["festa-junina", "Going to a festa junina"], ["holidays", "Comparing holidays in Brazil and at home"], ["driving", "Guiding the person at the wheel"], ["gym", "Joining a gym or a class"], ["furniture", "Buying furniture and arranging the delivery"], ["recipe", "Cooking a Brazilian dish with someone"],
    ["birthday", "Congratulating someone at a birthday party"], ["sorry", "Turning up late and apologising"], ["decline", "Turning down an invitation without offending"],
  ]],
  ["B1", [
    ["rent", "Viewing a flat and asking about the contract"], ["documents", "Getting a document at a public office"], ["bank", "Opening a bank account"], ["doctor", "Seeing a doctor and understanding the advice"],
    ["repair", "Getting the internet or a tap repaired"], ["complaint", "Returning something and getting your money back"], ["interview", "Talking about your experience at a job interview"],
    ["accident", "Reporting an accident or a theft"], ["condo", "Sorting out a problem with a neighbour or the doorman"],
    ["mechanic", "Explaining a car problem to a mechanic"], ["wedding", "Being a guest at a wedding"], ["new-job", "The first day in a new job"], ["advice", "Giving a friend advice about a decision"],
  ]],
  ["B2", [
    ["debate", "Disagreeing with friends about the news without a fight"], ["story", "Telling a long funny story well"], ["meeting", "Making your case in a meeting at work"], ["negotiate", "Negotiating a price or a contract"],
    ["comfort", "Comforting a friend after bad news"], ["bureaucracy", "Solving a problem nobody wants to deal with"],
    ["taxes", "Asking an accountant about your taxes"], ["looking-back", "Saying what you would have done differently"],
  ]],
].flatMap(([band, list]) => list.map(([id, name]) => ({ id, name, band })));
