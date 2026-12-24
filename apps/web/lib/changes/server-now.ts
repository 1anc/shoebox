/**
 * The server's clock, to tell whether a list was loaded before or after a
 * change was made (architecture pattern 14). A page on the server is made once per
 * request, so it may read the clock; React's rule is about parts of the screen.
 */
export const serverNow = () => Date.now();
