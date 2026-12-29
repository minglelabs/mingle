package com.minglelabs.mingle.rn

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PhotoPickerIntentsTest {
  @Test
  fun onlyARequestForPhotosOpensTheGallery() {
    assertTrue(PhotoPickerIntents.isPhotosOnly(arrayOf("image/jpeg", "image/png", "image/*")))
    assertFalse(PhotoPickerIntents.isPhotosOnly(arrayOf("image/*", "video/*")))
    assertFalse(PhotoPickerIntents.isPhotosOnly(arrayOf("application/pdf")))
    assertFalse(PhotoPickerIntents.isPhotosOnly(arrayOf("*/*")))
    assertFalse(PhotoPickerIntents.isPhotosOnly(emptyArray()))
    assertFalse(PhotoPickerIntents.isPhotosOnly(null))
  }
}
