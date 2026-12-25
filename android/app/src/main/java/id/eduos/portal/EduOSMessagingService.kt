package id.eduos.portal

import android.content.Intent
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class EduOSMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        if (token.isBlank()) return
        val storage = SchoolStorage(applicationContext)
        storage.saveFcmToken(token)

        val broadcast = Intent(ACTION_FCM_TOKEN_REFRESHED).apply {
            setPackage(packageName)
            putExtra(EXTRA_FCM_TOKEN, token)
        }
        sendBroadcast(broadcast)
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val data = remoteMessage.data
        val title = data["title"]?.takeIf { it.isNotBlank() }
            ?: remoteMessage.notification?.title
            ?: "Notifikasi Portal Sekolah"
        val body = data["body"]?.takeIf { it.isNotBlank() }
            ?: remoteMessage.notification?.body
            ?: return

        val silent = data["silent"] == "1"
        val channelId = when {
            silent -> NotificationHelper.CHANNEL_SILENT
            data["channelId"] == NotificationHelper.CHANNEL_URGENT -> NotificationHelper.CHANNEL_URGENT
            data["tier"] == "urgent" -> NotificationHelper.CHANNEL_URGENT
            else -> NotificationHelper.CHANNEL_GENERAL
        }

        val notifId = data["id"]?.takeIf { it.isNotBlank() }
            ?: "fcm_${System.currentTimeMillis()}"
        val unreadCount = data["unreadCount"]?.toIntOrNull()?.coerceAtLeast(1) ?: 1
        val deepLink = data["deepLink"]?.takeIf { it.isNotBlank() } ?: "/app"

        NotificationHelper.showNotification(
            context = applicationContext,
            notifIdKey = notifId,
            title = title,
            body = body,
            channelId = channelId,
            unreadCount = unreadCount,
            deepLink = deepLink
        )
    }

    companion object {
        const val ACTION_FCM_TOKEN_REFRESHED = "id.eduos.portal.ACTION_FCM_TOKEN_REFRESHED"
        const val EXTRA_FCM_TOKEN = "fcm_token"
    }
}
