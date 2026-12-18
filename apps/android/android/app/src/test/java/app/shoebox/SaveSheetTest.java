package app.shoebox;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The bookmark's line on the save sheet (spec 2.1: the title, or the link while it's unknown). */
public class SaveSheetTest {
    @Test
    public void usesTheSharedTitleFirst() {
        assertEquals("Bread", SaveSheet.titleOf("https://a.b/c", "Bread"));
    }

    @Test
    public void otherwiseTheLink() {
        assertEquals("https://a.b/c", SaveSheet.titleOf("Look at this https://a.b/c", null));
    }

    @Test
    public void aNoteShowsItsFirstLine() {
        assertEquals("Buy flour", SaveSheet.titleOf("Buy flour\nand yeast", ""));
    }
}
