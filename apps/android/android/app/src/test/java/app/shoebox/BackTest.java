package app.shoebox;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Where the phone's Back may take the web view (Issue #64). */
public class BackTest {
    private static final String SITE = "https://shoebox.example";

    @Test
    public void goesBackToShoeboxPages() {
        assertTrue(Back.canReturnTo(SITE, "https://shoebox.example/"));
        assertTrue(Back.canReturnTo(SITE, "https://shoebox.example"));
        assertTrue(Back.canReturnTo(SITE, "https://shoebox.example/categories"));
        assertTrue(Back.canReturnTo(SITE, "https://shoebox.example/c/abc?sort=newest"));
    }

    @Test
    public void neverToASignInStep() {
        assertFalse(Back.canReturnTo(SITE, "https://shoebox.example/auth/confirm?token=x"));
        assertFalse(Back.canReturnTo(SITE, "https://shoebox.example/phone/connect"));
        assertFalse(Back.canReturnTo(SITE, "https://shoebox.example/sign-in"));
        assertFalse(Back.canReturnTo(SITE, "https://shoebox.example/extension/connect"));
    }

    @Test
    public void neverToTheStartScreenOrAnotherSite() {
        assertFalse(Back.canReturnTo(SITE, "https://localhost/"));
        assertFalse(Back.canReturnTo(SITE, "https://other.example/"));
        assertFalse(Back.canReturnTo(SITE, "http://shoebox.example/"));
        assertFalse(Back.canReturnTo(null, "https://shoebox.example/"));
        assertFalse(Back.canReturnTo(SITE, null));
    }
}
