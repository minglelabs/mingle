package com.minglelabs.mingle.rn

import android.content.Intent
import android.os.Build
import android.os.ext.SdkExtensions
import android.provider.MediaStore

/**
 * A page asking for a photo (<input type="file" accept="image/…">) opens the
 * phone's gallery instead of the file browser (owner, 2026-12-29: "갤러리
 * 즐겨찾기는 기본적으로 있어야 프사 고를 수 있어"). The WebView library asks
 * for "a file", which opens a browser of recent files: no albums, no
 * favorites, and "No items" on a phone without new photos. Neither gallery
 * needs the photo permission, which Google Play bars for an app like this one.
 */
object PhotoPickerIntents {
  /** Phones older than the system's photo picker: the maker's own gallery, then Google Photos, then whatever there is. */
  private val GALLERY_PACKAGES = listOf("com.sec.android.gallery3d", "com.google.android.apps.photos", null)

  /** What to open instead of [request], best first; empty when it is not a request for photos only. */
  fun replacementsFor(request: Intent?): List<Intent> {
    if (request?.action != Intent.ACTION_CHOOSER) return emptyList()
    @Suppress("DEPRECATION")
    val files = request.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return emptyList()
    if (files.action != Intent.ACTION_GET_CONTENT || !isPhotosOnly(files.getStringArrayExtra(Intent.EXTRA_MIME_TYPES))) {
      return emptyList()
    }
    val multiple = files.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false)
    @Suppress("DEPRECATION")
    val alsoOffered = request.getParcelableArrayExtra(Intent.EXTRA_INITIAL_INTENTS)
    return galleries(multiple).map { gallery ->
      // With the camera on offer beside it (camera access given), the choice between the two stays.
      if (alsoOffered.isNullOrEmpty()) gallery else Intent(request).putExtra(Intent.EXTRA_INTENT, gallery)
    }
  }

  fun isPhotosOnly(mimeTypes: Array<String>?): Boolean =
    !mimeTypes.isNullOrEmpty() && mimeTypes.all { it.startsWith("image/", ignoreCase = true) }

  private fun galleries(multiple: Boolean): List<Intent> {
    if (hasSystemPhotoPicker()) {
      val picker = Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
      if (multiple) picker.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit())
      return listOf(picker)
    }
    return GALLERY_PACKAGES.map { packageName ->
      Intent(Intent.ACTION_PICK)
        .setDataAndType(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "image/*")
        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        .setPackage(packageName)
    }
  }

  private fun hasSystemPhotoPicker(): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ||
      (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && SdkExtensions.getExtensionVersion(Build.VERSION_CODES.R) >= 2)
}
