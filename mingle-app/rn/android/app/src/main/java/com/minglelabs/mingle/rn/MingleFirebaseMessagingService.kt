package com.minglelabs.mingle.rn

import android.Manifest
import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class MingleFirebaseMessagingService : FirebaseMessagingService() {

  override fun onNewToken(token: String) {
    NativePushNotificationModule.cacheToken(this, token)
  }

  /**
   * A push with a person's photo (server: resolvePushPhotoFields) is shown by
   * this app, not by the system tray: the Firebase SDK draws a background
   * notification itself and has no way to put a round photo on it. Without the
   * notification fields the push reaches [onMessageReceived] in the background too;
   * the words move to the data first. Every other push takes the usual way.
   */
  override fun handleIntent(intent: Intent) {
    val extras = intent.extras
    if (extras != null && !extras.getString("actorImage").isNullOrBlank() && !isAppInForeground()) {
      // Google writes these fields under either prefix.
      fun sent(name: String) = extras.getString("gcm.notification.$name") ?: extras.getString("gcm.n.$name") ?: ""
      intent.putExtra("title", extras.getString("photoTitle") ?: sent("title"))
      intent.putExtra("body", extras.getString("photoBody") ?: sent("body"))
      intent.putExtra("tag", sent("tag"))
      extras.keySet()
        .filter { it.startsWith("gcm.n.") || it.startsWith("gcm.notification.") }
        .forEach { intent.removeExtra(it) }
    }
    super.handleIntent(intent)
  }

  override fun onMessageReceived(message: RemoteMessage) {
    // The sender unsent this message. In the background the system tray
    // rewrites the delivered notification itself (same tag); in the foreground
    // nothing is shown, so the stale one is removed here. FCM posts a tagged
    // notification under id 0.
    if (message.data["recalled"] == "1") {
      if (isAppInForeground()) {
        message.notification?.tag?.let { tag ->
          getSystemService(NotificationManager::class.java).cancel(tag, 0)
        }
      }
      return
    }
    if (Build.VERSION.SDK_INT >= 33 &&
      checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      return
    }
    // Same as iOS (AppDelegate willPresent): no notification while the app is
    // on screen. In the background only a push with a person's photo comes
    // here (see handleIntent); the system tray shows every other one itself.
    if (isAppInForeground()) return

    val notification = message.notification
    val title = notification?.title?.takeIf { it.isNotBlank() }
      ?: message.data["title"]?.takeIf { it.isNotBlank() }
      ?: "HashChat"
    val body = notification?.body?.takeIf { it.isNotBlank() }
      ?: message.data["body"]?.takeIf { it.isNotBlank() }
      ?: getString(R.string.push_fallback_body)
    val notificationId = message.data["notificationId"] ?: message.messageId ?: System.currentTimeMillis().toString()

    ensureNotificationChannel(this)
    val openIntent = Intent(this, MainActivity::class.java).apply {
      action = "MINGLE_NOTIFICATION_OPEN"
      flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra("notificationId", notificationId)
      putExtra("type", message.data["type"] ?: "")
      putExtra("actorId", message.data["actorId"] ?: "")
      putExtra("url", message.data["url"] ?: "")
      putExtra("conversationId", message.data["conversationId"] ?: "")
    }
    val pendingIntent = PendingIntent.getActivity(
      this,
      notificationId.hashCode(),
      openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val builder = if (Build.VERSION.SDK_INT >= 26) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      Notification.Builder(this)
    }
      .setSmallIcon(R.drawable.mingle_notification)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setPriority(Notification.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
    PushPhoto.load(message.data["actorImage"])?.let { builder.setLargeIcon(it) }

    // The same tag and id 0 as the SDK uses, so a reminder or an unsent
    // message replaces this notification like any other.
    val manager = getSystemService(NotificationManager::class.java)
    val tag = message.data["tag"]?.takeIf { it.isNotBlank() }
    if (tag != null) manager.notify(tag, 0, builder.build()) else manager.notify(notificationId.hashCode(), builder.build())
  }

  // IMPORTANCE_FOREGROUND means a visible activity; the STT foreground service
  // alone reports IMPORTANCE_FOREGROUND_SERVICE.
  private fun isAppInForeground(): Boolean {
    val state = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(state)
    return state.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }

  companion object {
    const val CHANNEL_ID = "mingle_notifications"
    // Must match ANDROID_SILENT_CHANNEL_ID in server/push-notifications.ts.
    const val SILENT_CHANNEL_ID = "mingle_silent_updates"

    fun ensureNotificationChannel(context: Context) {
      if (Build.VERSION.SDK_INT < 26) return
      val manager = context.getSystemService(NotificationManager::class.java)
      // Created every time: the same id keeps the user's settings and only updates the name to the device language.
      run {
        manager.createNotificationChannel(
          NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.notif_channel_name),
            NotificationManager.IMPORTANCE_HIGH,
          ).apply {
            description = context.getString(R.string.notif_channel_desc)
          },
        )
      }
      // For pushes that only rewrite a notification already shown (an unsent
      // message becomes "deleted message"): no sound, no heads-up.
      run {
        manager.createNotificationChannel(
          NotificationChannel(
            SILENT_CHANNEL_ID,
            context.getString(R.string.silent_channel_name),
            NotificationManager.IMPORTANCE_LOW,
          ).apply {
            description = context.getString(R.string.silent_channel_desc)
          },
        )
      }
    }
  }
}
