package expo.modules.cardtext

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.FloatBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.tan

/** ARGB pixels, row by row. */
class PixelImage(val pixels: IntArray, val width: Int, val height: Int)

/** A tilted rectangle around a word or line, in image pixels. `angle` is in radians. */
class WordBox(val centerX: Double, val centerY: Double, val width: Double, val height: Double, val angle: Double) {
  val left get() = centerX - width / 2
  val right get() = centerX + width / 2

  /** Bigger by a share of the height on every side, plus `ends` more at the two ends. */
  fun grow(share: Double, ends: Double = 0.0) =
    WordBox(centerX, centerY, width + height * (share + ends), height * (1 + share), angle)
}

/** `text` is in left-to-right visual order, so Arabic letters come out reversed. */
class Word(val text: String, val confidence: Double, val box: WordBox) {
  val digits = text.count(Char::isDigit)
  val isNumber = digits > 0 && digits >= 0.6 * text.count { !it.isWhitespace() }
}

/**
 * Finds and reads Arabic text with two PaddleOCR models: one marks where words are, the other turns
 * a strip of picture into text. Each line is read both whole and word by word, and the reading the
 * model is surer of wins. It uses no Android classes, so it can be tested on a desktop JVM.
 */
class ArabicReader(detector: ByteArray, recognizer: ByteArray, characterList: String) : AutoCloseable {
  private val environment = OrtEnvironment.getEnvironment()
  private val detection: OrtSession = environment.createSession(detector)
  private val recognition: OrtSession = environment.createSession(recognizer)

  /**
   * Class 0 means "no letter" and the last class is a space. The list between them is also in the
   * model's metadata, but ONNX Runtime for Java cuts the end off it, so it comes from a file.
   */
  private val characters: List<String> =
    listOf("") + characterList.split("\n") + " "

  fun read(photo: PixelImage): List<Word> {
    // The first look finds the card; the second sees its words larger.
    val image = cropTo(photo, findWords(photo)) ?: return emptyList()
    return groupLines(findWords(image)).map(::mergeOverlaps).flatMap { readLine(image, it) }.filter { it.text.isNotBlank() }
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

  // Lines

  private fun cropTo(image: PixelImage, words: List<WordBox>): PixelImage? {
    if (words.isEmpty()) return null
    val margin = words.map { it.height }.sorted()[words.size / 2]
    val left = (words.minOf { it.left } - margin).toInt().coerceIn(0, image.width - 1)
    val right = (words.maxOf { it.right } + margin).toInt().coerceIn(left + 1, image.width)
    val top = (words.minOf { it.centerY - it.height / 2 } - margin).toInt().coerceIn(0, image.height - 1)
    val bottom = (words.maxOf { it.centerY + it.height / 2 } + margin).toInt().coerceIn(top + 1, image.height)
    val width = right - left
    val pixels = IntArray(width * (bottom - top))
    for (y in top until bottom) image.pixels.copyInto(pixels, (y - top) * width, y * image.width + left, y * image.width + right)
    return PixelImage(pixels, width, bottom - top)
  }

  /** Chain each word to its neighbour, following the tilt of the line. */
  private fun groupLines(words: List<WordBox>): List<List<WordBox>> {
    val lines = mutableListOf<MutableList<WordBox>>()
    for (word in words.sortedBy { it.centerX }) {
      val line = lines.firstOrNull { line ->
        val last = line.last()
        val size = minOf(last.height, word.height)
        val angles = (line.takeLast(3) + word).map { it.angle }.sorted()
        val angle = ((angles[(angles.size - 1) / 2] + angles[angles.size / 2]) / 2).coerceIn(-0.2, 0.2)
        val drop = word.centerY - last.centerY - tan(angle) * (word.centerX - last.centerX)
        abs(drop) < size * 0.5 && word.left - last.right < size * 1.5
      }
      if (line != null) line += word else lines += mutableListOf(word)
    }
    return lines
  }

  /** Separate words barely touch, so boxes that overlap are halves of one word. */
  private fun mergeOverlaps(line: List<WordBox>): List<WordBox> {
    val merged = mutableListOf(line.first())
    for (box in line.drop(1)) {
      val last = merged.last()
      if (last.right - box.left > OVERLAP * minOf(last.height, box.height)) {
        merged[merged.lastIndex] = boxAround(listOf(last, box))
      } else {
        merged += box
      }
    }
    return merged
  }

  /** One tilted box around several words of a line. */
  private fun boxAround(words: List<WordBox>): WordBox {
    if (words.size == 1) return words.single()
    val total = words.sumOf { it.width }
    val midX = words.sumOf { it.centerX * it.width } / total
    val midY = words.sumOf { it.centerY * it.width } / total
    val spread = words.sumOf { (it.centerX - midX) * (it.centerX - midX) * it.width }
    val slope = words.sumOf { (it.centerX - midX) * (it.centerY - midY) * it.width } / max(spread, 1e-6)
    val angle = atan(slope)
    val c = cos(angle)
    val s = sin(angle)
    val corners = words.flatMap { word ->
      val wc = cos(word.angle)
      val ws = sin(word.angle)
      listOf(-1 to -1, 1 to -1, 1 to 1, -1 to 1).map { (a, b) ->
        val x = word.centerX + a * word.width / 2 * wc - b * word.height / 2 * ws - midX
        val y = word.centerY + a * word.width / 2 * ws + b * word.height / 2 * wc - midY
        (x * c + y * s) to (y * c - x * s)
      }
    }
    val minU = corners.minOf { it.first }
    val maxU = corners.maxOf { it.first }
    val minV = corners.minOf { it.second }
    val maxV = corners.maxOf { it.second }
    val midU = (minU + maxU) / 2
    val midV = (minV + maxV) / 2
    return WordBox(midX + midU * c - midV * s, midY + midU * s + midV * c, maxU - minU, maxV - minV, angle)
  }

  private fun readLine(image: PixelImage, boxes: List<WordBox>): List<Word> {
    val words = boxes.map { readBest(image, it) }
    if (words.sumOf { it.digits } >= MIN_NUMBER_DIGITS) return joinNumbers(image, words)

    val box = boxAround(boxes)
    val letters = words.sumOf { max(1, it.text.length) }
    val joined = Word(
      words.joinToString(" ") { it.text },
      words.sumOf { it.confidence * max(1, it.text.length) } / letters,
      box,
    )
    if (boxes.size == 1) return listOf(joined)
    return listOf(maxOf(readBest(image, box), joined, compareBy { it.confidence }))
  }

  private fun readBest(image: PixelImage, box: WordBox): Word {
    val tight = readBox(image, box)
    if (tight.confidence >= SURE) return tight
    return maxOf(tight, readBox(image, box.grow(MARGIN)), compareBy { it.confidence })
  }

  /** Numbers must be exact, so neighbouring pieces are read again as one. */
  private fun joinNumbers(image: PixelImage, words: List<Word>): List<Word> {
    val result = mutableListOf<Word>()
    var at = 0
    while (at < words.size) {
      if (!words[at].isNumber) {
        result += words[at++]
        continue
      }
      val run = words.drop(at).takeWhile { it.isNumber }
      at += run.size
      val box = boxAround(run.map { it.box })
      // The Arabic zero is a small dot that is easily cut off at the end, so also try longer strips.
      val readings = listOf(box, box.grow(MARGIN), box.grow(MARGIN, 0.5), box.grow(MARGIN, 0.9)).map { readBox(image, it) }
      val surest = readings.maxOf { it.confidence }
      val best = readings
        .filter { it.confidence >= surest - 0.12 }
        .maxWith(compareBy<Word> { it.digits - 2 * it.text.count(Char::isLetter) }.thenBy { it.confidence })
      result += Word(best.text, best.confidence, box)
    }
    return result
  }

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
      if (size >= MIN_PIXELS && total / size >= BOX_THRESHOLD) boxes += fitBox(queue, size, 1 / scale)
    }
    return boxes
  }

  /** Fit a tilted box to a blob of pixels, then grow it: the model marks only the core of a word. */
  private fun fitBox(points: IntArray, size: Int, scale: Double): WordBox {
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

  private fun readBox(image: PixelImage, box: WordBox): Word {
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
    check(classes == characters.size) { "The character list does not match the model" }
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
        text.append(characters[best])
        confidence += result.values[step * classes + best]
        letters++
      }
      previous = best
    }
    return Word(text.toString().trim(), if (letters == 0) 0.0 else confidence / letters, box)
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
    const val MARGIN = 0.12
    const val OVERLAP = 0.1
    const val SURE = 0.99
    const val MIN_NUMBER_DIGITS = 5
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
