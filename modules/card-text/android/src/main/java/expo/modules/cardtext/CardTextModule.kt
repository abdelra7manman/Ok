package expo.modules.cardtext

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CardTextModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  // Loaded on the first scan, because the models take a moment to open.
  private var reader: ArabicReader? = null

  override fun definition() = ModuleDefinition {
    Name("CardText")

    AsyncFunction("readWords") { uri: String ->
      val bitmap = context.contentResolver.openInputStream(Uri.parse(uri))?.use(BitmapFactory::decodeStream)
        ?: throw CodedException("ERR_CARD_TEXT_IMAGE", "Could not open the picture", null)
      val pixels = IntArray(bitmap.width * bitmap.height)
      bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
      val image = PixelImage(pixels, bitmap.width, bitmap.height)
      bitmap.recycle()

      synchronized(this@CardTextModule) {
        val active = reader ?: ArabicReader(
          asset("det.onnx"),
          asset("rec.onnx"),
          asset("characters.txt").decodeToString(),
        ).also { reader = it }
        active.read(image).map {
          mapOf(
            "text" to it.text,
            "confidence" to it.confidence,
            "x" to it.box.centerX,
            "y" to it.box.centerY,
            "width" to it.box.width,
            "height" to it.box.height,
          )
        }
      }
    }

    OnDestroy {
      synchronized(this@CardTextModule) {
        reader?.close()
        reader = null
      }
    }
  }

  private fun asset(name: String) = context.assets.open("cardtext/$name").use { it.readBytes() }
}
