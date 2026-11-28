const SENTENCE_END = /[.!?…:]+["»”')]*\s+|\n+/g;
const SOFT_BREAK = /,\s+/g;
const MIN_SENTENCE_LENGTH = 10;
const FIRST_CHUNK_LENGTH = 30;
const CHUNK_LENGTH = 120;

export class SentenceBuffer {
  private pending = '';
  private emitted = 0;

  push(text: string): string[] {
    this.pending += text;
    const sentences: string[] = [];
    let start = 0;
    SENTENCE_END.lastIndex = 0;
    for (
      let match = SENTENCE_END.exec(this.pending);
      match;
      match = SENTENCE_END.exec(this.pending)
    ) {
      const end = match.index + match[0].length;
      const sentence = this.pending.slice(start, end).trim();
      if (sentence.length >= MIN_SENTENCE_LENGTH) {
        sentences.push(sentence);
        start = end;
      }
    }
    this.pending = this.pending.slice(start);
    this.emitted += sentences.length;
    for (let chunk = this.softBreak(); chunk; chunk = this.softBreak()) sentences.push(chunk);
    return sentences;
  }

  flush(): string | null {
    const rest = this.pending.trim();
    this.pending = '';
    return rest.length > 0 ? rest : null;
  }

  private softBreak(): string | null {
    const first = this.emitted === 0;
    const threshold = first ? FIRST_CHUNK_LENGTH : CHUNK_LENGTH;
    if (this.pending.length < threshold) return null;
    let cut = -1;
    SOFT_BREAK.lastIndex = 0;
    for (let match = SOFT_BREAK.exec(this.pending); match; match = SOFT_BREAK.exec(this.pending)) {
      if (match.index < (first ? FIRST_CHUNK_LENGTH : MIN_SENTENCE_LENGTH)) continue;
      cut = match.index + 1;
      if (first) break;
    }
    if (cut < 0) return null;
    const head = this.pending.slice(0, cut).trim();
    this.pending = this.pending.slice(cut);
    this.emitted += 1;
    return head;
  }
}
