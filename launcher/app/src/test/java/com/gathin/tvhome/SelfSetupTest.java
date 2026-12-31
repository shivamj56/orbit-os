package com.gathin.tvhome;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import org.junit.Test;

/** SelfSetup's rules: which home screen is the TV's own, when the guide on the TV comes up, and who updates Orbit Home. */
public class SelfSetupTest {
    private static final String OWN = "dev.shiv.orbit.home";

    private static SelfSetup.Candidate home(String pkg, String cls, boolean system, int priority) {
        return new SelfSetup.Candidate(pkg, cls, system, priority);
    }

    private static final SelfSetup.Candidate ORBIT = home(OWN, "com.gathin.tvhome.MainActivity", false, 0);
    private static final SelfSetup.Candidate GOOGLE_TV = home("com.google.android.apps.tv.launcherx", "com.google.android.apps.tv.launcherx.home.HomeActivity", true, 2);
    private static final SelfSetup.Candidate OLD_TV = home("com.google.android.tvlauncher", "com.google.android.tvlauncher.MainActivity", true, 1);
    private static final SelfSetup.Candidate FALLBACK = home("com.android.tv.settings", "com.android.tv.settings.system.FallbackHome", true, -1000);
    private static final SelfSetup.Candidate FIRST_START = home("com.google.android.tungsten.setupwraith", "com.google.android.tungsten.setupwraith.RecoveryActivity", true, 5);
    private static final SelfSetup.Candidate OTHER = home("com.spocky.projengmenu", "com.spocky.projengmenu.ui.home.MainActivity", false, 0);

    @Test
    public void theHomeScreenThatIsHomeNowIsTheTvsOwn() {
        assertEquals(GOOGLE_TV, SelfSetup.tvHomeOf(OWN, GOOGLE_TV.pkg, Arrays.asList(ORBIT, OLD_TV, GOOGLE_TV)));
        assertEquals("a person's own choice counts too", OTHER, SelfSetup.tvHomeOf(OWN, OTHER.pkg, Arrays.asList(GOOGLE_TV, OTHER, ORBIT)));
    }

    @Test
    public void whenAndroidWouldAskItIsTheMakersOneThatRanksHighest() {
        assertEquals(GOOGLE_TV, SelfSetup.tvHomeOf(OWN, "android", Arrays.asList(OTHER, OLD_TV, ORBIT, GOOGLE_TV)));
        assertEquals("one that came with the TV, before one that was installed", OLD_TV, SelfSetup.tvHomeOf(OWN, "android", Arrays.asList(OTHER, OLD_TV)));
        assertEquals("Orbit is Home already", GOOGLE_TV, SelfSetup.tvHomeOf(OWN, OWN, Arrays.asList(ORBIT, GOOGLE_TV)));
    }

    @Test
    public void standInsAreNoHomeToGoBackTo() {
        assertEquals(OLD_TV, SelfSetup.tvHomeOf(OWN, FIRST_START.pkg, Arrays.asList(FIRST_START, FALLBACK, OLD_TV)));
        assertNull(SelfSetup.tvHomeOf(OWN, FALLBACK.pkg, Arrays.asList(ORBIT, FALLBACK)));
        assertNull(SelfSetup.tvHomeOf(OWN, "", Collections.emptyList()));
    }

    @Test
    public void theGuideIsForSomebodyWhoOpenedOrbitLikeAnApp() {
        assertTrue(SelfSetup.offers(true, false, false, false, false));
        assertFalse("the Home button, or a script", SelfSetup.offers(false, false, false, false, false));
        assertFalse("Orbit is Home already", SelfSetup.offers(true, true, false, false, false));
        assertFalse("its helper is on", SelfSetup.offers(true, false, true, false, false));
        assertFalse("a phone or a computer set the TV up", SelfSetup.offers(true, false, false, true, false));
        assertFalse("a trial from the phone", SelfSetup.offers(true, false, false, false, true));
    }

    @Test
    public void theHelperOfAStoresOrbitWaitsForTheYes() {
        assertTrue("switched on in the TV's Settings before the guide asked", SelfSetup.waitsForYes(true, false, false));
        assertFalse(SelfSetup.waitsForYes(true, true, false));
        assertFalse("a phone sets the TV up, and asked there", SelfSetup.waitsForYes(true, false, true));
        assertFalse("not from a store: a phone or a computer put it on the TV", SelfSetup.waitsForYes(false, false, false));
    }

    @Test
    public void theHelperIsOnWhenAndroidsOwnListHasIt() {
        String cls = "com.gathin.tvhome.HomeKeyService";
        assertTrue(SelfSetup.listed(OWN + "/" + cls, OWN, cls));
        assertTrue("among others", SelfSetup.listed("com.google.android.marvin.talkback/.TalkBackService:" + OWN + "/" + cls, OWN, cls));
        assertTrue("the short way to write it", SelfSetup.listed("com.gathin.tvhome/.HomeKeyService", "com.gathin.tvhome", cls));
        assertFalse("another service of ours", SelfSetup.listed(OWN + "/com.gathin.tvhome.InputKeyService", OWN, cls));
        assertFalse("an app whose name begins like ours", SelfSetup.listed(OWN + ".beta/" + cls, OWN, cls));
        assertFalse(SelfSetup.listed("", OWN, cls));
        assertFalse(SelfSetup.listed(null, OWN, cls));
    }

    @Test
    public void aHomeScreenChosenInAndroidsOwnSettingsCounts() {
        assertEquals(SelfSetup.ORBIT, SelfSetup.homeSeen(true, false));
        assertEquals("Orbit was Home, and the person chose another", SelfSetup.TV, SelfSetup.homeSeen(false, true));
        assertEquals("Google TV never lets Orbit be Home, so nothing was chosen", "", SelfSetup.homeSeen(false, false));
    }

    @Test
    public void onlyAScreenReaderMakesOrbitSpeak() {
        assertTrue("one that came with the TV", Spoken.reads("com.google.android.marvin.talkback", true));
        assertTrue(Spoken.reads("com.android.talkback", false));
        assertFalse("a button mapper that says it speaks", Spoken.reads("flar2.homebutton", false));
    }

    @Test
    public void theWayThroughSettingsIsInTheTvsOwnWordsOrNotShown() {
        Map<String, String> german = new HashMap<>();
        german.put("special_access", "Spezieller App-Zugriff");
        german.put("manage_notification_access_title", "Benachrichtigungszugriff");
        assertEquals(Arrays.asList("Spezieller App-Zugriff", "Benachrichtigungszugriff", "Orbit OS"),
                SelfSetup.trailOf("Orbit OS", german::get, "special_access", "manage_notification_access_title", null));
        assertNull("a maker who calls it something else", SelfSetup.trailOf("Orbit OS", german::get, "accessibility_services_category_title", null));
    }

    @Test
    public void onlyAStoreKeepsOrbitUpToDate() {
        assertTrue(SelfSetup.isStore("com.android.vending"));
        assertTrue(SelfSetup.isStore("com.amazon.venezia"));
        assertFalse("the debugging connection", SelfSetup.isStore("com.android.shell"));
        assertFalse("a file somebody opened", SelfSetup.isStore("com.google.android.packageinstaller"));
        assertFalse(SelfSetup.isStore(null));
    }
}
