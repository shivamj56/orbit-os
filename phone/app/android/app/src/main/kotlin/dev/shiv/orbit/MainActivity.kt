package dev.shiv.orbit

import android.app.PendingIntent
import android.app.StatusBarManager
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.view.KeyEvent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import kotlin.concurrent.thread

/**
 * Orbit's only activity. Besides hosting Flutter (and the page's WebView), it does what Dart cannot:
 *
 * - the phone's own volume keys: while Dart says so (the page's `settings` op allows it and a paired TV is answering),
 *   both the press and the release of KEYCODE_VOLUME_UP/DOWN are consumed here, so the phone's volume panel never
 *   shows, and each press (auto-repeat included) goes to Dart as `volumeKey`;
 * - Back with nowhere to go back to moves the task behind (like Home) instead of finishing it, so Orbit opens again
 *   at once, still connected;
 * - the cache directory for app pictures;
 * - Orbit's public pages (privacy policy, account deletion) in the phone's browser: the WebView never leaves the page;
 * - what another app shared to Orbit ([ShareActivity]), kept until Dart takes it;
 * - offering the remote outside the app: its tile in the notification panel ([RemoteTile]) and its widget on the home
 *   screen ([RemoteWidget]), which it tells which TV they work;
 * - listening, for speaking to the TV: the phone's own recogniser asks and listens in its own window, so Orbit never has
 *   the microphone; only the words come back;
 * - one picture for the TV's Home, from the phone's own picker ([PhotoPick]).
 *
 * Channel `dev.shiv.orbit/native`: Dart -> here `setVolumeKeys(bool)`, `moveTaskToBack`, `cacheDir`, `openUrl(String)`,
 * `takeShared` (`{"text","title"}` or null, once), `quickAdds` (what can be offered, of "tile" and "widget"),
 * `addQuick(String)` (true once it is there), `setQuickTv(String?)`, `voice` ("system" when the phone can listen),
 * `listen({"language","prompt"})` (what was heard, the best guess first; empty when nothing was), `pickPhoto` (the picture
 * as a JPEG, or null); here -> Dart `volumeKey({"dir": "up"|"down", "repeat": n})` and
 * `shared` (something new to take).
 */
class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var adbKey: AdbKey? = null
    private var atvIdentity: AtvIdentity? = null
    private var adverts: AdvertResolver? = null
    private var volumeKeys = false

    /** The volume keys whose press was taken: their release is taken too, whatever happened in between. */
    private val heldKeys = HashSet<Int>()

    /** Who waits for the words while the phone's recogniser is on screen. */
    private var listening: MethodChannel.Result? = null

    /** Who waits for a picture while the phone's picker is on screen. */
    private var picking: MethodChannel.Result? = null

    /** What another app shared, until Dart takes it. */
    private var shared: Map<String, String?>? = null

    override fun onCreate(state: Bundle?) {
        // A window made again from its saved state shares nothing a second time.
        if (state == null) keepShared(intent)
        super.onCreate(state)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (keepShared(intent)) channel?.invokeMethod("shared", null)
    }

    /** True when [from] brought something shared. Opened again from Recents, Android repeats the old intent: not that. */
    private fun keepShared(from: Intent?): Boolean {
        if (from?.action != ACTION_SHARED || from.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return false
        val text = from.getStringExtra(Intent.EXTRA_TEXT) ?: return false
        shared = mapOf("text" to text, "title" to from.getStringExtra(Intent.EXTRA_SUBJECT))
        return true
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val native = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
        native.setMethodCallHandler { call, result ->
            when (call.method) {
                "setVolumeKeys" -> {
                    volumeKeys = call.arguments == true
                    result.success(null)
                }
                "moveTaskToBack" -> {
                    moveTaskToBack(true)
                    result.success(null)
                }
                "cacheDir" -> result.success(cacheDir.absolutePath)
                "voice" -> {
                    val there = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).resolveActivity(packageManager) != null
                    result.success(if (there) "system" else null)
                }
                "listen" -> listen(call.argument("language"), call.argument("prompt"), result)
                "pickPhoto" -> pickPhoto(result)
                "quickAdds" -> result.success(quickAdds())
                "addQuick" -> addQuick(call.arguments as? String) { result.success(it) }
                "setQuickTv" -> {
                    RemoteWidget.setTv(applicationContext, call.arguments as? String)
                    result.success(null)
                }
                "takeShared" -> {
                    result.success(shared)
                    shared = null
                }
                // Dart only sends https links to Orbit's own pages (OrbitBridge.isPublicLink).
                "openUrl" -> {
                    val url = call.arguments as? String
                    if (url == null || !url.startsWith("https://")) {
                        result.success(false)
                    } else {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE))
                            result.success(true)
                        } catch (e: ActivityNotFoundException) {
                            result.success(false)
                        }
                    }
                }
                else -> result.notImplemented()
            }
        }
        channel = native

        // Orbit Setup's RSA key and signing (phone/SPEC.md, `setupConnect`), on its own channel.
        adbKey = AdbKey(applicationContext).also { it.register(flutterEngine.dartExecutor.binaryMessenger) }

        // The client certificate Google TVs pair with (tv/brands/android_tv.dart), on its own channel.
        atvIdentity = AtvIdentity(applicationContext).also { it.register(flutterEngine.dartExecutor.binaryMessenger) }

        // The addresses behind mDNS adverts when package:nsd no longer gives them (tv/bonjour.dart), on its own channel.
        adverts = AdvertResolver(applicationContext).also { it.register(flutterEngine.dartExecutor.binaryMessenger) }
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        channel?.setMethodCallHandler(null)
        channel = null
        adbKey?.unregister()
        adbKey = null
        atvIdentity?.unregister()
        atvIdentity = null
        adverts?.unregister()
        adverts = null
        volumeKeys = false
        heldKeys.clear()
        super.cleanUpFlutterEngine(flutterEngine)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val code = event.keyCode
        if (code != KeyEvent.KEYCODE_VOLUME_UP && code != KeyEvent.KEYCODE_VOLUME_DOWN) {
            return super.dispatchKeyEvent(event)
        }
        val target = channel
        when (event.action) {
            KeyEvent.ACTION_DOWN -> {
                if (!volumeKeys || target == null) return super.dispatchKeyEvent(event)
                heldKeys.add(code)
                val dir = if (code == KeyEvent.KEYCODE_VOLUME_UP) "up" else "down"
                target.invokeMethod("volumeKey", mapOf("dir" to dir, "repeat" to event.repeatCount))
                return true
            }
            KeyEvent.ACTION_UP -> {
                if (heldKeys.remove(code)) return true
                return super.dispatchKeyEvent(event)
            }
            else -> return if (heldKeys.contains(code)) true else super.dispatchKeyEvent(event)
        }
    }

    private fun listen(language: String?, prompt: String?, result: MethodChannel.Result) {
        listening?.success(emptyList<String>())
        listening = null
        val ask = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
        if (!language.isNullOrEmpty()) ask.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        if (!prompt.isNullOrEmpty()) ask.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
        try {
            @Suppress("DEPRECATION") // FlutterActivity is no ComponentActivity: there is no newer way here.
            startActivityForResult(ask, LISTEN)
            listening = result
        } catch (e: ActivityNotFoundException) {
            result.error("unavailable", "This phone has nothing that listens", null)
        }
    }

    private fun pickPhoto(result: MethodChannel.Result) {
        picking?.success(null)
        picking = null
        try {
            @Suppress("DEPRECATION")
            startActivityForResult(PhotoPick.intent(), PICK)
            picking = result
        } catch (e: ActivityNotFoundException) {
            result.error("unavailable", "This phone has no picture picker", null)
        }
    }

    /** The picker's answer: the picture is read and made smaller off the main thread. */
    private fun picked(uri: Uri?) {
        val asked = picking ?: return
        picking = null
        if (uri == null) return asked.success(null)
        thread(name = "orbit-photo") {
            val picture = PhotoPick.read(applicationContext, uri)
            runOnUiThread {
                if (picture != null) asked.success(picture) else asked.error("unreadable", "That picture could not be read", null)
            }
        }
    }

    @Deprecated("The way FlutterActivity has it")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == PICK) return picked(data?.data)
        if (requestCode != LISTEN) {
            @Suppress("DEPRECATION")
            return super.onActivityResult(requestCode, resultCode, data)
        }
        listening?.success(data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) ?: emptyList<String>())
        listening = null
    }

    /** What this Android lets an app offer with a question of its own; the tile can always be added by hand. */
    private fun quickAdds(): List<String> = buildList {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) add("tile")
        // Android 7 cannot even be asked: the call is not there, and it would end the app at every start.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            AppWidgetManager.getInstance(this@MainActivity)?.isRequestPinAppWidgetSupported == true
        ) {
            add("widget")
        }
    }

    private fun addQuick(what: String?, answered: (Boolean) -> Unit) {
        when {
            what == "tile" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> {
                getSystemService(StatusBarManager::class.java).requestAddTileService(
                    ComponentName(this, RemoteTile::class.java),
                    getString(R.string.app_name),
                    Icon.createWithResource(this, R.drawable.ic_orbit),
                    mainExecutor,
                ) { code ->
                    val there = StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED
                    answered(code == there || code == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED)
                }
            }
            // The home screen asks by itself and tells nobody the answer: true means it is asking.
            what == "widget" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O -> answered(
                AppWidgetManager.getInstance(this)
                    ?.requestPinAppWidget(ComponentName(this, RemoteWidget::class.java), null, null) == true,
            )
            else -> answered(false)
        }
    }

    companion object {
        private const val CHANNEL = "dev.shiv.orbit/native"
        private const val LISTEN = 71
        private const val PICK = 72

        /** From [ShareActivity]: EXTRA_TEXT and, when the other app gave a title, EXTRA_SUBJECT. */
        const val ACTION_SHARED = "dev.shiv.orbit.SHARED"

        /** Orbit as its icon opens it: the window it has, or a new one. */
        fun openingIntent(context: Context): Intent = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)

        fun opening(context: Context): PendingIntent =
            PendingIntent.getActivity(context, 0, openingIntent(context), PendingIntent.FLAG_IMMUTABLE)
    }
}
