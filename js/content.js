// What the tutor can draw on: difficult sounds, and grammar in teaching order.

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
    id: "open", name: "Open and closed E, O", like: "avó, avô, café, você",
    how: "É and Ó are open, with your jaw low, like “bet” and “pot”. Ê and Ô are closed, with your jaw higher and your lips tighter. The accent mark tells you which.",
    in_word: /[éêóô]/,
  },
];

// Grammar in teaching order. A lesson usually takes the next one the learner has not met.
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
