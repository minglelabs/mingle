package com.minglelabs.mingle.rn

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import java.net.HttpURLConnection
import java.net.URL

/** The round profile photo on a push. Null on any failure: the push then shows without one. */
object PushPhoto {
  private const val SIZE_PX = 192
  private const val MAX_BYTES = 8 * 1024 * 1024
  private const val TIMEOUT_MS = 5_000

  // Runs on the messaging service's own background thread, which has about 20
  // seconds per push.
  fun load(address: String?): Bitmap? {
    if (address.isNullOrBlank() || !address.startsWith("https://")) return null
    return try {
      val bytes = download(address) ?: return null
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
      val options = BitmapFactory.Options().apply { inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight) }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.let(::round)
    } catch (_: Exception) {
      null
    } catch (_: OutOfMemoryError) {
      null
    }
  }

  private fun download(address: String): ByteArray? {
    val connection = URL(address).openConnection() as HttpURLConnection
    connection.connectTimeout = TIMEOUT_MS
    connection.readTimeout = TIMEOUT_MS
    try {
      if (connection.responseCode != HttpURLConnection.HTTP_OK || connection.contentLength > MAX_BYTES) return null
      return connection.inputStream.use { input ->
        val output = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (true) {
          val read = input.read(buffer)
          if (read < 0) break
          output.write(buffer, 0, read)
          if (output.size() > MAX_BYTES) return null
        }
        output.toByteArray()
      }
    } finally {
      connection.disconnect()
    }
  }

  /** The largest power of two that keeps the short side at [SIZE_PX] or more. */
  fun sampleSize(width: Int, height: Int): Int {
    var sample = 1
    while (minOf(width, height) / (sample * 2) >= SIZE_PX) sample *= 2
    return sample
  }

  private fun round(source: Bitmap): Bitmap {
    val scale = SIZE_PX.toFloat() / minOf(source.width, source.height)
    val shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
    shader.setLocalMatrix(
      Matrix().apply {
        setScale(scale, scale)
        postTranslate((SIZE_PX - source.width * scale) / 2f, (SIZE_PX - source.height * scale) / 2f)
      },
    )
    val result = Bitmap.createBitmap(SIZE_PX, SIZE_PX, Bitmap.Config.ARGB_8888)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { this.shader = shader }
    Canvas(result).drawCircle(SIZE_PX / 2f, SIZE_PX / 2f, SIZE_PX / 2f, paint)
    return result
  }
}
