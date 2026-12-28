import { requireNativeModule } from 'expo';

/** Position is the centre of the box, in image pixels. */
export type TextBox = { text: string; x: number; y: number; width: number; height: number };

/** `text` is in left-to-right visual order, so Arabic letters come out reversed. */
export type VisualWord = TextBox & { confidence: number };

type CardTextModule = {
  /** Android only: Arabic (and other) text, as whole lines or as parts of them. */
  readWords(uri: string): Promise<VisualWord[]>;
  /** iOS only: whole lines, already in reading order. */
  readLines(uri: string): Promise<TextBox[]>;
};

export default requireNativeModule<CardTextModule>('CardText');
