package dev.shiv.orbit

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.widget.RemoteViews

/**
 * The remote on the phone's home screen: volume, mute, play and sleep, without opening Orbit; its name opens the app.
 * A press comes back here as a broadcast and goes to the TV through [QuickRemote]. Beside the mark is the TV's name, or
 * for a few seconds why a press did not reach it.
 */
class RemoteWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = draw(context)

    override fun onReceive(context: Context, intent: Intent) {
        val what = intent.getStringExtra(EXTRA_PRESS)
        if (intent.action != ACTION_PRESS || what == null) return super.onReceive(context, intent)
        // Android delivers the next press only once this one is finished, and calls Orbit stuck after ten seconds: a press
        // that is still waiting for its TV lets go long before that, and its answer comes all the same.
        val pending = goAsync()
        val main = Handler(Looper.getMainLooper())
        var held = true
        val letGo = Runnable {
            if (held) {
                held = false
                pending.finish()
            }
        }
        main.postDelayed(letGo, HOLD_MS)
        QuickRemote.press(context, what) { answer ->
            val note = when (answer) {
                QuickRemote.NO_TV -> R.string.quick_no_tv
                QuickRemote.AWAY -> R.string.quick_away
                QuickRemote.CANNOT -> R.string.quick_cannot
                else -> null
            }
            // Drawn only when its words change: a widget drawn anew under the finger loses the next tap.
            if (note != null) {
                draw(context, context.getString(note))
                main.postDelayed({ clearNote(context.applicationContext) }, NOTE_MS)
            } else {
                clearNote(context)
            }
            main.removeCallbacks(letGo)
            letGo.run()
        }
    }

    companion object {
        private const val ACTION_PRESS = "dev.shiv.orbit.PRESS"
        private const val EXTRA_PRESS = "press"
        private const val HOLD_MS = 4_000L
        private const val NOTE_MS = 5_000L
        private const val PREFS = "orbit.quick"
        private const val TV = "tv"

        /** Kept, not only remembered: Android may stop Orbit while the note shows. */
        private const val NOTED = "noted"

        private val BUTTONS = mapOf(
            R.id.quick_volume_down to "voldown",
            R.id.quick_mute to "mute",
            R.id.quick_volume_up to "volup",
            R.id.quick_play to "play_pause",
            R.id.quick_sleep to "sleep",
        )

        private fun kept(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        /** The TV's name back in its place, when the widget still says why an earlier press did not reach the TV. */
        private fun clearNote(context: Context) {
            if (kept(context).getBoolean(NOTED, false)) draw(context)
        }

        /** The TV the widget and the tile work, by the name the app shows; null when none is chosen. */
        fun tv(context: Context): String? = kept(context).getString(TV, null)

        fun setTv(context: Context, name: String?) {
            if (name == tv(context)) return
            kept(context).edit().putString(TV, name).apply()
            QuickRemote.stop()
            draw(context)
        }

        /** Every widget on the home screen, again; [note] stands in for the TV's name when a press did not reach it. */
        fun draw(context: Context, note: String? = null) {
            kept(context).edit().putBoolean(NOTED, note != null).apply()
            val manager = AppWidgetManager.getInstance(context) ?: return
            val widget = ComponentName(context, RemoteWidget::class.java)
            if (manager.getAppWidgetIds(widget).isEmpty()) return
            val views = RemoteViews(context.packageName, R.layout.remote_widget)
            views.setTextViewText(R.id.quick_tv, note ?: tv(context) ?: context.getString(R.string.quick_choose))
            for ((button, what) in BUTTONS) {
                val press = Intent(context, RemoteWidget::class.java).setAction(ACTION_PRESS).putExtra(EXTRA_PRESS, what)
                val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                views.setOnClickPendingIntent(button, PendingIntent.getBroadcast(context, button, press, flags))
            }
            views.setOnClickPendingIntent(R.id.quick_open, MainActivity.opening(context))
            manager.updateAppWidget(widget, views)
        }
    }
}
