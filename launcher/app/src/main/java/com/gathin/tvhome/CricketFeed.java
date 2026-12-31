package com.gathin.tvhome;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Live cricket as ESPNcricinfo's open feed tells it (RSS, a line for each match): "Canterbury 189/4 * v Auckland 188/7".
 * The star is the side that bats. A side with two innings has both, in no order that can be relied on, so the innings
 * that is being played is the one that changed since last time. Only what the line can be sure of is said: a wicket,
 * fifty more runs, the other side's turn, and a chase that is over. No Android here.
 */
final class CricketFeed {

    static final class Innings {
        final int runs, wickets;

        Innings(int runs, int wickets) {
            this.runs = runs;
            this.wickets = wickets;
        }

        boolean allOut() {
            return wickets >= 10;
        }

        @Override
        public String toString() {
            return allOut() ? String.valueOf(runs) : runs + "/" + wickets;
        }
    }

    static final class Side {
        final String name;
        final List<Innings> innings;
        final boolean batting;

        Side(String name, List<Innings> innings, boolean batting) {
            this.name = name;
            this.innings = innings;
            this.batting = batting;
        }

        /** "IND 374 & 27/1": what is over first, what is still played last. */
        String score() {
            StringBuilder out = new StringBuilder(shortName(name));
            List<Innings> order = new ArrayList<>(innings);
            // The feed turns two finished innings about from one reading to the next: the larger one always first.
            Collections.sort(order, (a, b) -> a.allOut() != b.allOut() ? Boolean.compare(b.allOut(), a.allOut()) : b.runs - a.runs);
            for (int i = 0; i < order.size(); i++) out.append(i == 0 ? " " : " & ").append(order.get(i));
            return out.toString();
        }
    }

    static final class Match {
        final String id;
        final Side first, second;

        Match(String id, Side first, Side second) {
            this.id = id;
            this.first = first;
            this.second = second;
        }

        boolean started() {
            return !first.innings.isEmpty() || !second.innings.isEmpty();
        }

        /** The side at the crease; the first one until somebody is. */
        Side batting() {
            return second.batting ? second : first;
        }

        Side bowling() {
            return second.batting ? first : second;
        }

        /** Who has surely won: a chase that passed the score, or was all out below it, in a match of one innings each. */
        Side winner() {
            if (first.innings.size() != 1 || second.innings.size() != 1 || !first.batting && !second.batting) return null;
            Innings chase = batting().innings.get(0), mark = bowling().innings.get(0);
            if (chase.runs > mark.runs) return batting();
            return chase.allOut() && chase.runs < mark.runs ? bowling() : null;
        }

        boolean has(Collection<String> teams) {
            for (String team : teams) if (plain(first.name).equals(plain(team)) || plain(second.name).equals(plain(team))) return true;
            return false;
        }
    }

    enum News { NONE, BEGINS, WICKET, RUNS, TURN, WON }

    private static final Pattern ITEM = Pattern.compile("<item>(.*?)</item>", Pattern.DOTALL);
    private static final Pattern TITLE = Pattern.compile("<title>(?:<!\\[CDATA\\[)?(.*?)(?:\\]\\]>)?</title>", Pattern.DOTALL);
    private static final Pattern GUID = Pattern.compile("<guid[^>]*>(.*?)</guid>", Pattern.DOTALL);
    private static final Pattern SCORES = Pattern.compile("\\s+(\\d{1,4}(?:/\\d{1,2})?(?:\\s*(?:&|and)\\s*\\d{1,4}(?:/\\d{1,2})?)?)\\s*$");
    private static final Pattern ONE = Pattern.compile("(\\d{1,4})(?:/(\\d{1,2}))?");

    private static final Map<String, String> SHORT = new HashMap<>();

    static {
        String[][] teams = {{"India", "IND"}, {"Australia", "AUS"}, {"England", "ENG"}, {"Pakistan", "PAK"},
                {"South Africa", "SA"}, {"New Zealand", "NZ"}, {"Sri Lanka", "SL"}, {"Bangladesh", "BAN"},
                {"West Indies", "WI"}, {"Afghanistan", "AFG"}, {"Ireland", "IRE"}, {"Zimbabwe", "ZIM"},
                {"Netherlands", "NED"}, {"Nepal", "NEP"}, {"Scotland", "SCO"}, {"United Arab Emirates", "UAE"},
                {"Chennai Super Kings", "CSK"}, {"Mumbai Indians", "MI"}, {"Royal Challengers Bengaluru", "RCB"},
                {"Royal Challengers Bangalore", "RCB"}, {"Kolkata Knight Riders", "KKR"}, {"Rajasthan Royals", "RR"},
                {"Sunrisers Hyderabad", "SRH"}, {"Delhi Capitals", "DC"}, {"Punjab Kings", "PBKS"}, {"Gujarat Titans", "GT"},
                {"Lucknow Super Giants", "LSG"}};
        for (String[] t : teams) SHORT.put(plain(t[0]), t[1]);
    }

    private CricketFeed() {}

    static List<Match> read(String xml) {
        List<Match> out = new ArrayList<>();
        Matcher item = ITEM.matcher(xml);
        while (item.find()) {
            Matcher title = TITLE.matcher(item.group(1)), guid = GUID.matcher(item.group(1));
            if (!title.find()) continue;
            String line = text(title.group(1));
            Match match = match(guid.find() ? text(guid.group(1)) : line, line);
            if (match != null) out.add(match);
        }
        return out;
    }

    /** One line of the feed; null when it is no match. */
    static Match match(String id, String line) {
        String[] sides = line.trim().split("\\s+v\\s+", 2);
        if (sides.length < 2) return null;
        Side first = side(sides[0]), second = side(sides[1]);
        return first.name.isEmpty() || second.name.isEmpty() ? null : new Match(id, first, second);
    }

    private static Side side(String words) {
        String rest = words.trim();
        boolean batting = rest.endsWith("*");
        if (batting) rest = rest.substring(0, rest.length() - 1).trim();
        List<Innings> innings = new ArrayList<>();
        Matcher scores = SCORES.matcher(rest);
        if (scores.find()) {
            Matcher one = ONE.matcher(scores.group(1));
            while (one.find()) innings.add(new Innings(Integer.parseInt(one.group(1)), one.group(2) == null ? 0 : Integer.parseInt(one.group(2))));
            rest = rest.substring(0, scores.start()).trim();
        }
        return new Side(rest, Collections.unmodifiableList(innings), batting);
    }

    private static String text(String xml) {
        return xml.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&#39;", "'")
                .replace("&amp;", "&").replaceAll("\\s+", " ").trim();
    }

    /** What happened since the feed was read before, the weightiest first. */
    static News since(Match before, Match now) {
        if (!now.started()) return News.NONE;
        if (before == null || !before.started()) return News.BEGINS;
        if (now.winner() != null) return before.winner() == null ? News.WON : News.NONE;
        if (!now.batting().name.equals(before.batting().name)) return News.TURN;
        int[] was = total(before.batting()), is = total(now.batting());
        if (now.batting().innings.size() == before.batting().innings.size() && is[1] > was[1]) return News.WICKET;
        Innings changed = changed(before.batting(), now.batting());
        if (changed != null && changed.runs / 50 > (changed.runs - (is[0] - was[0])) / 50) return News.RUNS;
        return News.NONE;
    }

    private static int[] total(Side side) {
        int runs = 0, wickets = 0;
        for (Innings one : side.innings) {
            runs += one.runs;
            wickets += one.wickets;
        }
        return new int[] {runs, wickets};
    }

    /** The innings of this side that is not as it was. */
    private static Innings changed(Side before, Side now) {
        List<String> old = new ArrayList<>();
        for (Innings one : before.innings) old.add(one.toString());
        for (Innings one : now.innings) if (!old.remove(one.toString())) return one;
        return null;
    }

    /** "India" -> "IND", "India Women" -> "IND-W"; a long name nobody shortens by its first letters. */
    static String shortName(String name) {
        String plain = plain(name);
        boolean women = plain.endsWith(" women");
        String code = SHORT.get(women ? plain.substring(0, plain.length() - 6) : plain);
        if (code != null) return women ? code + "-W" : code;
        if (name.length() <= 18) return name;
        StringBuilder letters = new StringBuilder();
        for (String word : name.split("\\s+")) if (!word.isEmpty() && Character.isLetterOrDigit(word.charAt(0))) letters.append(Character.toUpperCase(word.charAt(0)));
        return letters.length() < 2 ? name : letters.toString();
    }

    static String plain(String name) {
        return name.trim().toLowerCase(Locale.ROOT);
    }

    /** Team names from a phone: short lines, each once. */
    static List<String> teams(Collection<String> asked) {
        List<String> out = new ArrayList<>(), seen = new ArrayList<>();
        for (String one : asked) {
            String name = PhoneDesk.line(one == null ? "" : one, 40);
            if (name.isEmpty() || seen.contains(plain(name)) || out.size() >= 12) continue;
            seen.add(plain(name));
            out.add(name);
        }
        return out;
    }
}
