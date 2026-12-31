package dev.shiv.orbit

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import java.io.ByteArrayOutputStream

/**
 * One picture of the person's choosing, for the TV's Home (phone/SPEC.md, "Home's look"). Android's own picker shows the
 * pictures and hands Orbit the chosen one alone, so there is no permission to ask for. It is made small enough for a TV
 * and saved anew, which also leaves out what a photo says about itself (where it was taken, with what).
 */
internal object PhotoPick {
    /** The longer side: enough to choose a part of the picture and still fill a full HD screen. */
    private const val LONGEST = 2560

    fun intent(): Intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
    } else {
        Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
    }

    /** The picture as a JPEG, the right way up; null when it cannot be read. Not on the main thread. */
    fun read(context: Context, uri: Uri): ByteArray? = try {
        val picture = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) decoded(context, uri) else decodedBefore9(context, uri)
        picture?.let {
            val out = ByteArrayOutputStream()
            it.compress(Bitmap.CompressFormat.JPEG, 90, out)
            it.recycle()
            out.toByteArray()
        }
    } catch (e: Exception) {
        null
    } catch (e: OutOfMemoryError) {
        null
    }

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.P)
    private fun decoded(context: Context, uri: Uri): Bitmap =
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
            val longest = maxOf(info.size.width, info.size.height)
            if (longest > LONGEST) {
                val k = LONGEST.toFloat() / longest
                decoder.setTargetSize(maxOf(1, Math.round(info.size.width * k)), maxOf(1, Math.round(info.size.height * k)))
            }
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }

    private fun decodedBefore9(context: Context, uri: Uri): Bitmap? {
        val resolver = context.contentResolver
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
        val longest = maxOf(options.outWidth, options.outHeight)
        if (longest <= 0) return null
        options.inJustDecodeBounds = false
        options.inSampleSize = 1
        while (longest / (options.inSampleSize * 2) >= LONGEST) options.inSampleSize *= 2
        val picture = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } ?: return null
        val turned = resolver.openInputStream(uri)?.use {
            when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                else -> 0f
            }
        } ?: 0f
        if (turned == 0f) return picture
        return Bitmap.createBitmap(picture, 0, 0, picture.width, picture.height, Matrix().apply { postRotate(turned) }, true)
    }
}
