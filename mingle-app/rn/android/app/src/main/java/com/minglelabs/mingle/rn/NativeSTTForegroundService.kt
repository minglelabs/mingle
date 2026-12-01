package com.minglelabs.mingle.rn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import java.util.concurrent.atomic.AtomicReference

class NativeSTTForegroundService : Service() {

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    ensureNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> stopForegroundService()
      else -> startForegroundService(
        deviceAudio = intent?.getBooleanExtra(EXTRA_DEVICE_AUDIO, false) == true,
        voiceCallOnly = intent?.getBooleanExtra(EXTRA_VOICE_CALL_ONLY, false) == true,
      )
    }
    return START_NOT_STICKY
  }

  private fun startForegroundService(deviceAudio: Boolean, voiceCallOnly: Boolean = false) {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = PendingIntent.getActivity(
      this,
      0,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val notification = Notification.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(
        when {
          deviceAudio -> getString(R.string.stt_title_device_audio)
          voiceCallOnly -> getString(R.string.stt_title_voice_talk)
          else -> getString(R.string.stt_title_microphone)
        },
      )
      .setContentText(
        when {
          deviceAudio -> getString(R.string.stt_text_device_audio)
          voiceCallOnly -> getString(R.string.stt_text_voice_talk)
          else -> getString(R.string.stt_text_microphone)
        },
      )
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(contentIntent)
      .build()

    if (deviceAudio) {
      // The module may ask for the MediaProjection only once this service is
      // in the foreground with the mediaProjection type; report the outcome.
      val listener = pendingStartListener.getAndSet(null)
      try {
        try {
          // Device-audio mode records the microphone too (the user's own
          // voice), which needs the microphone type while in the background.
          startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or
              ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
          )
        } catch (micTypeError: Throwable) {
          // Without the microphone type the capture still works; only the
          // companion microphone may be silenced in the background.
          Log.w(TAG, "microphone type refused for device audio: ${micTypeError.message}")
          startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
          )
        }
        listener?.invoke(null)
      } catch (error: Throwable) {
        // startForegroundService() must still be answered with startForeground()
        // before the service stops, or the system kills the app.
        runCatching {
          startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
          )
        }
        listener?.invoke(error)
        stopForegroundService()
      }
      return
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun stopForegroundService() {
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun ensureNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }
    val manager = getSystemService(NotificationManager::class.java) ?: return
    // Created every time: the same id keeps the user's settings and only updates the name to the device language.
    val channel = NotificationChannel(
      CHANNEL_ID,
      getString(R.string.stt_channel_name),
      NotificationManager.IMPORTANCE_LOW,
    ).apply {
      description = getString(R.string.stt_channel_desc)
      setShowBadge(false)
      enableVibration(false)
      setSound(null, null)
    }
    manager.createNotificationChannel(channel)
  }

  companion object {
    private const val CHANNEL_ID = "mingle_stt_capture"
    private const val NOTIFICATION_ID = 44_001
    private const val ACTION_START = "com.minglelabs.mingle.rn.stt.START"
    private const val ACTION_STOP = "com.minglelabs.mingle.rn.stt.STOP"
    private const val EXTRA_DEVICE_AUDIO = "com.minglelabs.mingle.rn.stt.DEVICE_AUDIO"
    private const val EXTRA_VOICE_CALL_ONLY = "com.minglelabs.mingle.rn.stt.VOICE_CALL_ONLY"

    /** Who keeps the service up: speech-to-text, the voice talk call, or both. */
    const val HOLDER_STT = "stt"
    const val HOLDER_VOICE_CALL = "voice_call"
    private val holders = mutableSetOf<String>()
    private const val TAG = "NativeSTTForeground"

    // Told once, on the main thread, whether the device-audio start reached
    // the foreground (null) or why it did not.
    private val pendingStartListener = AtomicReference<((Throwable?) -> Unit)?>(null)

    /**
     * Keeps the microphone alive in the background for [holder]. The voice
     * talk call holds it too, so a call keeps sending the user's voice with
     * the app in the background even while speech-to-text is off.
     */
    fun start(
      context: Context,
      deviceAudio: Boolean = false,
      holder: String = HOLDER_STT,
      // Last, so a trailing lambda lands here.
      onDeviceAudioStarted: ((Throwable?) -> Unit)? = null,
    ) {
      val voiceCallOnly = synchronized(holders) {
        holders.add(holder)
        holders == setOf(HOLDER_VOICE_CALL)
      }
      pendingStartListener.set(if (deviceAudio) onDeviceAudioStarted else null)
      val intent = Intent(context, NativeSTTForegroundService::class.java).apply {
        action = ACTION_START
        putExtra(EXTRA_DEVICE_AUDIO, deviceAudio)
        putExtra(EXTRA_VOICE_CALL_ONLY, voiceCallOnly && !deviceAudio)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
    }

    /** [holder] is done; the service stops once nobody holds it. */
    fun stop(context: Context, holder: String = HOLDER_STT) {
      pendingStartListener.set(null)
      val remaining = synchronized(holders) {
        holders.remove(holder)
        holders.toSet()
      }
      if (remaining.isNotEmpty()) {
        // Still held (the call outlives speech-to-text, or the other way
        // round): restart as a plain microphone service with the right text.
        runCatching { start(context, holder = remaining.first()) }
        return
      }
      val intent = Intent(context, NativeSTTForegroundService::class.java).apply {
        action = ACTION_STOP
      }
      context.startService(intent)
    }
  }
}
