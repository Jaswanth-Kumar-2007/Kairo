package com.kairo.app.engine

import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Receives Firebase Cloud Messaging pushes. When the app is in the background Android shows the notification itself
 * (channel kairo_push); this service only draws it while the app is open, where FCM hands the message to the app instead.
 * New tokens are picked up the next time the app starts and registers (a dead token is removed by the server on the next send).
 */
class PushService : FirebaseMessagingService() {
    override fun onMessageReceived(m: RemoteMessage) {
        val n = m.notification ?: return
        if (!Notifier.permissionGranted(this)) return
        Notifier.ensureChannels(this)
        val b = NotificationCompat.Builder(this, Notifier.CH_PUSH)
            .setSmallIcon(applicationInfo.icon)
            .setContentTitle(n.title ?: "Kairo")
            .setContentText(n.body ?: "")
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        runCatching { NotificationManagerCompat.from(this).notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), b.build()) }
    }
}
