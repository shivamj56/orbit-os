// The words people say to the TV, for each language Orbit takes commands in (phone/SPEC.md, "Speaking to the TV"). They
// are written as the phone's speech recogniser writes them, in plain form (understand.ts, `plain`): small letters, no
// nukta, no accents, digits as 0-9. Hindi has Hindi and English words side by side, in both scripts, because that is how
// it is spoken. In any other language an app's name and what to search for still work.
//
// Another language: copy one, change the words, add its sentences to understand.test.ts.

export interface Words {
  /** What the sheet offers to say, in the language's own way; each must be understood (understand.test.ts). */
  examples: string[];
  volume: string[];
  louder: string[];
  quieter: string[];
  /** Whole sayings for the volume that never name it: "turn it up". */
  turnUp: string[];
  turnDown: string[];
  /** Whole sayings, understood as they are. */
  mute: string[];
  unmute: string[];
  /** The verbs of "open", "play", "show", "search": taken off the front or the end of what is left. */
  open: string[];
  search: string[];
  /** "Off" and "on", for the TV, its picture and its sound. */
  off: string[];
  on: string[];
  /** Leaving an app, where that is another word than "off". */
  close: string[];
  tv: string[];
  picture: string[];
  /** Said about an app or the TV around a name: "on", "in", "the". */
  small: string[];
  minutes: string[];
  hours: string[];
  /** "Half an hour" and its like, in minutes. */
  spans: Record<string, number>;
  numbers: Record<string, number>;
  /** Whole sayings for the remote's buttons. */
  keys: Partial<Record<"up" | "down" | "left" | "right" | "ok" | "back" | "home" | "recents" | "settings", string[]>>;
  play: string[];
  pause: string[];
  next: string[];
  previous: string[];
  forward: string[];
  rewind: string[];
}

const EN: Words = {
  examples: ["Volume down", "Open YouTube", "Play evening raga on YouTube", "Pause", "Turn the TV off"],
  volume: ["volume", "sound"],
  louder: ["up", "louder", "increase", "raise", "higher", "more"],
  quieter: ["down", "lower", "quieter", "decrease", "reduce", "softer", "less"],
  turnUp: ["turn it up", "louder", "make it louder", "crank it up"],
  turnDown: ["turn it down", "quieter", "make it quieter", "too loud"],
  mute: ["mute", "mute it", "mute the tv", "mute tv", "sound off", "turn off the sound", "turn the sound off", "volume off"],
  unmute: ["unmute", "unmute it", "unmute the tv", "sound on", "turn on the sound", "turn the sound on", "volume on"],
  open: ["open", "open up", "launch", "start", "play", "put on", "show", "show me", "go to", "switch to", "run"],
  search: ["search", "search for", "find", "find me", "look for", "look up"],
  off: ["off", "sleep", "shut down", "standby"],
  on: ["on"],
  close: ["close", "exit", "quit", "leave"],
  tv: ["tv", "the tv", "television", "the television"],
  picture: ["picture", "the picture", "screen", "the screen", "display"],
  small: ["on", "in", "the", "to", "for", "a", "please", "app", "turn", "switch", "set", "make it", "it", "at", "after", "and", "of", "only"],
  minutes: ["minute", "minutes", "min", "mins"],
  hours: ["hour", "hours"],
  spans: { "half an hour": 30, "half hour": 30, "an hour and a half": 90, "one and a half hours": 90, "an hour": 60, "quarter of an hour": 15 },
  numbers: {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20,
    "twenty five": 25, thirty: 30, forty: 40, "forty five": 45, fifty: 50, sixty: 60, ninety: 90,
  },
  keys: {
    up: ["up", "go up"], down: ["down", "go down"], left: ["left", "go left"], right: ["right", "go right"],
    ok: ["ok", "okay", "select", "enter", "press ok"], back: ["back", "go back"], home: ["home", "go home", "home screen", "go to home"],
    recents: ["recent apps", "recents"], settings: ["settings", "open settings", "menu"],
  },
  play: ["play", "resume", "continue", "carry on"],
  pause: ["pause", "stop", "wait", "hold on", "pause it", "stop it"],
  next: ["next", "next one", "next song", "next video", "next episode", "skip"],
  previous: ["previous", "previous one", "previous song", "last song"],
  forward: ["forward", "fast forward", "go forward", "skip ahead"],
  rewind: ["rewind", "go back a bit"],
};

const HI: Words = {
  examples: ["आवाज़ कम करो", "YouTube खोलो", "YouTube पर हनुमान चालीसा चलाओ", "रुको", "टीवी बंद करो"],
  volume: ["आवाज", "वॉल्यूम", "वाल्यूम", "वोल्यूम", "volume", "sound", "awaz", "awaaz", "aawaz", "aawaaz"],
  louder: [
    "बढा", "बढाओ", "बढा दो", "बढाना", "बढाइए", "बढाए", "तेज", "ज्यादा", "ऊंची", "ऊंचा", "ऊपर", "अप", "up", "badhao", "badha do", "badhaao", "tez", "zyada", "jyada",
  ],
  quieter: ["कम", "घटा", "घटाओ", "घटा दो", "धीमी", "धीमा", "धीरे", "नीचे", "डाउन", "down", "kam", "ghatao", "ghata do", "dheemi", "dhimi", "dheere"],
  turnUp: ["तेज करो", "तेज कर दो", "और तेज", "जोर से", "tez karo"],
  turnDown: ["धीरे करो", "धीरे कर दो", "धीमा करो", "धीमी करो", "धीमा कर दो", "धीमी कर दो", "dheere karo"],
  mute: [
    "म्यूट", "म्यूट करो", "म्यूट कर दो", "आवाज बंद करो", "आवाज बंद कर दो", "आवाज बंद", "चुप", "चुप करो", "चुप करा दो", "वॉल्यूम बंद करो",
    "mute", "mute karo", "mute kar do", "awaz band karo", "awaaz band karo", "awaaz band kar do", "awaz band kar do",
  ],
  unmute: [
    "अनम्यूट", "अनम्यूट करो", "अनम्यूट कर दो", "आवाज चालू करो", "आवाज चालू कर दो", "आवाज वापस लाओ", "आवाज खोलो", "म्यूट हटाओ",
    "unmute", "unmute karo", "awaz chalu karo", "awaaz chalu karo", "awaaz chalu kar do",
  ],
  open: [
    "खोलो", "खोल दो", "खोलिए", "खोलना", "खोल", "ओपन करो", "ओपन कर दो", "ओपन", "चलाओ", "चला दो", "चलाइए", "चलाना", "चला", "लगाओ", "लगा दो", "लगाइए", "लगाना", "लगा",
    "चालू करो", "चालू कर दो", "शुरू करो", "शुरू कर दो", "बजाओ", "बजा दो", "सुनाओ", "सुना दो", "दिखाओ", "दिखा दो", "दिखाइए", "प्ले करो", "प्ले कर दो", "प्ले",
    "open", "open karo", "open kar do", "play", "play karo", "play kar do", "kholo", "khol do", "chalao", "chala do", "lagao", "laga do", "bajao", "baja do",
    "sunao", "suna do", "dikhao", "dikha do", "chalu karo", "chalu kar do", "shuru karo",
  ],
  search: [
    "खोजो", "खोज दो", "खोजिए", "ढूंढो", "ढूंढ दो", "ढूंढिए", "ढूंढना", "सर्च करो", "सर्च कर दो", "सर्च", "search", "search karo", "search kar do", "dhundo", "dhoondo", "khojo",
  ],
  off: ["बंद", "ऑफ", "off", "band", "सुला", "सो जाओ", "स्लीप", "sleep"],
  on: ["चालू", "ऑन", "on", "वापस", "chalu", "wapas"],
  close: ["हटाओ", "हटा दो", "क्लोज", "close", "hatao"],
  tv: ["टीवी", "टी वी", "टेलीविजन", "tv", "tv ko", "टीवी को"],
  picture: ["तस्वीर", "स्क्रीन", "पिक्चर", "चित्र", "screen", "picture", "display", "डिस्प्ले", "tasveer"],
  small: [
    "पर", "पे", "में", "मे", "को", "का", "की", "के", "से", "जरा", "प्लीज", "कृपया", "मुझे", "मेरे", "मेरा", "ऐप", "एप", "कर", "करो", "कर दो", "कर देना", "करना", "कीजिए", "दो",
    "वाला", "वाली", "थोडी", "थोडा", "और", "सिर्फ", "केवल", "बाद", "अब", "यार", "भाई", "वीडियो", "जाओ", "ले चलो", "एक बार",
    "par", "pe", "mein", "me", "ko", "ka", "ki", "ke", "se", "zara", "please", "app", "kar", "karo", "kar do", "do", "wala", "wali", "thoda", "thodi", "aur", "baad", "sirf", "on",
  ],
  minutes: ["मिनट", "मिनिट", "minute", "minutes", "min"],
  hours: ["घंटा", "घंटे", "घंटों", "घण्टा", "घण्टे", "ghanta", "ghante", "hour", "hours"],
  spans: {
    "आधे घंटे": 30, "आधा घंटा": 30, "आधे घंटा": 30, "डेढ घंटे": 90, "डेढ घंटा": 90, "ढाई घंटे": 150, "पौन घंटे": 45, "पौने घंटे": 45, "सवा घंटे": 75,
    "aadhe ghante": 30, "aadha ghanta": 30, "adhe ghante": 30, "dedh ghante": 90, "dedh ghanta": 90, "half an hour": 30, "half hour": 30,
  },
  numbers: {
    "जीरो": 0, "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "छः": 6, "छ": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10, "पंद्रह": 15, "पन्द्रह": 15, "बीस": 20,
    "पच्चीस": 25, "तीस": 30, "चालीस": 40, "पैंतालीस": 45, "पचास": 50, "साठ": 60, "नब्बे": 90, "वन": 1, "टू": 2, "थ्री": 3, "फोर": 4,
    ek: 1, teen: 3, char: 4, paanch: 5, panch: 5, das: 10, pandrah: 15, bees: 20, tees: 30, chalis: 40, pachas: 50,
  },
  keys: {
    up: ["ऊपर", "ऊपर जाओ", "ऊपर करो", "upar", "up"],
    down: ["नीचे", "नीचे जाओ", "नीचे करो", "neeche", "niche", "down"],
    left: ["बाएं", "बाए", "बायां", "बाएं जाओ", "लेफ्ट", "left", "baayein"],
    right: ["दाएं", "दाए", "दायां", "दाएं जाओ", "राइट", "right", "daayein"],
    ok: ["ओके", "ok", "okay", "दबाओ", "चुनो", "सिलेक्ट करो", "ओके करो", "ok karo"],
    back: ["वापस", "वापस जाओ", "पीछे जाओ", "बैक", "बैक करो", "बैक जाओ", "back", "wapas", "wapas jao", "peeche jao", "back karo"],
    home: ["होम", "होम पर जाओ", "होम स्क्रीन", "होम स्क्रीन पर जाओ", "होम जाओ", "घर", "home", "home par jao", "home pe jao", "home jao"],
    recents: ["हाल के ऐप", "रीसेंट ऐप", "recent apps"],
    settings: ["सेटिंग", "सेटिंग्स", "सेटिंग खोलो", "सेटिंग्स खोलो", "settings", "setting kholo", "मेन्यू", "menu"],
  },
  play: ["चलाओ", "चला दो", "प्ले", "प्ले करो", "शुरू करो", "जारी रखो", "फिर से चलाओ", "play", "play karo", "chalao", "chala do", "resume"],
  pause: ["रुको", "रोको", "रोक दो", "रुक जाओ", "पॉज", "पॉज करो", "पॉज कर दो", "ठहरो", "स्टॉप", "stop", "pause", "pause karo", "ruko", "roko", "rok do"],
  next: ["अगला", "अगला गाना", "अगला वीडियो", "अगला लगाओ", "अगला चलाओ", "अगला गाना लगाओ", "अगला गाना चलाओ", "नेक्स्ट", "नेक्स्ट करो", "next", "next karo", "agla", "agla gana"],
  previous: ["पिछला", "पिछला गाना", "पिछला वीडियो", "पिछला लगाओ", "पिछला चलाओ", "पिछला गाना लगाओ", "previous", "pichla", "pichla gana"],
  forward: ["आगे करो", "आगे बढाओ", "आगे बढा दो", "आगे कर दो", "थोडा आगे करो", "फॉरवर्ड करो", "फॉरवर्ड", "forward", "forward karo", "aage karo", "aage badhao"],
  rewind: ["पीछे करो", "पीछे कर दो", "थोडा पीछे करो", "रिवाइंड", "रिवाइंड करो", "rewind", "peeche karo", "piche karo"],
};

const PT: Words = {
  examples: ["Abaixa o volume", "Abre o YouTube", "Toca música sertaneja no YouTube", "Pausa", "Desliga a TV"],
  volume: ["volume", "som", "o volume", "o som"],
  louder: ["aumenta", "aumentar", "aumente", "sobe", "subir", "mais alto", "mais", "alto"],
  quieter: ["abaixa", "abaixar", "abaixe", "diminui", "diminuir", "diminua", "baixa", "baixar", "mais baixo", "menos", "baixo"],
  turnUp: ["mais alto", "aumenta", "aumenta ai"],
  turnDown: ["mais baixo", "abaixa", "abaixa ai", "diminui"],
  mute: ["mudo", "silencio", "tira o som", "sem som", "coloca no mudo", "mutar", "muta"],
  unmute: ["tira do mudo", "volta o som", "liga o som", "ativa o som", "desmuta"],
  open: ["abre", "abrir", "abra", "toca", "tocar", "toque", "coloca", "coloque", "colocar", "bota", "poe", "inicia", "iniciar", "mostra", "vai para", "assistir"],
  search: ["procura", "procurar", "procure", "busca", "buscar", "busque", "pesquisa", "pesquisar", "pesquise"],
  off: ["desliga", "desligar", "desligue", "apaga", "apagar", "apague"],
  on: ["liga", "ligar", "ligue", "acende", "volta"],
  close: ["fecha", "fechar", "feche", "sai", "sair"],
  tv: ["tv", "a tv", "televisao", "a televisao"],
  picture: ["tela", "a tela", "imagem", "a imagem"],
  small: ["no", "na", "o", "a", "os", "as", "em", "do", "da", "de", "por", "para", "favor", "por favor", "aplicativo", "app", "me", "um", "uma", "so", "daqui", "daqui a", "depois", "e"],
  minutes: ["minuto", "minutos", "min"],
  hours: ["hora", "horas"],
  spans: { "meia hora": 30, "uma hora e meia": 90, "uma hora": 60 },
  numbers: { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, noventa: 90 },
  keys: {
    up: ["cima", "para cima", "pra cima"], down: ["baixo", "para baixo", "pra baixo"], left: ["esquerda", "para a esquerda"], right: ["direita", "para a direita"],
    ok: ["ok", "seleciona", "confirma"], back: ["volta", "voltar", "volte"], home: ["inicio", "tela inicial", "home", "vai para o inicio"],
    recents: ["aplicativos recentes", "apps recentes"], settings: ["configuracoes", "abre as configuracoes", "menu"],
  },
  play: ["continua", "continuar", "play", "da play", "reproduzir"],
  pause: ["pausa", "pausar", "pause", "para", "parar", "espera"],
  next: ["proximo", "proxima", "proxima musica", "proximo video", "pula"],
  previous: ["anterior", "musica anterior", "video anterior"],
  forward: ["avanca", "avancar", "adianta"],
  rewind: ["retrocede", "retroceder", "volta um pouco"],
};

const ES: Words = {
  examples: ["Baja el volumen", "Abre YouTube", "Pon música en YouTube", "Pausa", "Apaga la tele"],
  volume: ["volumen", "sonido", "el volumen", "el sonido"],
  louder: ["sube", "subir", "aumenta", "aumentar", "mas alto", "mas"],
  quieter: ["baja", "bajar", "disminuye", "reduce", "mas bajo", "menos"],
  turnUp: ["mas alto", "sube", "subele"],
  turnDown: ["mas bajo", "baja", "bajale"],
  mute: ["silencio", "silencia", "silenciar", "quita el sonido", "sin sonido"],
  unmute: ["quita el silencio", "pon el sonido", "activa el sonido"],
  open: ["abre", "abrir", "pon", "poner", "ponme", "reproduce", "reproducir", "inicia", "muestra", "ve a", "quiero ver"],
  search: ["busca", "buscar", "buscame", "encuentra"],
  off: ["apaga", "apagar", "apagala"],
  on: ["enciende", "encender", "prende"],
  close: ["cierra", "cerrar", "sal", "salir"],
  tv: ["tv", "la tv", "tele", "la tele", "television", "la television", "televisor", "el televisor"],
  picture: ["pantalla", "la pantalla", "imagen", "la imagen"],
  small: ["en", "el", "la", "los", "las", "de", "del", "por", "favor", "por favor", "aplicacion", "app", "un", "una", "a", "solo", "dentro de", "dentro", "y"],
  minutes: ["minuto", "minutos", "min"],
  hours: ["hora", "horas"],
  spans: { "media hora": 30, "hora y media": 90, "una hora y media": 90, "una hora": 60 },
  numbers: { uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, diez: 10, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, noventa: 90 },
  keys: {
    up: ["arriba"], down: ["abajo"], left: ["izquierda", "a la izquierda"], right: ["derecha", "a la derecha"],
    ok: ["ok", "aceptar", "selecciona"], back: ["atras", "volver", "vuelve", "regresa"], home: ["inicio", "pantalla de inicio", "home", "ve al inicio"],
    recents: ["aplicaciones recientes"], settings: ["ajustes", "configuracion", "menu"],
  },
  play: ["continua", "continuar", "play", "sigue", "reanuda"],
  pause: ["pausa", "pausar", "para", "detente", "espera"],
  next: ["siguiente", "siguiente cancion", "siguiente video"],
  previous: ["anterior", "cancion anterior"],
  forward: ["adelanta", "avanza"],
  rewind: ["retrocede", "rebobina"],
};

export const WORDS: Record<string, Words> = { en: EN, hi: HI, pt: PT, es: ES };

/**
 * How apps' names are said, by the plain form of the name on the TV: the recogniser writes them in the script it is
 * listening in. An app not here is still found by its own name.
 */
export const APP_NAMES: Record<string, string[]> = {
  youtube: ["youtube", "you tube", "यूट्यूब", "यूटूब", "युटुब", "यूट्यूव", "यु ट्यूब"],
  "youtube music": ["youtube music", "यूट्यूब म्यूजिक"],
  "youtube kids": ["youtube kids", "यूट्यूब किड्स"],
  netflix: ["netflix", "नेटफ्लिक्स", "नेट फ्लिक्स", "नेटफलिक्स"],
  "prime video": ["prime video", "amazon prime", "amazon prime video", "prime", "प्राइम वीडियो", "प्राइम", "अमेजन प्राइम", "अमेजॉन प्राइम", "एमेजॉन प्राइम"],
  jiohotstar: ["jiohotstar", "jio hotstar", "hotstar", "हॉटस्टार", "हाटस्टार", "जियो हॉटस्टार", "जिओ हॉटस्टार"],
  hotstar: ["hotstar", "हॉटस्टार", "हाटस्टार", "जियो हॉटस्टार", "जिओ हॉटस्टार"],
  "sony liv": ["sony liv", "sonyliv", "सोनी लिव"],
  zee5: ["zee5", "zee 5", "zee five", "जी5", "जी 5", "जी फाइव"],
  jiotv: ["jiotv", "jio tv", "जियो टीवी", "जिओ टीवी"],
  "mx player": ["mx player", "एमएक्स प्लेयर", "एम एक्स प्लेयर"],
  spotify: ["spotify", "स्पॉटिफाई", "स्पोटिफाई", "स्पॉटीफाई"],
  "live tv": ["live tv", "लाइव टीवी", "ao vivo", "tv en vivo"],
  "orbit live tv": ["live tv", "orbit live tv", "लाइव टीवी"],
  "disney+": ["disney", "disney plus", "डिज्नी", "डिज्नी प्लस"],
  settings: ["settings", "सेटिंग्स", "सेटिंग"],
};
