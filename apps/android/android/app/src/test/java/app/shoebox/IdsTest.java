package app.shoebox;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import java.util.UUID;
import org.junit.Test;

/** Ids made on the phone (architecture pattern 9). */
public class IdsTest {
    @Test
    public void makesVersion7Ids() {
        UUID id = UUID.fromString(Ids.uuidV7());
        assertEquals(7, id.version());
        assertEquals(2, id.variant());
    }

    @Test
    public void laterIdsSortLater() {
        String earlier = Ids.uuidV7(1_700_000_000_000L);
        String later = Ids.uuidV7(1_700_000_000_001L);
        assertTrue(earlier.compareTo(later) < 0);
        assertNotEquals(Ids.uuidV7(), Ids.uuidV7());
    }

    @Test
    public void keepsTheTimeInTheFirstPart() {
        String id = Ids.uuidV7(0x0123456789ABL);
        assertTrue(id.startsWith("01234567-89ab-7"));
    }
}
