package dev.shiv.orbit

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Share › Orbit, in any app: hands the shared text to Orbit's one window ([MainActivity]) and goes, showing nothing of its
 * own. Shared straight to MainActivity, Android would open a second Orbit inside the other app's own task.
 */
class ShareActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val text = intent?.takeIf { it.action == Intent.ACTION_SEND }?.getCharSequenceExtra(Intent.EXTRA_TEXT)
        if (!text.isNullOrBlank()) {
            startActivity(
                Intent(this, MainActivity::class.java)
                    .setAction(MainActivity.ACTION_SHARED)
                    .putExtra(Intent.EXTRA_TEXT, text.toString().take(MAX_TEXT))
                    .putExtra(Intent.EXTRA_SUBJECT, intent.getStringExtra(Intent.EXTRA_SUBJECT)?.take(MAX_TITLE))
                    .addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP,
                    ),
            )
        }
        // Theme.NoDisplay: gone before anything is drawn.
        finish()
    }

    private companion object {
        const val MAX_TEXT = 8000
        const val MAX_TITLE = 300
    }
}
