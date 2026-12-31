// A pretend TV for a plain browser (the demo page): it answers every op in phone/SPEC.md the way the real door does,
// and tells the demo's TV picture what happened through window events ("orbit-mock").
//
// In the address bar: ?self is a TV that was set up on the TV itself, without developer mode; ?link is one that can be used
// from anywhere, as only a TV whose theme names Orbit's cloud project can (without it the demo offers no link); ?mock-ios
// makes the browser's pretend phone an iPhone (no volume buttons for Orbit, Sign in with Apple first); ?fresh and
// ?mock-fail=… are mock-setup.ts's.
import type { Account, AppEntry, DriveBackup, HomeLayout, KidsChange, KidsTime, Message, Phone, SignInWay, Status, TvKind, TvRef, TvState } from "./bridge";
import { MockScreen } from "./mock-screen";
import { createSetupMock } from "./mock-setup";
import { mark } from "./i18n";
import { TV_BUILD } from "./setup/build";

export type MockEvent =
  | { type: "focus"; index: number }
  | { type: "open"; label: string }
  | { type: "home" }
  | { type: "back" }
  | { type: "recents" }
  | { type: "cursor"; x: number; y: number }
  | { type: "click"; x: number; y: number; long: boolean }
  | { type: "scroll"; dy: number }
  | { type: "code"; code: string | null }
  | { type: "linkcode"; code: string | null }
  | { type: "volume"; volume: number; muted: boolean }
  | { type: "typed"; text: string }
  | { type: "overlay"; text: string }
  | { type: "menu"; index: number }
  /** Orbit OS's Control Center, on the remote's Settings key: open with a tile chosen, or closed (index -1). */
  | { type: "control"; index: number }
  | { type: "help"; on: boolean }
  | { type: "sleep" }
  /** Orbit Setup: Android's "Allow USB debugging?" on the TV, and the greeting's new name. */
  | { type: "adb"; on: boolean }
  | { type: "greetname"; name: string };

/** The Control Center's tiles, two rows of three; the gear (the TV's full Settings) is the first, as on the TV. */
export const MOCK_CONTROL = [mark("Settings"), "Wi-Fi", "Bluetooth", mark("Picture"), mark("Sound"), mark("Sleep timer")];
const CONTROL_SAYS: Record<string, string> = {
  "Wi-Fi": mark("Wi-Fi: Home network, connected"),
  Bluetooth: mark("Bluetooth: on"),
  Picture: mark("Picture: Vivid"),
  Sound: mark("Sound: Standard"),
  "Sleep timer": mark("Sleep timer: in 30 minutes"),
};

/** The pretend TV's Settings list (its rows move with up and down, as on the TV). */
export const MOCK_SETTINGS = [mark("Network & Internet"), mark("Accounts & Sign In"), mark("Apps"), mark("Display & Sound"), mark("Remotes & Accessories"), mark("System")];

type MockApp = AppEntry & { tint: [string, string] };

const ALL_APPS: MockApp[] = [
  // Neutral names only: the demo is what store reviewers and screenshots see, so no other company's apps are on it.
  { pkg: "demo.orbit.livetv", label: mark("Live TV"), tint: ["#b86bff", "#2a0b52"] },
  { pkg: "demo.orbit.movies", label: mark("Movies"), tint: ["#ff5a4e", "#5a0f12"] },
  { pkg: "demo.orbit.music", label: mark("Music"), tint: ["#1ed7a0", "#063426"] },
  { pkg: "demo.orbit.news", label: mark("News"), tint: ["#1aa3ff", "#062a52"] },
  { pkg: "demo.orbit.photos", label: mark("Photos"), tint: ["#f2c14e", "#3d2a06"] },
  { pkg: "demo.orbit.kids", label: mark("Kids"), tint: ["#ff8ad8", "#4a0b3a"] },
  { pkg: "demo.orbit.sports", label: mark("Sports"), tint: ["#3e5bff", "#120a3d"] },
  { pkg: "demo.orbit.games", label: mark("Games"), tint: ["#8b3dff", "#22074d"] },
  { pkg: "demo.orbit.apps", label: mark("Apps"), tint: ["#34a853", "#0b2f19"] },
  { pkg: "demo.orbit.browser", label: mark("Browser"), tint: ["#9aa3b5", "#1b2030"] },
  { pkg: "demo.orbit.share", label: mark("Screen share"), tint: ["#74d1ff", "#0b2638"] },
  { pkg: "demo.orbit.podcasts", label: mark("Podcasts"), tint: ["#ff8800", "#3d1d00"] },
];

const LIVE_TV = "demo.orbit.livetv";
/** On from the start; off in an app that does not carry Orbit Live TV (the iPhone's), whose demo promises none either. */
let withLiveTv = true;

/** The pretend TV's apps, as it has them now. */
export const mockApps = (): MockApp[] => (withLiveTv ? ALL_APPS : ALL_APPS.filter((a) => a.pkg !== LIVE_TV));

/** Whether the app that shows the pretend TV brings Orbit Live TV: the `phone` op's `liveTv`, once it is known. */
export function mockLiveTv(on: boolean) {
  withLiveTv = on;
}

const TOKEN_KEY = "orbit-mock-token";
/** The pretend Google Drive's hidden Orbit folder: the backups made in the demo. */
const DRIVE_KEY = "orbit-mock-drive";

type DriveFile = DriveBackup & { text: string };

function driveFiles(): DriveFile[] {
  try {
    const list = JSON.parse(localStorage.getItem(DRIVE_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function keepDrive(files: DriveFile[]) {
  try {
    localStorage.setItem(DRIVE_KEY, JSON.stringify(files));
  } catch {
    /* kept for this run only */
  }
}

const listed = ({ text: _text, ...b }: DriveFile): DriveBackup => b;
const ORBIT_TV = { name: "Family room", address: "192.168.1.20", port: 8090, udp: 8091 };

/**
 * `?make=samsung` (lg, roku, androidtv, firetv) in a browser: the pretend TV is one of another make (phone/SPEC.md,
 * "Every TV"), to see the remote as such a TV shows it. Never set inside the app.
 */
const PREVIEW_CAPS: Record<string, string[]> = {
  samsung: ["apps", "keys", "launch", "media", "mute", "open", "power", "settings", "source", "type", "volume"],
  lg: ["apps", "inputs", "keys", "launch", "media", "message", "mute", "nowPlaying", "open", "pointer", "power", "screenOff", "settings", "type", "volume", "volumeLevel"],
  roku: ["apps", "keys", "launch", "media", "nowPlaying", "open", "settings", "type"],
  androidtv: ["apps", "keys", "launch", "media", "mute", "nowPlaying", "open", "power", "recents", "settings", "source", "volume"],
  firetv: ["apps", "keys", "launch", "media", "mute", "nowPlaying", "open", "power", "settings", "type", "volume"],
};
const PREVIEW_MAKE = (() => {
  try {
    const make = new URLSearchParams(location.search).get("make");
    return make && PREVIEW_CAPS[make] ? (make as TvKind) : null;
  } catch {
    return null;
  }
})();
const inAddress = (name: string) => {
  try {
    return new URLSearchParams(location.search).get(name);
  } catch {
    return null;
  }
};
const SHARED = inAddress("share");
const HEARD = inAddress("hear");
/** These makes ask on the TV's own screen instead of showing a code (phone/SPEC.md, "Every TV"). */
const PREVIEW_ASKS = PREVIEW_MAKE === "samsung" || PREVIEW_MAKE === "lg" || PREVIEW_MAKE === "firetv";
const TV: TvRef = PREVIEW_MAKE
  ? { ...ORBIT_TV, port: 8002, udp: null, kind: PREVIEW_MAKE, model: "Preview", caps: PREVIEW_CAPS[PREVIEW_MAKE] }
  : ORBIT_TV;

/** The browser's pretend phone (the `phone` op): a page in a browser, or with ?mock-ios an iPhone. */
const WEB_PHONE: Phone = { platform: "web", volumeKeys: true, signIn: ["google"], quick: ["tile", "widget"], voice: "system", liveTv: true };
const IOS_PHONE: Phone = { platform: "ios", volumeKeys: false, signIn: ["apple", "google"], quick: [], voice: "page", liveTv: false };

/** The pretend accounts: Google's, and Apple's with a private relay address, as Hide My Email gives. */
const PRETEND_EMAIL: Record<SignInWay, string> = { google: "you@gmail.com", apple: "asha.k@privaterelay.appleid.com" };
/** The Google account whose Drive keeps the backups: an Apple account's backups go to one the person picks. */
const PRETEND_DRIVE = "you@gmail.com";
const signedOut = (): Account => ({
  signedIn: false,
  email: null,
  tvLinked: false,
  tvOnline: false,
  tvName: null,
  provider: null,
  available: true,
});

export function emitMock(e: MockEvent) {
  window.dispatchEvent(new CustomEvent<MockEvent>("orbit-mock", { detail: e }));
}

function banner(label: string, tint: [string, string]): string {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 180;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 320, 180);
  grad.addColorStop(0, tint[0]);
  grad.addColorStop(1, tint[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, 320, 180);
  const shine = g.createRadialGradient(80, 20, 0, 80, 20, 260);
  shine.addColorStop(0, "rgba(255,255,255,0.28)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = shine;
  g.fillRect(0, 0, 320, 180);
  g.fillStyle = "#fff";
  g.font = "600 34px Outfit, Inter, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(label, 160, 92);
  return c.toDataURL("image/png");
}

export function createMock(deliver: (m: Message) => void): (text: string) => void {
  let token: string | null = null;
  let iPhone = false;
  let selfMade = false;
  let canLink = false;
  try {
    const params = new URLSearchParams(location.search);
    iPhone = params.has("mock-ios");
    selfMade = params.has("self");
    canLink = params.has("link");
    // ?fresh is a TV that has never seen Orbit (mock-setup.ts): no phone is paired with it yet.
    if (params.has("fresh")) localStorage.removeItem(TOKEN_KEY);
    token = localStorage.getItem(TOKEN_KEY);
  } catch {
    token = null;
  }
  let status: Status = { state: "searching", tv: null, found: [], via: "wifi", error: null };
  let code: string | null = null;
  let tries = 5;
  let focus = 1;
  let cursor = { x: 640, y: 360 };
  const icons = new Map<string, string>();
  const state: TvState = {
    ok: true,
    tv: TV.name,
    app: "Home",
    pkg: "com.gathin.tvhome",
    title: "Evening Raga",
    artist: "Orbit Live TV",
    playing: false,
    position: 1_260_000,
    duration: 3_600_000,
    player: "Orbit Live TV",
    volume: 24,
    max: 100,
    muted: false,
    udp: 8091,
    pointer: true,
    build: TV_BUILD,
    can: ["message", "timer", "inputs", "care", "look", "kids", "cricket", ...(selfMade ? ["self"] : []), ...(canLink ? ["link"] : [])],
    ...(selfMade ? { self: "orbit" as const, store: true } : {}),
    sleepIn: 0,
    ...(PREVIEW_MAKE
      ? {
          app: "Netflix",
          pkg: "com.netflix.ninja",
          title: "",
          artist: "",
          player: null,
          playing: false,
          duration: 0,
          kind: PREVIEW_MAKE,
          volumeKnown: PREVIEW_MAKE === "lg",
          pointer: PREVIEW_MAKE === "lg",
          udp: null,
          build: undefined,
          can: undefined,
          sleepIn: undefined,
        }
      : {}),
  };
  let ticking = 0;
  let account: Account = signedOut();
  let linkCode: string | null = null;
  // Help mode: the TV's screen as pictures, about twice a second, and only when it changed (at least every 5 s).
  const screen = new MockScreen(mockApps, MOCK_SETTINGS);
  let helpTimer = 0;
  let screenSeq = 0;
  let lastPicture = "";
  let lastSent = 0;
  // What happened goes to the demo's TV picture and to the screen help mode photographs.
  const show = (e: MockEvent) => {
    screen.apply(e);
    emitMock(e);
  };
  const inSettings = () => screen.app === "Settings";
  const snap = () => {
    if (!helpTimer) return;
    const jpg = screen.picture(focus, state.playing && !!state.title && screen.app === state.app);
    const now = Date.now();
    if (jpg === lastPicture && now - lastSent < 5000) return;
    lastPicture = jpg;
    lastSent = now;
    deliver({ event: "screen", data: { jpg, w: 640, h: 360, seq: ++screenSeq, at: now } });
  };
  const helpOn = (on: boolean) => {
    if (on === !!helpTimer) return;
    if (on) {
      helpTimer = window.setInterval(snap, 500);
      show({ type: "help", on: true });
      lastPicture = "";
      later(350, snap);
    } else {
      window.clearInterval(helpTimer);
      helpTimer = 0;
      show({ type: "help", on: false });
    }
  };

  const later = (ms: number, f: () => void) => window.setTimeout(f, ms);
  const event = (name: string, data: unknown) => later(0, () => deliver({ event: name, data }));
  const reply = (id: number, data: unknown) => id && later(40 + Math.random() * 50, () => deliver({ id, ok: true, data }));
  const fail = (id: number, error: string, status?: number) => id && later(60, () => deliver({ id, ok: false, error, status }));
  const refuse = (id: number, error: string, reason: string) => id && later(80, () => deliver({ id, ok: false, error, reason }));
  const noAccount = (id: number) => refuse(id, "Sign in first. Orbit keeps the backups in Google Drive, for the account it is signed in with.", "noAccount");
  const setStatus = (s: Partial<Status>) => {
    status = { ...status, ...s };
    event("status", status);
  };
  /** The state as the TV says it. What is on at the start plays in Music where there is no Orbit Live TV. */
  const stateNow = (): TvState => (withLiveTv || state.player !== "Orbit Live TV" ? { ...state } : { ...state, player: "Music", artist: "" });
  const pushState = () => event("tvstate", stateNow());

  const connected = () => {
    setStatus({ state: "connected", tv: TV, error: null, pairing: null });
    pushState();
    window.clearInterval(ticking);
    ticking = window.setInterval(() => {
      if (state.playing) state.position = Math.min(state.duration, state.position + 2000);
      pushState();
    }, 2000);
  };

  // Through the pretend cloud: the same state, without the Wi-Fi.
  const connectedCloud = () => {
    pushState();
    window.clearInterval(ticking);
    ticking = window.setInterval(() => {
      if (state.playing) state.position = Math.min(state.duration, state.position + 2000);
      pushState();
    }, 2000);
  };

  /** What the pretend TV has open behind (TV care), and the memory each of them holds. */
  let openApps = [
    { pkg: "demo.orbit.movies", mb: 168 },
    { pkg: "demo.orbit.music", mb: 92 },
    { pkg: "demo.orbit.games", mb: 143 },
  ];
  let clearing = false;

  /** The pretend TV's Home, as "Make Home yours" left it, and a picture on its way to it. */
  const look = { layout: "orbit" as HomeLayout, there: false, on: false, dim: 40, thumb: "", name: "" };
  let pieces: string[] = [];

  /** The pretend TV's Kids' time: it counts nothing down, but every button does what it says. */
  let cricketTeams: string[] = [];
  let kidsPin = "";
  const kids: KidsTime = { pin: false, active: false, left: null, over: null, session: null, given: 0, free: false, daily: { on: false, minutes: 120, used: 45 }, night: { on: false, from: "21:00", to: "07:00" }, apps: [], forgetAt: null };
  const keepKids = () => {
    const daily = kids.daily.on ? Math.max(0, kids.daily.minutes - kids.daily.used) : null;
    const least = [kids.session, daily].filter((n): n is number => n !== null);
    kids.active = kids.daily.on || kids.night.on || kids.session !== null || kids.apps.length > 0;
    kids.left = kids.free || !least.length ? null : Math.min(...least) + kids.given;
    kids.over = kids.left === 0 ? (kids.session === 0 ? "session" : "daily") : null;
    state.kids = kids.active ? { left: kids.left, over: kids.over } : undefined;
    pushState();
  };

  const find = () => {
    setStatus({ state: "searching", found: [], tv: null, error: null });
    later(1400, () => {
      // A TV without Orbit OS has no door to find: the phone keeps looking (and offers Orbit Setup). A preview of
      // another make (?make=) is found by its own remote service.
      if (!PREVIEW_MAKE && !setup.orbitOn()) return;
      if (token) connected();
      else setStatus({ state: "found", found: [TV] });
    });
  };

  // Orbit Setup's ops: the TV's debugging connection, its apps and its scripts.
  // `orbit-setup.sh switch stock|orbit`, for a pretend TV that does not know it yet (an older mock-setup.ts answers
  // "not found"): the switch is played here instead, with the lines the real script says.
  let switching: { id: number; to: string; swallow: boolean } | null = null;
  const playSwitch = (id: number, to: string) => {
    const lines =
      to === "stock"
        ? ["@orbit step switch start", "on com.google.android.apps.tv.launcherx", "@orbit step switch ok", "@orbit done ok"]
        : ["@orbit step switch start", "off com.google.android.apps.tv.launcherx", "@orbit step switch ok", "@orbit done ok"];
    lines.forEach((line, i) => later(380 + i * 420, () => deliver({ event: "setupLine", data: { line } })));
    later(380 + lines.length * 420, () => {
      deliver({ event: "setupLine", data: { line: "@orbit-exit 0" } });
      deliver({ id, ok: true, data: { exit: 0 } });
    });
  };
  const fromSetup = (m: Message) => {
    const job = switching;
    if (job) {
      const line = m.event === "setupLine" ? String((m.data as { line?: unknown } | undefined)?.line ?? "") : "";
      if (!job.swallow && /orbit-setup\.sh switch \w+: not found$/.test(line)) {
        job.swallow = true;
        playSwitch(job.id, job.to);
        return;
      }
      if (job.swallow && (line.startsWith("@orbit-exit") || m.id === job.id)) {
        if (m.id === job.id) switching = null;
        return;
      }
      if (m.id === job.id) switching = null;
    }
    deliver(m);
  };

  const setup = createSetupMock({
    tv: TV,
    deliver: fromSetup,
    show: (e) => show(e),
    adopt: (given) => {
      token = given;
      try {
        localStorage.setItem(TOKEN_KEY, given);
      } catch {
        /* paired until reload */
      }
      connected();
      return status;
    },
    gone: () => {
      window.clearInterval(ticking);
      if (status.state === "connected" && status.via !== "cloud") setStatus({ state: "offline", error: "The TV does not answer." });
    },
  });

  // An app comes to the front: only Live TV has something on (Music, where there is no Live TV), paused, as a person's
  // TV would.
  const open = (i: number) => {
    const app = mockApps()[i];
    const live = app.label === "Live TV";
    state.app = app.label;
    state.pkg = app.pkg;
    state.player = live ? "Orbit Live TV" : app.label;
    state.title = live || (!withLiveTv && app.label === "Music") ? "Evening Raga" : "";
    state.artist = live ? "Orbit Live TV" : "";
    state.playing = false;
    show({ type: "open", label: app.label });
    pushState();
  };

  // The Control Center over whatever is on: the arrows move between its tiles, OK uses one, Back closes it.
  let control = -1;
  const controlTo = (i: number) => show({ type: "control", index: (control = i) });
  const controlKeys: Record<string, () => void> = {
    left: () => controlTo(control % 3 === 0 ? control : control - 1),
    right: () => controlTo(control % 3 === 2 ? control : control + 1),
    up: () => controlTo(control >= 3 ? control - 3 : control),
    down: () => controlTo(control < 3 ? control + 3 : control),
    ok: () => {
      const tile = MOCK_CONTROL[control];
      if (tile === "Settings") {
        controlTo(-1);
        openSettings();
      } else show({ type: "overlay", text: CONTROL_SAYS[tile] ?? tile });
    },
    back: () => controlTo(-1),
    home: () => {
      controlTo(-1);
      keys.home();
    },
    settings: () => controlTo(-1),
  };

  // Settings in front: up and down move its rows, OK opens one.
  const menuTo = (row: number) => show({ type: "menu", index: Math.max(0, Math.min(MOCK_SETTINGS.length - 1, row)) });
  const openRow = () => show({ type: "overlay", text: MOCK_SETTINGS[screen.menu] });

  // A click on the TV's screen, as the real TV does it: on Home the row turns to the card under the ring and the middle
  // card opens; in Settings a row is chosen, and a chosen one opens.
  const clickAt = (x: number, y: number) => {
    const hit = screen.hit(x, y, focus);
    if (!hit) return;
    if ("card" in hit) {
      if (hit.card === focus) open(focus);
      else show({ type: "focus", index: (focus = hit.card) });
    } else if (hit.row === screen.menu) openRow();
    else menuTo(hit.row);
  };

  const openSettings = () => {
    state.app = "Settings";
    state.pkg = "com.android.tv.settings";
    state.title = "";
    state.playing = false;
    show({ type: "open", label: "Settings" });
    pushState();
  };

  const keys: Record<string, () => void> = {
    left: () => !inSettings() && show({ type: "focus", index: (focus = Math.max(0, focus - 1)) }),
    right: () => !inSettings() && show({ type: "focus", index: (focus = Math.min(mockApps().length - 1, focus + 1)) }),
    up: () => (inSettings() ? menuTo(screen.menu - 1) : show({ type: "focus", index: focus })),
    down: () => (inSettings() ? menuTo(screen.menu + 1) : show({ type: "focus", index: focus })),
    ok: () => (inSettings() ? openRow() : open(focus)),
    back: () => show({ type: "back" }),
    home: () => {
      state.app = "Home";
      state.pkg = "com.gathin.tvhome";
      show({ type: "home" });
    },
    recents: () => show({ type: "recents" }),
    // Orbit OS: the remote's Settings key opens the Control Center; its gear opens the TV's full Settings.
    settings: () => controlTo(0),
    mute: () => {
      state.muted = !state.muted;
      show({ type: "volume", volume: state.volume, muted: state.muted });
    },
    volup: () => {
      state.muted = false;
      state.volume = Math.min(state.max, state.volume + 3);
      show({ type: "volume", volume: state.volume, muted: state.muted });
    },
    voldown: () => {
      state.volume = Math.max(0, state.volume - 3);
      show({ type: "volume", volume: state.volume, muted: state.muted });
    },
  };

  return (text: string) => {
    const { id, op, args = {} } = JSON.parse(text) as { id: number; op: string; args: any };
    switch (op) {
      case "hello":
        reply(id, status);
        find();
        // ?share=<text>: as if another app had shared it to Orbit.
        if (SHARED) {
          const url = /https?:\/\/\S+/.exec(SHARED)?.[0] ?? null;
          later(1800, () => event("shared", { text: SHARED, title: null, url, video: !!url && /youtu/.test(url) }));
        }
        return;
      case "status":
        return reply(id, status);
      case "discover":
        find();
        return reply(id, { found: [] });
      case "connect":
      case "manualAddress":
        if (token) connected();
        else if (PREVIEW_ASKS) {
          setStatus({ state: "pairing", tv: TV, error: null, pairing: { how: "allow" } });
          // Someone at the TV accepts after a moment.
          later(4000, () => {
            if (status.state === "pairing") connected();
          });
        } else setStatus({ state: "needsPairing", tv: TV, error: null });
        return reply(id, status);
      case "askCode":
        code = String(Math.floor(100000 + Math.random() * 900000));
        tries = 5;
        show({ type: "code", code });
        setStatus({ state: "needsPairing", tv: TV, error: null });
        return reply(id, {});
      case "pair":
        if (!code) return fail(id, "There is no pairing code on the TV now. Ask the TV for one.", 409);
        if (String(args.code) !== code) {
          tries--;
          if (tries <= 0) {
            code = null;
            show({ type: "code", code: null });
            return fail(id, "Too many wrong codes. Ask the TV for a new one.", 429);
          }
          return fail(id, `That is not the code on the TV. ${tries === 1 ? "One try left." : `${tries} tries left.`}`, 403);
        }
        code = null;
        show({ type: "code", code: null });
        token = "mock";
        try {
          localStorage.setItem(TOKEN_KEY, token);
        } catch {
          /* private window: paired until reload */
        }
        connected();
        return reply(id, status);
      case "forget":
        token = null;
        try {
          localStorage.removeItem(TOKEN_KEY);
        } catch {
          /* nothing kept */
        }
        window.clearInterval(ticking);
        find();
        return reply(id, status);
      case "state":
        return reply(id, stateNow());
      case "apps":
        return reply(id, mockApps().map(({ pkg, label }) => ({ pkg, label })));
      case "icon": {
        const app = mockApps().find((a) => a.pkg === args.pkg);
        if (!app) return fail(id, "That app has no picture.", 404);
        if (!icons.has(app.pkg)) icons.set(app.pkg, banner(app.label, app.tint));
        return reply(id, { src: icons.get(app.pkg) });
      }
      case "key":
        if (control >= 0 && controlKeys[args.key]) controlKeys[args.key]();
        else keys[args.key]?.();
        return reply(id, {});
      case "volumeStep":
        keys[args.dir === "up" ? "volup" : "voldown"]();
        return reply(id, {});
      case "media":
        if (args.action === "play_pause") state.playing = !state.playing;
        if (args.action === "forward") state.position = Math.min(state.duration, state.position + 10_000);
        if (args.action === "rewind") state.position = Math.max(0, state.position - 10_000);
        pushState();
        return reply(id, {});
      case "volume":
        state.volume = Math.max(0, Math.min(state.max, Math.round(args.level)));
        state.muted = false;
        show({ type: "volume", volume: state.volume, muted: false });
        return reply(id, { volume: state.volume, max: state.max });
      case "type":
        show({ type: "typed", text: String(args.text ?? "") });
        return reply(id, { ok: true, entered: !!args.submit });
      case "open":
        show({ type: "open", label: "Browser" });
        // A moment on the way, as a real TV takes to open its app.
        later(900, () => deliver({ id, ok: true, data: { ok: true, opened: "Browser", ...(PREVIEW_MAKE === "samsung" ? { waits: true } : {}) } }));
        return;
      case "launch": {
        const i = mockApps().findIndex((a) => a.pkg === args.pkg);
        if (i >= 0) {
          focus = i;
          show({ type: "focus", index: i });
          open(i);
        }
        return reply(id, {});
      }
      case "sleep":
        show({ type: "sleep" });
        return reply(id, {});
      case "inputs":
        return reply(id, [
          { id: "HDMI_1", label: "Set-top box", port: "HDMI 1", connected: true },
          { id: "HDMI_2", label: "HDMI 2", port: null, connected: false },
          { id: "HDMI_3", label: "PlayStation", port: "HDMI 3", connected: true },
          { id: "AV_1", label: "AV 1", port: null, connected: false },
        ]);
      case "input":
        return reply(id, {});
      case "screen":
        state.screen = args.on === true;
        pushState();
        return reply(id, {});
      case "pointer":
        if (args.type === "move") {
          cursor = { x: Math.max(0, Math.min(1279, cursor.x + args.dx)), y: Math.max(0, Math.min(719, cursor.y + args.dy)) };
          show({ type: "cursor", ...cursor });
        } else if (args.type === "scroll") {
          show({ type: "scroll", dy: args.dy });
        } else if (args.type === "click" || args.type === "longpress") {
          show({ type: "click", ...cursor, long: args.type === "longpress" });
          if (args.type === "click") clickAt(cursor.x, cursor.y);
          reply(id, {});
        } else reply(id, {});
        return;
      case "help":
        helpOn(!!args.on);
        return reply(id, { ok: true, on: !!args.on });
      case "tapAt": {
        // The ring jumps to the spot and clicks there.
        const x = Math.max(0, Math.min(1279, Math.round(Number(args.x) || 0)));
        const y = Math.max(0, Math.min(719, Math.round(Number(args.y) || 0)));
        cursor = { x, y };
        show({ type: "cursor", x, y });
        show({ type: "click", x, y, long: false });
        clickAt(x, y);
        return reply(id, { ok: true });
      }
      case "phone":
        return reply(id, iPhone ? IOS_PHONE : WEB_PHONE);
      case "listen": {
        // ?hear=<words> is what the pretend phone hears; the words come one by one, as a recogniser gives them.
        const words = (HEARD ?? "volume up").split(" ");
        words.forEach((_, i) => later(500 + i * 260, () => event("hearing", { words: words.slice(0, i + 1).join(" "), level: 0.3 + Math.random() * 0.7 })));
        later(900 + words.length * 260, () => deliver({ id, ok: true, data: { texts: [words.join(" ")] } }));
        return;
      }
      case "stopListening":
        return;
      case "message":
        show({ type: "overlay", text: [args.from, args.text].filter(Boolean).join(": ") });
        return reply(id, { ok: true, shown: "now" });
      case "cricket": {
        if (Array.isArray(args.teams)) cricketTeams = args.teams;
        const mine = (...names: string[]) => names.some((n) => cricketTeams.some((team) => team.toLowerCase() === n.toLowerCase()));
        const match = (one: [string, string, boolean], other: [string, string, boolean], won: string | null = null) => ({
          sides: [one, other].map(([name, score, batting]) => ({ name, score, batting })),
          live: !won && !!one[1],
          won,
          mine: mine(one[0], other[0]),
        });
        return reply(id, {
          ok: true,
          teams: cricketTeams,
          source: "ESPNcricinfo",
          matches: [
            match(["India", "186/4", true], ["Australia", "241/8", false]),
            match(["Sri Lanka", "204", false], ["Nepal", "207/6", true], "Nepal"),
            match(["England Women", "", false], ["India Women", "", false]),
          ],
        });
      }
      case "self":
        if (args.home === "orbit" || args.home === "tv") {
          state.self = args.home;
          show({ type: args.home === "tv" ? "open" : "home", label: "TV" } as MockEvent);
          pushState();
        }
        return reply(id, { home: state.self ?? "orbit", ask: !!(args.leave || args.update) });
      case "kids": {
        const { pin, forget, ...what } = args as KidsChange;
        if (Object.keys(what).length && kids.pin && pin !== kidsPin) return fail(id, "That is not the PIN.", 403);
        if (pin && pin !== kidsPin) return fail(id, "That is not the PIN.", 403);
        if (what.newPin) kidsPin = what.newPin;
        if (forget) kids.forgetAt = Date.now() + 24 * 3600_000;
        if (what.off) {
          kidsPin = "";
          Object.assign(kids, { session: null, given: 0, free: false, apps: [], forgetAt: null });
          kids.daily.on = kids.night.on = false;
        }
        kids.pin = !!kidsPin;
        Object.assign(kids.daily, what.daily);
        Object.assign(kids.night, what.night);
        if (what.apps) kids.apps = what.apps;
        if (what.start) Object.assign(kids, { session: what.start, given: 0, free: false });
        if (what.more) kids.given += what.more;
        if (what.end) kids.session = null;
        if (what.free) Object.assign(kids, { free: true, session: null, given: 0 });
        if (what.stop) Object.assign(kids, { session: 0, given: 0, free: false });
        keepKids();
        return reply(id, structuredClone(kids));
      }
      case "look":
        if (args.layout) look.layout = args.layout;
        if (typeof args.dim === "number") look.dim = args.dim;
        if (typeof args.wallpaper === "boolean") look.on = args.wallpaper && look.there;
        if (typeof args.name === "string") {
          look.name = args.name;
          show({ type: "greetname", name: args.name });
        }
        return reply(id, {
          ok: true,
          layout: look.layout,
          layouts: ["orbit", "cinema", "dock", "grid"],
          wallpaper: { there: look.there, on: look.on, dim: look.dim, ...(args.thumb && look.there ? { thumb: look.thumb } : {}) },
          name: look.name,
        });
      case "wallpaper":
        if (args.part === 0) pieces = [];
        pieces.push(atob(String(args.data)));
        if (args.part === args.of - 1) Object.assign(look, { there: true, on: true, thumb: btoa(pieces.join("")) });
        return later(60, () => deliver({ id, ok: true, data: { ok: true, got: args.part + 1 } }));
      case "pickPhoto": {
        // A plain browser's own question for a file (in the app this op is the phone's, also in demo mode).
        const ask = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
        ask.onchange = () => {
          const file = ask.files?.[0];
          if (!file) return reply(id, { src: null });
          const reader = new FileReader();
          reader.onload = () => reply(id, { src: String(reader.result) });
          reader.readAsDataURL(file);
        };
        ask.oncancel = () => reply(id, { src: null });
        return ask.click();
      }
      case "care": {
        if (args.clear && !clearing) {
          clearing = true;
          const gone = openApps.length;
          later(700 + gone * 900, () => {
            clearing = false;
            openApps = [];
            show({ type: "home" });
          });
        }
        const busy = openApps.reduce((sum, a) => sum + a.mb, 0);
        return reply(id, {
          ok: true,
          memory: { free: 780 - busy, total: 1948, low: false },
          storage: { free: 1460, total: 5320 },
          open: openApps.map((a) => ({ pkg: a.pkg, label: mockApps().find((m) => m.pkg === a.pkg)?.label ?? a.pkg })),
          clearing,
          up: 12 * 24 * 60 + 200,
        });
      }
      case "timer":
        state.sleepIn = Math.max(0, Number(args.minutes) || 0);
        pushState();
        return reply(id, { ok: true, minutes: state.sleepIn });
      case "search":
        show({ type: "typed", text: String(args.text ?? "") });
        return reply(id, { ok: true, opened: args.youTube ? "YouTube" : "search" });
      case "quickAdd":
        // As if the person said yes to Android's question.
        later(700, () => deliver({ id, ok: true, data: { added: true } }));
        return;
      case "account":
        return reply(id, account);
      case "signIn":
        // Either sheet, whatever the pretend phone: in the app's demo the real phone (an iPhone too) chose the ways.
        later(900, () => {
          const way: SignInWay = args.with === "apple" ? "apple" : "google";
          account = { ...account, signedIn: true, email: PRETEND_EMAIL[way], provider: way };
          event("account", account);
          deliver({ id, ok: true, data: account });
          // A TV that can be linked and is not yet shows its code at the top of Home.
          if (canLink && !account.tvLinked) show({ type: "linkcode", code: (linkCode = String(Math.floor(10_000_000 + Math.random() * 89_999_999))) });
        });
        return;
      case "signOut":
        account = signedOut();
        event("account", account);
        return reply(id, account);
      case "linkTv":
        if (!linkCode || String(args.code) !== linkCode) return fail(id, "That code is not on the TV.", 403);
        later(1100, () => {
          linkCode = null;
          show({ type: "linkcode", code: null });
          account = { ...account, tvLinked: true, tvOnline: true, tvName: TV.name };
          event("account", account);
          deliver({ id, ok: true, data: account });
          setStatus({ state: "connected", via: "cloud", tv: { name: TV.name, address: "cloud", port: 0, udp: null } });
          connectedCloud();
        });
        return;
      case "unlinkTv":
        account = { ...account, tvLinked: false, tvOnline: false, tvName: null };
        event("account", account);
        find();
        return reply(id, account);
      case "haptic": {
        const pattern = { tick: 6, light: 10, medium: 18, heavy: 28, success: [12, 40, 12], error: [30, 50, 30] }[
          args.kind as string
        ];
        if (pattern && "vibrate" in navigator) navigator.vibrate(pattern as number | number[]);
        return id ? reply(id, {}) : undefined;
      }
      case "keepAwake":
      case "settings":
        return reply(id, {});
      // ---- the pretend Google Drive (phone/SPEC.md, "Backups in Google Drive") ----
      case "backupSave": {
        if (!account.signedIn) return noAccount(id);
        const text = String(args.text ?? "");
        later(700, () => {
          const file: DriveFile = {
            id: `demo-${Date.now().toString(36)}`,
            tv: String(args.tv ?? "TV"),
            address: String(args.address ?? ""),
            model: typeof args.model === "string" ? args.model : null,
            at: Number(args.at) || Date.now(),
            size: new TextEncoder().encode(text).length,
            text,
          };
          keepDrive([file, ...driveFiles()]);
          deliver({ id, ok: true, data: listed(file) });
        });
        return;
      }
      case "backupList":
        if (!account.signedIn) return noAccount(id);
        later(500, () =>
          deliver({ id, ok: true, data: { backups: driveFiles().map(listed), email: account.provider === "apple" ? PRETEND_DRIVE : account.email } }),
        );
        return;
      case "backupLoad": {
        if (!account.signedIn) return noAccount(id);
        const file = driveFiles().find((f) => f.id === args.id);
        if (!file) return refuse(id, "That backup is no longer in your Google Drive.", "notFound");
        return reply(id, { text: file.text });
      }
      case "backupDelete":
        if (!account.signedIn) return noAccount(id);
        keepDrive(driveFiles().filter((f) => f.id !== args.id));
        return reply(id, {});
      case "deleteAccount": {
        if (!account.signedIn) return fail(id, "Sign in first.", 401);
        later(1400, () => {
          const removed = args.backups ? driveFiles().length : null;
          if (args.backups) keepDrive([]);
          account = signedOut();
          event("account", account);
          deliver({ id, ok: true, data: { removed, account } });
        });
        return;
      }
      default:
        if (op === "setupRun") {
          const m = /orbit-setup\.sh switch (stock|orbit)\s*$/.exec(String(args.cmd ?? ""));
          if (m) switching = { id, to: m[1], swallow: false };
        }
        if (setup.handle(id, op, args)) return;
        return fail(id, `Unknown op ${op}`, 400);
    }
  };
}
