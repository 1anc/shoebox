package app.shoebox;

import java.security.SecureRandom;
import java.util.UUID;

/** Ids made on the phone (architecture pattern 9): UUID v7, so they sort by time. */
final class Ids {
    private static final SecureRandom RANDOM = new SecureRandom();

    private Ids() {}

    static String uuidV7() {
        return uuidV7(System.currentTimeMillis());
    }

    static String uuidV7(long millis) {
        long high = ((millis & 0xFFFFFFFFFFFFL) << 16) | 0x7000L | (RANDOM.nextInt() & 0x0FFFL);
        long low = (RANDOM.nextLong() & 0x3FFFFFFFFFFFFFFFL) | 0x8000000000000000L;
        return new UUID(high, low).toString();
    }
}
