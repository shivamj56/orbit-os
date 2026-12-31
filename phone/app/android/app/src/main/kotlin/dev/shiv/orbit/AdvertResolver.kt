package dev.shiv.orbit

import android.content.Context
import android.content.res.Configuration
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel
import java.net.Inet4Address

/**
 * The address behind an mDNS advert, behind the channel `dev.shiv.orbit/adverts` (lib/tv/bonjour.dart, `AdvertAddresses`):
 * for when package:nsd waits for an answer that does not come, and asks for no other meanwhile.
 *
 * Android takes one question at a time from each NsdManager, and may never answer one about a device that is gone. So every
 * question here has an NsdManager of its own, and one without an answer holds up nobody. `resolve({"name","type"})` answers
 * `{"host","port","txt"}`, or null after [WAIT_MS]. The question is taken back then where Android can do that (14 and newer);
 * before, it stays open, and asking the same again waits for its answer instead of opening another one.
 */
class AdvertResolver(private val context: Context) {
    private var channel: MethodChannel? = null
    private val main = Handler(Looper.getMainLooper())

    /** The questions Android has not answered yet, by the advert's type and name. */
    private val open = HashMap<String, Question>()

    /** The NsdManagers with no question open. Each keeps a thread for as long as the app runs, so they are used again. */
    private val idle = ArrayDeque<NsdManager>()
    private var made = 0

    private class Question(val manager: NsdManager) {
        val waiting = ArrayList<MethodChannel.Result>()
        lateinit var listener: NsdManager.ResolveListener
    }

    fun register(messenger: BinaryMessenger) {
        val channel = MethodChannel(messenger, CHANNEL)
        channel.setMethodCallHandler { call, result ->
            val name = call.argument<String>("name")
            val type = call.argument<String>("type")
            when {
                call.method != "resolve" -> result.notImplemented()
                name.isNullOrEmpty() || type.isNullOrEmpty() -> result.success(null)
                else -> resolve(name, type, result)
            }
        }
        this.channel = channel
    }

    fun unregister() {
        channel?.setMethodCallHandler(null)
        channel = null
    }

    private fun resolve(name: String, type: String, result: MethodChannel.Result) {
        val key = "$type $name"
        val question = open[key] ?: ask(key, name, type) ?: return result.success(null)
        question.waiting.add(result)
        main.postDelayed({
            if (question.waiting.remove(result)) {
                result.success(null)
                if (question.waiting.isEmpty()) takeBack(question)
            }
        }, WAIT_MS)
    }

    private fun takeBack(question: Question) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return
        try {
            question.manager.stopServiceResolution(question.listener)
        } catch (e: IllegalArgumentException) {
            // Answered this very moment: that ends it as well.
        }
    }

    /** Null when as many questions as there may be are open. */
    private fun ask(key: String, name: String, type: String): Question? {
        val manager = idle.removeFirstOrNull() ?: another() ?: return null
        val question = Question(manager)
        question.listener = object : NsdManager.ResolveListener {
            override fun onServiceResolved(info: NsdServiceInfo) = end(answer(info))

            override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) = end(null)

            override fun onResolutionStopped(info: NsdServiceInfo) = end(null)

            override fun onStopResolutionFailed(info: NsdServiceInfo, errorCode: Int) = end(null)

            /** Android calls on a thread of the NsdManager's; everything here is the main thread's. */
            private fun end(answer: Map<String, Any?>?) {
                main.post {
                    if (open[key] !== question) return@post
                    open.remove(key)
                    idle.addLast(manager)
                    for (result in question.waiting) result.success(answer)
                    question.waiting.clear()
                }
            }
        }
        val advert = NsdServiceInfo().apply {
            serviceName = name
            serviceType = type
        }
        @Suppress("DEPRECATION") // What follows it is there from Android 14 only.
        manager.resolveService(advert, question.listener)
        open[key] = question
        return question
    }

    /** Android hands out one NsdManager for each context, so another one takes a context of its own. */
    private fun another(): NsdManager? {
        if (made == MOST) return null
        made++
        return context.createConfigurationContext(Configuration()).getSystemService(NsdManager::class.java)
    }

    /** With the IPv4 address when there is one: the TVs' doors answer on it. */
    private fun answer(info: NsdServiceInfo): Map<String, Any?> {
        val hosts = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            info.hostAddresses
        } else {
            @Suppress("DEPRECATION")
            listOfNotNull(info.host)
        }
        val host = hosts.firstOrNull { it is Inet4Address } ?: hosts.firstOrNull()
        return mapOf("host" to host?.hostAddress, "port" to info.port, "txt" to info.attributes)
    }

    private companion object {
        const val CHANNEL = "dev.shiv.orbit/adverts"
        const val WAIT_MS = 3000L
        const val MOST = 8
    }
}
