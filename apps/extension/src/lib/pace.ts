/**
 * How many of Reddit's hidden pieces to open each round (spec 3, capture
 * route 1). Opening too many at once makes Reddit answer "You've been rate
 * limited" (bug #83), and one fixed slow pace takes minutes on a big thread.
 * So the pace speeds up while Reddit keeps answering and halves, with a
 * longer pause, as soon as a piece it was asked for doesn't load.
 */
export class Pace {
  perRound = 2;
  /** Extra wait before the next round, after Reddit stopped answering. */
  pauseMs = 0;

  constructor(
    // 6 a round got "Your request has been rate limited" near the end of a
    // minute on a 7,623-comment post (Dec 20), so 4 at most.
    private readonly most = 4,
    private readonly longestPauseMs = 10_000,
  ) {}

  /** After a round: how many were opened, and how many of those didn't load. */
  next(opened: number, failed: number): void {
    if (failed > 0) {
      this.perRound = Math.max(1, Math.floor(this.perRound / 2));
      this.pauseMs = Math.min(this.longestPauseMs, Math.max(2500, this.pauseMs * 2));
    } else if (opened > 0) {
      this.perRound = Math.min(this.most, this.perRound + 1);
      this.pauseMs = 0;
    }
  }
}
