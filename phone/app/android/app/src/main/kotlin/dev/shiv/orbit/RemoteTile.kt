package dev.shiv.orbit

import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/** Orbit in the notification panel's quick settings: one tap opens the remote, from any app. It names the TV it opens. */
class RemoteTile : TileService() {
    override fun onStartListening() {
        val tile = qsTile ?: return
        tile.state = Tile.STATE_INACTIVE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) tile.subtitle = RemoteWidget.tv(this)
        tile.updateTile()
    }

    override fun onClick() {
        if (isLocked) unlockAndRun(::open) else open()
    }

    private fun open() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(MainActivity.opening(this))
        } else {
            @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated")
            startActivityAndCollapse(MainActivity.openingIntent(this))
        }
    }
}
