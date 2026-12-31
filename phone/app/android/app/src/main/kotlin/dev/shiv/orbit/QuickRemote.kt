package dev.shiv.orbit

import android.content.Context
import android.os.Handler
import android.os.Looper
import io.flutter.FlutterInjector
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.embedding.engine.dart.DartExecutor
import io.flutter.plugin.common.MethodChannel

/**
 * One press of the remote without the app on screen, for the widget (phone/SPEC.md, "The remote outside the app").
 *
 * The links to the TVs are Dart's (lib/tv), so a press starts a Flutter engine without a screen on `quickMain`
 * (lib/main.dart), which reads the chosen TV from the app's own store and sends the key over the Wi-Fi. The engine stays
 * [IDLE_MS] for the next press (turning the volume up is many), then goes. Everything here is on the main thread, as
 * Flutter asks.
 */
object QuickRemote {
    private const val CHANNEL = "dev.shiv.orbit/quick"
    private const val IDLE_MS = 30_000L

    /** A press that got no answer by then did not reach the TV. Android gives the widget's broadcast much longer. */
    private const val ANSWER_MS = 10_000L

    /** What Dart answers (lib/quick/quick_remote.dart, QuickAnswer). */
    const val DONE = "done"
    const val NO_TV = "noTv"
    const val AWAY = "away"
    const val CANNOT = "cannot"

    private val main = Handler(Looper.getMainLooper())
    private val letGo = Runnable { stop() }
    private val waiting = ArrayDeque<() -> Unit>()

    private var engine: FlutterEngine? = null
    private var channel: MethodChannel? = null
    private var adbKey: AdbKey? = null
    private var atvIdentity: AtvIdentity? = null
    private var ready = false

    /** Sends [what] ("volup", "voldown", "mute", "play_pause", "sleep"); [answered] is called once. */
    fun press(context: Context, what: String, answered: (String) -> Unit) {
        var open = true
        val once = { answer: String ->
            if (open) {
                open = false
                answered(answer)
            }
        }
        main.removeCallbacks(letGo)
        main.postDelayed(letGo, IDLE_MS)
        main.postDelayed({ once(AWAY) }, ANSWER_MS)
        val send = {
            val to = channel
            if (to == null) {
                once(AWAY)
            } else {
                to.invokeMethod(
                    "press",
                    what,
                    object : MethodChannel.Result {
                        override fun success(result: Any?) = once(result as? String ?: AWAY)

                        override fun error(code: String, message: String?, details: Any?) = once(AWAY)

                        override fun notImplemented() = once(AWAY)
                    },
                )
            }
        }
        if (engine == null) start(context.applicationContext)
        if (ready) send() else waiting.add(send)
    }

    private fun start(app: Context) {
        val loader = FlutterInjector.instance().flutterLoader()
        loader.startInitialization(app)
        loader.ensureInitializationComplete(app, null)
        val made = FlutterEngine(app)
        val messenger = made.dartExecutor.binaryMessenger
        channel = MethodChannel(messenger, CHANNEL).also {
            it.setMethodCallHandler { call, result ->
                if (call.method == "ready") {
                    ready = true
                    while (waiting.isNotEmpty()) waiting.removeFirst()()
                }
                result.success(null)
            }
        }
        // The keys a Fire TV and a Google TV know this phone by, on the channels the app itself has them on.
        adbKey = AdbKey(app).also { it.register(messenger) }
        atvIdentity = AtvIdentity(app).also { it.register(messenger) }
        engine = made
        made.dartExecutor.executeDartEntrypoint(DartExecutor.DartEntrypoint(loader.findAppBundlePath(), "quickMain"))
    }

    /** Lets the engine go: nobody pressed for a while, or another TV was chosen (the next press reads it afresh). */
    fun stop() {
        main.removeCallbacks(letGo)
        ready = false
        waiting.clear()
        channel?.setMethodCallHandler(null)
        channel = null
        adbKey?.unregister()
        adbKey = null
        atvIdentity?.unregister()
        atvIdentity = null
        engine?.destroy()
        engine = null
    }
}
