package expo.modules.cardtext

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.FloatBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

/** ARGB pixels, row by row. */
class PixelImage(val pixels: IntArray, val width: Int, val height: Int)

/** A tilted rectangle around one word, in image pixels. `angle` is in radians. */
class WordBox(val centerX: Double, val centerY: Double, val width: Double, val height: Double, val angle: Double)

/** `text` is in left-to-right visual order, so Arabic letters come out reversed. */
class Word(val text: String, val confidence: Double, val box: WordBox)

/**
 * Finds and reads Arabic words with two PaddleOCR models: one marks where text is, the other reads
 * one word at a time. It uses no Android classes, so it can be tested on a desktop JVM.
 */
class ArabicReader(detector: ByteArray, recognizer: ByteArray) : AutoCloseable {
  private val environment = OrtEnvironment.getEnvironment()
  private val detection: OrtSession = environment.createSession(detector)
  private val recognition: OrtSession = environment.createSession(recognizer)

  /** Class 0 means "no letter"; the class after the last listed character is a space. */
  private val characters: List<String> =
    listOf("") + recognition.metadata.customMetadata.getValue("character").split("\n")

  fun read(image: PixelImage): List<Word> =
    findWords(image).mapNotNull { box ->
      val (text, confidence) = readWord(image, box)
      if (text.isBlank()) null else Word(text, confidence, box)
    }

  override fun close() {
    detection.close()
    recognition.close()
  }

  private fun run(session: OrtSession, data: FloatArray, height: Int, width: Int): FloatArrayResult {
    val shape = longArrayOf(1, 3, height.toLong(), width.toLong())
    OnnxTensor.createTensor(environment, FloatBuffer.wrap(data), shape).use { input ->
      session.run(mapOf(session.inputNames.first() to input)).use { output ->
        val tensor = output[0] as OnnxTensor
        val buffer = tensor.floatBuffer
        return FloatArrayResult(FloatArray(buffer.remaining()).also(buffer::get), tensor.info.shape)
      }
    }
  }

  private class FloatArrayResult(val values: FloatArray, val shape: LongArray)

  // Detection

  private fun findWords(image: PixelImage): List<WordBox> {
    val scale = DETECT_SIDE.toDouble() / max(image.width, image.height)
    val width = (image.width * scale).roundToInt().coerceIn(1, DETECT_SIDE)
    val height = (image.height * scale).roundToInt().coerceIn(1, DETECT_SIDE)
    val plane = DETECT_SIDE * DETECT_SIDE

    // The model takes a fixed square, so the rest is filled with black.
    val input = FloatArray(3 * plane)
    for (channel in 0..2) input.fill((0f - MEAN[channel]) / STD[channel], channel * plane, (channel + 1) * plane)
    val whole = WordBox(image.width / 2.0, image.height / 2.0, image.width.toDouble(), image.height.toDouble(), 0.0)
    sample(image, whole, width, height) { x, y, blue, green, red ->
      val at = y * DETECT_SIDE + x
      input[at] = (blue / 255f - MEAN[0]) / STD[0]
      input[plane + at] = (green / 255f - MEAN[1]) / STD[1]
      input[2 * plane + at] = (red / 255f - MEAN[2]) / STD[2]
    }

    val heat = run(detection, input, DETECT_SIDE, DETECT_SIDE).values
    val seen = BooleanArray(plane)
    val queue = IntArray(width * height)
    val boxes = mutableListOf<WordBox>()
    for (y in 0 until height) for (x in 0 until width) {
      val start = y * DETECT_SIDE + x
      if (seen[start] || heat[start] <= PIXEL_THRESHOLD) continue
      seen[start] = true
      queue[0] = start
      var size = 1
      var next = 0
      var total = 0.0
      while (next < size) {
        val at = queue[next++]
        total += heat[at]
        val atX = at % DETECT_SIDE
        val atY = at / DETECT_SIDE
        for (ny in max(0, atY - 1)..minOf(height - 1, atY + 1)) {
          for (nx in max(0, atX - 1)..minOf(width - 1, atX + 1)) {
            val neighbour = ny * DETECT_SIDE + nx
            if (seen[neighbour] || heat[neighbour] <= PIXEL_THRESHOLD) continue
            seen[neighbour] = true
            queue[size++] = neighbour
          }
        }
      }
      if (size >= MIN_PIXELS && total / size >= BOX_THRESHOLD) boxes += boxAround(queue, size, 1 / scale)
    }
    return boxes
  }

  /** Fit a tilted box to a blob of pixels, then grow it: the model marks only the core of a word. */
  private fun boxAround(points: IntArray, size: Int, scale: Double): WordBox {
    var meanX = 0.0
    var meanY = 0.0
    for (i in 0 until size) {
      meanX += points[i] % DETECT_SIDE
      meanY += points[i] / DETECT_SIDE
    }
    meanX /= size
    meanY /= size
    var xx = 0.0
    var yy = 0.0
    var xy = 0.0
    for (i in 0 until size) {
      val dx = points[i] % DETECT_SIDE - meanX
      val dy = points[i] / DETECT_SIDE - meanY
      xx += dx * dx
      yy += dy * dy
      xy += dx * dy
    }
    var angle = 0.5 * atan2(2 * xy, xx - yy)
    if (abs(angle) > PI / 6) angle = 0.0 // a short word has no reliable direction
    val c = cos(angle)
    val s = sin(angle)
    var minU = Double.MAX_VALUE
    var maxU = -Double.MAX_VALUE
    var minV = Double.MAX_VALUE
    var maxV = -Double.MAX_VALUE
    for (i in 0 until size) {
      val dx = points[i] % DETECT_SIDE - meanX
      val dy = points[i] / DETECT_SIDE - meanY
      val u = dx * c + dy * s
      val v = dy * c - dx * s
      if (u < minU) minU = u
      if (u > maxU) maxU = u
      if (v < minV) minV = v
      if (v > maxV) maxV = v
    }
    val width = maxU - minU + 1
    val height = maxV - minV + 1
    val margin = width * height * GROW / (2 * (width + height))
    val midU = (minU + maxU) / 2
    val midV = (minV + maxV) / 2
    return WordBox(
      (meanX + midU * c - midV * s) * scale,
      (meanY + midU * s + midV * c) * scale,
      (width + 2 * margin) * scale,
      (height + 2 * margin) * scale,
      angle,
    )
  }

  // Recognition

  private fun readWord(image: PixelImage, box: WordBox): Pair<String, Double> {
    val width = (READ_HEIGHT * box.width / box.height).roundToInt().coerceIn(READ_HEIGHT, MAX_READ_WIDTH)
    val padded = max(width, MIN_READ_WIDTH) // zeros are mid-grey, which is what the model expects as padding
    val plane = READ_HEIGHT * padded
    val input = FloatArray(3 * plane)
    sample(image, box, width, READ_HEIGHT) { x, y, blue, green, red ->
      val at = y * padded + x
      input[at] = blue / 127.5f - 1
      input[plane + at] = green / 127.5f - 1
      input[2 * plane + at] = red / 127.5f - 1
    }

    val result = run(recognition, input, READ_HEIGHT, padded)
    val steps = result.shape[1].toInt()
    val classes = result.shape[2].toInt()
    val text = StringBuilder()
    var confidence = 0.0
    var letters = 0
    var previous = 0
    for (step in 0 until steps) {
      var best = 0
      for (k in 1 until classes) {
        if (result.values[step * classes + k] > result.values[step * classes + best]) best = k
      }
      if (best != 0 && best != previous) {
        text.append(characters.getOrElse(best) { " " })
        confidence += result.values[step * classes + best]
        letters++
      }
      previous = best
    }
    return text.toString() to if (letters == 0) 0.0 else confidence / letters
  }

  /** Copy a tilted box out of the picture at a new size, averaging pixels when it shrinks. */
  private inline fun sample(
    image: PixelImage,
    box: WordBox,
    width: Int,
    height: Int,
    put: (x: Int, y: Int, blue: Float, green: Float, red: Float) -> Unit,
  ) {
    val c = cos(box.angle)
    val s = sin(box.angle)
    val stepX = box.width / width
    val stepY = box.height / height
    val grid = ceil(max(stepX, stepY)).toInt().coerceIn(1, 4)
    val count = (grid * grid).toFloat()
    for (y in 0 until height) for (x in 0 until width) {
      var blue = 0f
      var green = 0f
      var red = 0f
      for (gy in 0 until grid) for (gx in 0 until grid) {
        val u = (x + (gx + 0.5) / grid) * stepX - box.width / 2
        val v = (y + (gy + 0.5) / grid) * stepY - box.height / 2
        val px = (box.centerX + u * c - v * s - 0.5).coerceIn(0.0, image.width - 1.0)
        val py = (box.centerY + u * s + v * c - 0.5).coerceIn(0.0, image.height - 1.0)
        val x0 = px.toInt()
        val y0 = py.toInt()
        val x1 = minOf(x0 + 1, image.width - 1)
        val y1 = minOf(y0 + 1, image.height - 1)
        val fx = (px - x0).toFloat()
        val fy = (py - y0).toFloat()
        val a = image.pixels[y0 * image.width + x0]
        val b = image.pixels[y0 * image.width + x1]
        val d = image.pixels[y1 * image.width + x0]
        val e = image.pixels[y1 * image.width + x1]
        blue += blend(a, b, d, e, 0, fx, fy)
        green += blend(a, b, d, e, 8, fx, fy)
        red += blend(a, b, d, e, 16, fx, fy)
      }
      put(x, y, blue / count, green / count, red / count)
    }
  }

  private fun blend(a: Int, b: Int, d: Int, e: Int, shift: Int, fx: Float, fy: Float): Float {
    val top = (a shr shift and 255) * (1 - fx) + (b shr shift and 255) * fx
    val bottom = (d shr shift and 255) * (1 - fx) + (e shr shift and 255) * fx
    return top * (1 - fy) + bottom * fy
  }

  private companion object {
    const val DETECT_SIDE = 960
    const val PIXEL_THRESHOLD = 0.3f
    const val BOX_THRESHOLD = 0.5
    const val MIN_PIXELS = 20
    const val GROW = 1.6
    const val READ_HEIGHT = 48
    const val MIN_READ_WIDTH = 320
    const val MAX_READ_WIDTH = 3200
    val MEAN = floatArrayOf(0.485f, 0.456f, 0.406f)
    val STD = floatArrayOf(0.229f, 0.224f, 0.225f)
  }
}
