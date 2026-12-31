package com.gathin.tvhome;

import static org.junit.Assert.assertEquals;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import org.junit.After;
import org.junit.Test;

public class WordsTest {
    private final Locale before = Locale.getDefault();

    @After
    public void restore() {
        Words.useForTest(Locale.ENGLISH, new HashMap<>());
        Locale.setDefault(before);
    }

    private static Map<String, Object> brazil() {
        Map<String, Object> t = new HashMap<>();
        t.put("Clear all", "Limpar tudo");
        t.put("Connected", "Conectado");
        t.put("Strong", "Forte");
        t.put("Family room", "Sala de estar");
        t.put("Sunny", "Ensolarado");
        t.put("The TV sleeps in {n} min", "A TV desliga em {n} min");
        t.put("Ends {time}", "Termina às {time}");
        t.put("ends {time}", "termina às {time}");
        t.put("Phone code   {code}", "Código do celular   {code}");
        t.put("{name} can see this screen", "{name} pode ver esta tela");
        t.put("Open {app}", "Abrir {app}");
        t.put("Good", "Bom");
        t.put("{signal} ({rssi} dBm)", "{signal} ({rssi} dBm)");
        t.put("{band} · {speed} Mbps", "{band} · {speed} Mbps");
        t.put("At {time}, after {title}", "Às {time}, depois de {title}");
        Map<String, String> minutes = new HashMap<>();
        minutes.put("one", "{n} minuto");
        minutes.put("other", "{n} minutos");
        t.put("{n} minutes", minutes);
        return t;
    }

    @Test
    public void exactTextsAndUnknownOnes() {
        Words.useForTest(Locale.forLanguageTag("pt-BR"), brazil());
        assertEquals("Limpar tudo", Words.t("Clear all"));
        assertEquals("Limpar tudo", Words.tm("Clear all"));
        assertEquals("Netflix", Words.tm("Netflix"));
        assertEquals("Something new", Words.t("Something new"));
    }

    @Test
    public void textsPutTogetherInTheCodeAreFoundByTheirPattern() {
        Words.useForTest(Locale.forLanguageTag("pt-BR"), brazil());
        assertEquals("A TV desliga em 15 min", Words.tm("The TV sleeps in 15 min"));
        assertEquals("Código do celular   123 456", Words.tm("Phone code   123 456"));
        assertEquals("Shiv pode ver esta tela", Words.tm("Shiv can see this screen"));
        // A value that is itself a text is translated too.
        assertEquals("Abrir Sala de estar", Words.tm("Open Family room"));
    }

    /** These closed the Control Center in every language but English: its Wi-Fi card, and its sleep timer during a film. */
    @Test
    public void textsWithTwoValuesKeepBoth() {
        Words.useForTest(Locale.forLanguageTag("pt-BR"), brazil());
        assertEquals("Bom (-60 dBm)", Words.tm("Good (-60 dBm)"));
        assertEquals("5 GHz · 866 Mbps", Words.tm("5 GHz · 866 Mbps"));
        assertEquals("Às 10:45 pm, depois de Dune", Words.tm("At 10:45 pm, after Dune"));
    }

    @Test
    public void aNameSomebodyGaveIsNoWordOfOurs() {
        Words.useForTest(Locale.forLanguageTag("pt-BR"), brazil());
        assertEquals("Conectado   Strong\u200B", Words.tm("Connected   " + Words.name("Strong")));
        assertEquals("Casa 5G", Words.name("Casa 5G"));
    }

    @Test
    public void aTextThatIsTranslatedAlreadyStaysAsItIs() {
        Map<String, Object> dutch = new HashMap<>();
        dutch.put("On your phone, open Screen Cast and choose {name}.", "Open op je telefoon Scherm casten en kies {name}.");
        dutch.put("Open {app}", "{app} openen");
        dutch.put("Strong", "Sterk");
        Words.useForTest(Locale.forLanguageTag("nl"), dutch);
        String shown = Words.tm("On your phone, open Screen Cast and choose Woonkamer.");
        assertEquals("Open op je telefoon Scherm casten en kies Woonkamer.", shown);
        assertEquals("drawn again on its way to the screen", shown, Words.tm(shown));
        assertEquals("Netflix openen", Words.tm("Open Netflix"));
        assertEquals("cut to its room", "Open op je…", Words.tm(Words.done("Open op je…")));
        Words.done("Strong");
        assertEquals("an English word still is one", "Sterk", Words.tm("Strong"));
    }

    /** Seen by a reader of the Urdu texts: the TV showed the code 123 456 as 456 123, and "Orbit …" with its words out of order. */
    @Test
    public void rightToLeft() {
        Map<String, Object> urdu = new HashMap<>();
        urdu.put("Phone code   {code}", "\u0641\u0648\u0646 \u06A9\u0648\u0688   {code}");
        urdu.put("Orbit is linked", "Orbit \u0644\u0646\u06A9 \u06C1\u06D2");
        urdu.put("Open {app}", "{app} \u06A9\u06BE\u0648\u0644\u06CC\u06BA");
        urdu.put("Not linked", "\u0644\u0646\u06A9 \u0646\u06C1\u06CC\u06BA");
        Words.useForTest(Locale.forLanguageTag("ur-PK"), urdu);
        assertEquals("\u0641\u0648\u0646 \u06A9\u0648\u0688   \u202A123 456\u202C", Words.tm("Phone code   " + Words.digits("123 456")));
        assertEquals("\u200FOrbit \u0644\u0646\u06A9 \u06C1\u06D2", Words.t("Orbit is linked"));
        assertEquals("\u200FNetflix \u06A9\u06BE\u0648\u0644\u06CC\u06BA", Words.t("Open {app}", "app", "Netflix"));
        assertEquals("the same however it comes", Words.t("Open {app}", "app", "Netflix"), Words.tm(Words.tm("Open Netflix")));
        assertEquals("\u0644\u0646\u06A9 \u0646\u06C1\u06CC\u06BA", Words.t("Not linked"));
        assertEquals("a name stays a name", "Netflix", Words.tm("Netflix"));
        Words.useForTest(Locale.forLanguageTag("pt-BR"), brazil());
        assertEquals("Abrir YouTube", Words.t("Open {app}", "app", "YouTube"));
    }

    @Test
    public void partsAroundADotAreTranslatedOneByOne() {
        Words.useForTest(Locale.forLanguageTag("pt-BR"), brazil());
        assertEquals("Ensolarado · Sala de estar", Words.tm("Sunny · Family room"));
        assertEquals("Conectado   ·   80%", Words.tm("Connected   ·   80%"));
        assertEquals("Conectado · Forte", Words.tm("Connected · Strong"));
        assertEquals("Conectado   Forte", Words.tm("Connected   Strong"));
    }

    @Test
    public void valuesAndCounts() {
        Words.useForTest(Locale.forLanguageTag("pt-BR"), brazil());
        assertEquals("Abrir YouTube", Words.t("Open {app}", "app", "YouTube"));
        // Without Android's plural rules (a JVM test) the "other" form is used; on the TV, PluralRules picks.
        assertEquals("5 minutos", Words.n(5, "{n} minute", "{n} minutes"));
        assertEquals("1 app closed", Words.n(1, "{n} app closed", "{n} apps closed"));
        assertEquals("3 apps closed", Words.n(3, "{n} app closed", "{n} apps closed"));
    }

    @Test
    public void languageFileNames() {
        assertEquals("pt-BR", Words.codeFor(Locale.forLanguageTag("pt")));
        assertEquals("pt-PT", Words.codeFor(Locale.forLanguageTag("pt-PT")));
        assertEquals("es-419", Words.codeFor(Locale.forLanguageTag("es-MX")));
        assertEquals("es", Words.codeFor(Locale.forLanguageTag("es-ES")));
        assertEquals("zh-TW", Words.codeFor(Locale.forLanguageTag("zh-Hant-TW")));
        assertEquals("zh-HK", Words.codeFor(Locale.forLanguageTag("zh-HK")));
        assertEquals("zh-CN", Words.codeFor(Locale.forLanguageTag("zh-CN")));
        assertEquals("sr-Latn", Words.codeFor(Locale.forLanguageTag("sr-Latn-RS")));
        assertEquals("he", Words.codeFor(Locale.forLanguageTag("he-IL")));
        assertEquals("id", Words.codeFor(Locale.forLanguageTag("id-ID")));
        assertEquals("fil", Words.codeFor(Locale.forLanguageTag("fil-PH")));
        assertEquals("nb", Words.codeFor(Locale.forLanguageTag("nn-NO")));
        assertEquals("hi", Words.codeFor(Locale.forLanguageTag("hi-IN")));
    }
}
