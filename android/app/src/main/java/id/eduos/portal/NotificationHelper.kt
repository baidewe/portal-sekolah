package id.eduos.portal

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

object NotificationHelper {
    const val CHANNEL_GENERAL = "eduos_general_v1"
    const val CHANNEL_URGENT = "eduos_urgent_v1"
    const val CHANNEL_SILENT = "eduos_silent_v1"

    const val EXTRA_DEEP_LINK = "eduos_notif_deep_link"

    private fun soundUri(context: Context, resId: Int): Uri {
        return Uri.parse("android.resource://${context.packageName}/$resId")
    }

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val audioAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        // 1. General elegant chime (Prota/Promes, Supervisi, Feedback Siswa, Pengumuman KS, Jadwal)
        val generalChannel = NotificationChannel(
            CHANNEL_GENERAL,
            "Notifikasi Portal Sekolah",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Notifikasi Prota/Promes, Supervisi, Feedback Siswa, Pengumuman KS, dan Jadwal"
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 110, 70, 110)
            setShowBadge(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setSound(soundUri(context, R.raw.eduos_chime_soft), audioAttrs)
        }

        // 2. Urgent polite attentive chime (Izin/Titip Tugas ke Guru Piket, SOP Absensi KS, Revisi)
        val urgentChannel = NotificationChannel(
            CHANNEL_URGENT,
            "Peringatan Penting & Guru Piket",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Pengajuan izin/titip tugas ke Guru Piket, pengingat SOP Absensi KS, dan revisi mendesak"
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 180, 90, 180, 90, 220)
            setShowBadge(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setSound(soundUri(context, R.raw.eduos_chime_urgent), audioAttrs)
        }

        // 3. Silent channel for Quiet Hours (still delivers notification & updates app icon badge without sound)
        val silentChannel = NotificationChannel(
            CHANNEL_SILENT,
            "Notifikasi Jam Tenang (Senyap)",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Notifikasi yang masuk saat Jam Tenang (tanpa suara, tetap menambah badge)"
            enableVibration(false)
            setShowBadge(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setSound(null, null)
        }

        nm.createNotificationChannel(generalChannel)
        nm.createNotificationChannel(urgentChannel)
        nm.createNotificationChannel(silentChannel)
    }

    fun showNotification(
        context: Context,
        notifIdKey: String,
        title: String,
        body: String,
        channelId: String,
        unreadCount: Int,
        deepLink: String
    ) {
        ensureChannels(context)

        val resolvedChannel = when (channelId) {
            CHANNEL_URGENT -> CHANNEL_URGENT
            CHANNEL_SILENT -> CHANNEL_SILENT
            else -> CHANNEL_GENERAL
        }

        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_DEEP_LINK, deepLink.ifBlank { "/app" })
        }

        val requestCode = notifIdKey.hashCode()
        val pendingIntent = PendingIntent.getActivity(
            context,
            requestCode,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val isSilent = resolvedChannel == CHANNEL_SILENT
        val builder = NotificationCompat.Builder(context, resolvedChannel)
            .setSmallIcon(R.drawable.ic_stat_eduos_notif)
            .setContentTitle(title.ifBlank { "Notifikasi Sekolah" })
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(
                if (resolvedChannel == CHANNEL_URGENT) NotificationCompat.CATEGORY_ALARM
                else NotificationCompat.CATEGORY_MESSAGE
            )
            .setPriority(
                if (isSilent) NotificationCompat.PRIORITY_LOW else NotificationCompat.PRIORITY_HIGH
            )
            .setNumber(unreadCount.coerceAtLeast(1))
            .setBadgeIconType(NotificationCompat.BADGE_ICON_SMALL)

        // Pre-Oreo sound & vibration fallback
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            if (isSilent) {
                builder.setSilent(true)
            } else {
                val resId = if (resolvedChannel == CHANNEL_URGENT) {
                    R.raw.eduos_chime_urgent
                } else {
                    R.raw.eduos_chime_soft
                }
                builder.setSound(soundUri(context, resId))
                builder.setVibrate(
                    if (resolvedChannel == CHANNEL_URGENT) longArrayOf(0, 180, 90, 180, 90, 220)
                    else longArrayOf(0, 110, 70, 110)
                )
            }
        }

        try {
            NotificationManagerCompat.from(context).notify(requestCode, builder.build())
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not yet granted on Android 13+
        }
    }

    fun syncUnreadBadge(context: Context, unreadCount: Int) {
        if (unreadCount <= 0) {
            try {
                NotificationManagerCompat.from(context).cancelAll()
            } catch (_: Exception) {
                // ignore
            }
        }
    }

    fun playLocalChime(context: Context, urgent: Boolean) {
        try {
            val uri = soundUri(
                context,
                if (urgent) R.raw.eduos_chime_urgent else R.raw.eduos_chime_soft
            )
            val ringtone = RingtoneManager.getRingtone(context, uri)
            ringtone?.play()
        } catch (_: Exception) {
            // ignore
        }
    }
}
